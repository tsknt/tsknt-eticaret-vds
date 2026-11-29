import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, ArrowDown, ImagePlus, Loader2, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeStoreName, siteOrigin } from "@/lib/store-head";
import { formatTRY } from "@/lib/format";
import {
  DEFAULT_PRODUCT_META,
  calculateAutoPrice,
  mergeProductSpecifications,
  splitProductSpecifications,
  type ProductMeta,
} from "@/lib/product-meta";
import { buildVariantMatrix, CRITICAL_STOCK, discountPercent, slugify, type VariantDraft } from "@/lib/catalog";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { deleteImageByUrl, uploadImage } from "@/lib/storage";
import { suggestedSpecKeysForCategory } from "@/lib/spec-filters";
import { cn } from "@/lib/utils";

const LABEL_PRESETS = ["Ölçü", "Kapasite", "Model", "Beden", "Numara", "Kasa Çapı", "Ağırlık", "Paket Adedi", "Hacim", "Tip"];
const VARIANT_TEMPLATES = {
  "Genel / Ölçü": ["Standart", "Küçük", "Orta", "Büyük"],
  "Hacim / Kapasite": ["20L", "40L", "60L", "100L"],
  "Giyim / Tekstil": ["XS", "S", "M", "L", "XL", "XXL"],
};
type SpecRow = { key: string; value: string };

type Basics = {
  title: string; slug: string; category_id: string | null; description: string; sku: string;
  is_featured: boolean; is_active: boolean; base_price: string; compare_at_price: string; cost_price: string;
  brand: string; gender: string; metal: string; tags: string;
};
const emptyBasics: Basics = { title: "", slug: "", category_id: null, description: "", sku: "", is_featured: false, is_active: true, base_price: "", compare_at_price: "", cost_price: "0", brand: "", gender: "", metal: "", tags: "" };

function GooglePreview({ title, description, storeName, url }: { title: string; description: string; storeName: string; url: string }) {
  const displayTitle = title.trim() || "Ürün Başlığı";
  const plainDesc = description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const displayDesc = plainDesc || "Ürün açıklaması burada görünecek...";
  let domain = "site.com";
  try { domain = new URL(url).host; } catch { domain = "site.com"; }
  return (
    <div className="rounded-lg border bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <img src="https://www.google.com/favicon.ico" alt="" className="h-3 w-3" />
        Google Arama Sonucu Önizlemesi
      </div>
      <div className="space-y-1">
        <div className="truncate text-sm text-[#202124]">{domain} › {url.split("/").filter(Boolean).slice(-2).join(" › ")}</div>
        <div className="line-clamp-1 cursor-pointer text-lg leading-6 text-[#1a0dab] hover:underline">
          {displayTitle} - {storeName}
        </div>
        <div className="line-clamp-2 text-sm leading-5 text-[#4d5156]">{displayDesc}</div>
      </div>
    </div>
  );
}

async function loadProduct(id: string) {
  const { data, error } = await supabase
    .from("products")
    .select("*, product_images(id,image_url,sort_order), product_variants(*), product_costs(cost_price)")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

export function ProductForm({ productId }: { productId?: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isEdit = !!productId;

  const { data: categories = [] } = useQuery({
    queryKey: ["admin-category-options"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id,name,parent_id").order("sort_order");
      if (error) throw error;
      return data;
    },
  });
  const existing = useQuery({ queryKey: ["admin-product", productId], queryFn: () => loadProduct(productId!), enabled: isEdit });
  // Kategoride daha önce kullanılmış özellik adlarını öneri için çek.
  const { data: specPool = [] } = useQuery({
    queryKey: ["admin-product-spec-pool"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("category_id, specifications");
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ["admin-supplier-options"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("name,default_markup_percent").order("name");
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
  const { data: settings } = useStoreSettings();
  const storeName = normalizeStoreName(settings?.store_name);
  const siteUrl = siteOrigin() || (typeof window !== "undefined" ? window.location.origin : "http://localhost");

  const [basics, setBasics] = useState<Basics>(emptyBasics);
  const [slugTouched, setSlugTouched] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [hasVariants, setHasVariants] = useState(true);
  const [optionLabel, setOptionLabel] = useState("Ölçü");
  const [useColor, setUseColor] = useState(true);
  const [singleStock, setSingleStock] = useState(0);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [meta, setMeta] = useState<ProductMeta>({ ...DEFAULT_PRODUCT_META, priceMode: "manual" });
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // quick builder
  const [qbColors, setQbColors] = useState<{ name: string; hex: string }[]>([{ name: "", hex: "#111111" }]);
  const [qbSizes, setQbSizes] = useState<string[]>([]);
  const [qbCustomSize, setQbCustomSize] = useState("");

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    setBasics({
      title: p.title, slug: p.slug, category_id: p.category_id, description: p.description ?? "", sku: p.sku ?? "",
      is_featured: p.is_featured, is_active: p.is_active, base_price: String(p.base_price),
      compare_at_price: p.compare_at_price != null ? String(p.compare_at_price) : "",
      cost_price: String(Array.isArray(p.product_costs) ? p.product_costs[0]?.cost_price ?? 0 : p.product_costs?.cost_price ?? 0),
      brand: p.brand ?? "", gender: p.gender ?? "", metal: p.metal ?? "", tags: (p.tags ?? []).join(", "),
    });
    setSlugTouched(true);
    setHasVariants(p.has_variants);
    setOptionLabel(p.option_label || "Ölçü");
    setSingleStock(p.stock_quantity);
    setUseColor(!p.has_variants || (p.product_variants ?? []).length === 0 || (p.product_variants ?? []).some((v) => v.color_name));
    const parsedSpecs = splitProductSpecifications(p.specifications);
    setSpecs(parsedSpecs.specs);
    setMeta(parsedSpecs.meta);
    setImages([...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image_url));
    setVariants((p.product_variants ?? []).map((v) => ({
      id: v.id, color_name: v.color_name ?? "", color_hex: v.color_hex ?? "#000000", size: v.size ?? "",
      stock_quantity: v.stock_quantity, sku: v.sku ?? "", price_override: v.price_override != null ? String(v.price_override) : "",
    })));
  }, [existing.data]);

  const set = (patch: Partial<Basics>) => setBasics((b) => ({ ...b, ...patch }));
  const price = Number(basics.base_price || 0);
  const off = discountPercent(price, basics.compare_at_price ? Number(basics.compare_at_price) : null);

  // Kategori seçimine göre (yoksa tüm kataloğa göre) özellik adı önerileri.
  const usedKeys = useMemo(() => specs.map((s) => s.key).filter((k) => k.trim()), [specs]);
  const specSuggestions = useMemo(
    () => suggestedSpecKeysForCategory(specPool, basics.category_id, usedKeys).slice(0, 8),
    [specPool, basics.category_id, usedKeys],
  );
  const allSpecKeySuggestions = useMemo(
    () => suggestedSpecKeysForCategory(specPool, null, usedKeys).slice(0, 30),
    [specPool, usedKeys],
  );

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(Array.from(files).map((f) => uploadImage(f, "products")));
      setImages((prev) => [...prev, ...urls]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Yükleme başarısız");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  function moveImage(i: number, dir: -1 | 1) {
    setImages((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      const a = next[i]!, b = next[j]!;
      next[i] = b;
      next[j] = a;
      return next;
    });
  }
  function removeImage(i: number) {
    const url = images[i];
    if (url) setRemovedImages((r) => [...r, url]);
    setImages((prev) => prev.filter((_, k) => k !== i));
  }

  const updateVariant = (i: number, patch: Partial<VariantDraft>) =>
    setVariants((vs) => vs.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  const addVariant = () =>
    setVariants((vs) => [...vs, { color_name: "", color_hex: "#000000", size: "", stock_quantity: 0, sku: "", price_override: "" }]);

  function generateMatrix() {
    const colors = useColor ? qbColors.filter((c) => c.name.trim()) : [];
    if (!colors.length && !qbSizes.length) {
      toast.error(`En az bir renk veya ${optionLabel.toLocaleLowerCase("tr")} seçin`);
      return;
    }
    const rows = buildVariantMatrix(colors, qbSizes, basics.sku);
    const key = (v: VariantDraft) => `${v.color_name.toLowerCase()}|${v.size.toLowerCase()}`;
    const existingKeys = new Set(variants.map(key));
    const fresh = rows.filter((r) => !existingKeys.has(key(r)));
    setVariants((vs) => [...vs, ...fresh]);
    toast.success(`${fresh.length} varyant eklendi`);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const saveAction = submitter?.value ?? "list";
    if (!basics.title.trim()) {
      toast.error("Ürün adı gerekli");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: basics.title.trim(),
        slug: basics.slug || slugify(basics.title),
        category_id: basics.category_id,
        description: basics.description || null,
        sku: basics.sku || null,
        is_featured: basics.is_featured,
        is_active: basics.is_active,
        base_price: price,
        compare_at_price: basics.compare_at_price ? Number(basics.compare_at_price) : null,
        has_variants: hasVariants,
        stock_quantity: hasVariants ? 0 : Math.max(0, Math.floor(Number(singleStock) || 0)),
        option_label: optionLabel.trim() || "Seçenek",
        specifications: mergeProductSpecifications(
          specs.map((x) => ({ key: x.key.trim(), value: x.value.trim() })).filter((x) => x.key),
          meta,
        ),
        brand: basics.brand.trim() || null,
        gender: basics.gender.trim() || null,
        metal: basics.metal.trim() || null,
        tags: [...new Set((basics.tags ?? "").split(",").map((tag) => tag.trim()).filter(Boolean))],
      };
      if (hasVariants && variants.length === 0) throw new Error("Varyantlı ürün için en az bir varyant ekleyin");
      let id = productId;
      if (id) {
        const { error } = await supabase.from("products").update(payload).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("products").insert(payload).select("id").single();
        if (error) throw error;
        id = data.id;
      }
      const costPrice = Number(basics.cost_price || 0);
      if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error("Maliyet fiyatı sıfır veya daha büyük olmalı");
      const { error: costError } = await supabase.from("product_costs").upsert({ product_id: id, cost_price: costPrice, updated_at: new Date().toISOString() });
      if (costError) throw costError;

      // images: replace in current order
      const delImgs = await supabase.from("product_images").delete().eq("product_id", id);
      if (delImgs.error) throw delImgs.error;
      if (images.length) {
        const { error } = await supabase.from("product_images").insert(images.map((url, i) => ({ product_id: id!, image_url: url, sort_order: i })));
        if (error) throw error;
      }

      // variants: delete removed, update existing, insert new (single products keep old rows untouched)
      if (hasVariants) {
      const keepIds = variants.filter((v) => v.id).map((v) => v.id!);
      let delQ = supabase.from("product_variants").delete().eq("product_id", id);
      if (keepIds.length) delQ = delQ.not("id", "in", `(${keepIds.join(",")})`);
      const delV = await delQ;
      if (delV.error) throw delV.error;
      const toRow = (v: VariantDraft) => ({
        product_id: id!,
        color_name: useColor ? v.color_name || null : null,
        color_hex: useColor ? v.color_hex || null : null,
        size: v.size || null,
        stock_quantity: Number(v.stock_quantity) || 0,
        sku: v.sku || null,
        price_override: v.price_override ? Number(v.price_override) : null,
      });
      for (const v of variants.filter((v) => v.id)) {
        const { error } = await supabase.from("product_variants").update(toRow(v)).eq("id", v.id!);
        if (error) throw error;
      }
      const newRows = variants.filter((v) => !v.id).map(toRow);
      if (newRows.length) {
        const { error } = await supabase.from("product_variants").insert(newRows);
        if (error) throw error;
      }
      }

      await Promise.all(removedImages.filter((u) => !images.includes(u)).map(deleteImageByUrl));
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["admin-product", id] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast.success("Ürün kaydedildi");
      navigate({ to: saveAction === "new" ? "/admin/products/new" : "/admin/products" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err);
      toast.error(msg.includes("duplicate") ? "Bu slug başka bir üründe kullanılıyor" : msg);
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && existing.isLoading) return <p className="text-muted-foreground">Yükleniyor…</p>;
  if (isEdit && existing.error) return <p className="text-destructive">Ürün bulunamadı.</p>;

  const totalStock = variants.reduce((s, v) => s + (Number(v.stock_quantity) || 0), 0);

  const hasGeneralErrors = !basics.title.trim() || !basics.slug.trim();
  const hasPriceErrors = Number(basics.base_price) <= 0 || (meta.priceMode === "xml" && meta.marginPercent < 0);
  const hasVariantErrors = hasVariants && variants.length === 0;

  return (
    <form onSubmit={onSave} className="mx-auto max-w-5xl space-y-6">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-background/95 pb-4 pt-2 backdrop-blur sm:pt-0">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label="Geri"><Link to="/admin/products"><ArrowLeft /></Link></Button>
          <h1 className="font-display text-2xl font-semibold">{isEdit ? "Ürünü Düzenle" : "Yeni Ürün"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/admin/products">Vazgeç</Link></Button>
          <Button type="submit" name="saveAction" value="new" variant="outline" disabled={saving || uploading}>
            {saving && <Loader2 className="animate-spin" />} Kaydet & Yeni Ekle
          </Button>
          <Button type="submit" name="saveAction" value="list" disabled={saving || uploading}>
            {saving && <Loader2 className="animate-spin" />} Kaydet
          </Button>
        </div>
      </div>

      <Tabs defaultValue="genel" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 gap-2 bg-transparent h-auto p-0 pb-2">
          {[
            { id: "genel", label: "Genel Bilgiler", error: hasGeneralErrors },
            { id: "fiyat", label: "Fiyat & Tedarikçi", error: hasPriceErrors },
            { id: "varyant", label: "Varyant & Teknik", error: hasVariantErrors },
            { id: "seo", label: "SEO & Arama Motoru", error: false },
          ].map((t) => (
            <TabsTrigger
              key={t.id}
              value={t.id}
              className="relative flex items-center justify-center rounded-lg border bg-card px-3 py-2 text-xs sm:text-sm font-medium text-slate-600 shadow-none transition-colors hover:bg-slate-100 hover:text-slate-900 data-[state=active]:border-slate-900 data-[state=active]:bg-slate-900 data-[state=active]:text-white"
            >
              <span className="whitespace-nowrap">{t.label}</span>
              {t.error && <span className="absolute -right-1 -top-1 flex h-2 w-2 rounded-full bg-destructive" />}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="genel" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Card>
                <CardHeader><CardTitle className="font-display">Temel Bilgiler</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="p-title">Ürün Adı</Label>
                    <Input id="p-title" required value={basics.title} onChange={(e) => set({ title: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="p-desc">Açıklama</Label>
                    <RichTextEditor id="p-desc" value={basics.description ?? ""} onChange={(description) => set({ description })} placeholder="Malzeme, kalıp, kullanım ve bakım bilgileri…" />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Görsel Galerisi</CardTitle>
                  <CardDescription>İlk görsel kapak görselidir. Okları kullanarak sıralayın.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {images.map((url, i) => (
                      <div key={url + i} className={cn("group relative aspect-square overflow-hidden rounded-lg border bg-muted", i === 0 && "ring-2 ring-primary")}>
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        {i === 0 && <Badge className="absolute left-2 top-2 text-[10px]">Kapak</Badge>}
                        <div className="absolute inset-x-0 bottom-0 flex justify-between bg-background/85 p-1 opacity-0 transition group-hover:opacity-100">
                          <div className="flex">
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Öne al" disabled={i === 0} onClick={() => moveImage(i, -1)}><ArrowUp className="-rotate-90" /></Button>
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Geri al" disabled={i === images.length - 1} onClick={() => moveImage(i, 1)}><ArrowDown className="-rotate-90" /></Button>
                          </div>
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Görseli sil" onClick={() => removeImage(i)}><X className="text-destructive" /></Button>
                        </div>
                      </div>
                    ))}
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                      className="flex aspect-square flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition hover:border-primary hover:text-primary">
                      {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
                      {uploading ? "Yükleniyor…" : "Görsel ekle"}
                    </button>
                  </div>
                  <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader><CardTitle className="font-display">Durum & Kategori</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">Satışta <Switch checked={basics.is_active} onCheckedChange={(v) => set({ is_active: v })} /></label>
                  <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">Öne Çıkan Ürün <Switch checked={basics.is_featured} onCheckedChange={(v) => set({ is_featured: v })} /></label>
                  <div className="space-y-2 pt-1">
                    <Label>Kategori</Label>
                    <Select value={basics.category_id ?? "none"} onValueChange={(v) => v && set({ category_id: v === "none" ? null : v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">— Kategorisiz —</SelectItem>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.parent_id ? `↳ ${c.name}` : c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="fiyat" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Card>
                <CardHeader><CardTitle className="font-display">Fiyatlandırma</CardTitle></CardHeader>
                <CardContent className="grid gap-6 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="p-price">Satış Fiyatı (₺)</Label>
                    <Input id="p-price" type="number" step="0.01" min="0" required value={basics.base_price} onChange={(e) => set({ base_price: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="p-cmp">İndirim Öncesi Liste Fiyatı (₺)</Label>
                    <Input id="p-cmp" type="number" step="0.01" min="0" value={basics.compare_at_price} onChange={(e) => set({ compare_at_price: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="p-cost">Maliyet Fiyatı (₺)</Label>
                    <Input id="p-cost" type="number" step="0.01" min="0" required value={basics.cost_price} onChange={(e) => set({ cost_price: e.target.value })} />
                    <p className="text-xs text-muted-foreground">Yalnız personel görür; net kâr hesabında kullanılır.</p>
                  </div>
                  {off ? (
                    <div className="flex items-center justify-center rounded-lg bg-accent p-3 text-sm text-accent-foreground">
                      <span className="font-display text-2xl font-semibold mr-2">%{off}</span> indirim uygulanıyor
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader><CardTitle className="font-display">Tedarikçi & Otomasyon</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="p-supplier">Tedarikçi / Kaynak</Label>
                    <Input
                      id="p-supplier"
                      list="supplier-name-options"
                      value={meta.supplier}
                      onChange={(e) => {
                        const name = e.target.value;
                        const match = suppliers.find((supplier) => supplier.name === name);
                        setMeta((m) => ({
                          ...m,
                          supplier: name,
                          ...(match ? { marginPercent: Number(match.default_markup_percent) || 0 } : {}),
                        }));
                      }}
                      placeholder="Tedarikçi adı"
                    />
                    <datalist id="supplier-name-options">
                      {suppliers.map((supplier) => <option key={supplier.name} value={supplier.name} />)}
                    </datalist>
                  </div>
                  <div className="space-y-2">
                    <Label>Fiyat Yönetimi Modu</Label>
                    <div className="grid gap-2">
                      {([
                        { value: "manual" as const, title: "Manuel Fiyat (XML Korumalı)", hint: "XML senkronizasyonu fiyatı ezmez." },
                        { value: "xml" as const, title: "XML / Otomatik Akış", hint: "Maliyet üzerine kâr marjı uygulanır." },
                      ]).map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={meta.priceMode === option.value}
                          onClick={() => setMeta((m) => ({ ...m, priceMode: option.value }))}
                          className={cn("rounded-lg border p-3 text-left transition", meta.priceMode === option.value ? "border-primary bg-accent" : "hover:border-primary/50")}
                        >
                          <p className="text-sm font-semibold">{option.title}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{option.hint}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                  {meta.priceMode === "xml" && (
                    <div className="space-y-2 border-t pt-4">
                      <Label htmlFor="p-margin">Kâr Marjı (%)</Label>
                      <Input
                        id="p-margin"
                        type="number"
                        min="0"
                        step="0.1"
                        value={meta.marginPercent}
                        onChange={(e) => setMeta((m) => ({ ...m, marginPercent: Number(e.target.value) || 0 }))}
                      />
                      <div className="mt-2 rounded-lg bg-muted/50 p-2 text-xs">
                        Hesaplanan: <strong>{formatTRY(calculateAutoPrice(Number(basics.cost_price || 0), meta.marginPercent))}</strong>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="varyant" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-display">Ürün Tipi & Varyantlar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2">
                {[{ v: false, t: "Tekil Ürün", d: "Seçeneği olmayan ürünler" }, { v: true, t: "Varyantlı Ürün", d: "Ölçü, renk veya kapasite seçenekleri" }].map((o) => (
                  <button key={String(o.v)} type="button" aria-pressed={hasVariants === o.v} onClick={() => setHasVariants(o.v)}
                    className={cn("rounded-lg border p-4 text-left transition", hasVariants === o.v ? "border-primary bg-accent" : "hover:border-primary/50")}>
                    <p className="text-sm font-semibold">{o.t}</p><p className="mt-1 text-xs text-muted-foreground">{o.d}</p>
                  </button>
                ))}
              </div>

              {!hasVariants ? (
                <div className="max-w-xs space-y-2">
                  <Label htmlFor="p-stock">Stok Adedi</Label>
                  <Input id="p-stock" type="number" min="0" value={singleStock} onChange={(e) => setSingleStock(Number(e.target.value))} className={cn(singleStock <= CRITICAL_STOCK && "border-destructive text-destructive")} />
                </div>
              ) : (
                <div className="space-y-6 pt-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="p-optlabel">Seçenek Başlığı</Label>
                      <Input id="p-optlabel" list="opt-labels" value={optionLabel} onChange={(e) => setOptionLabel(e.target.value)} placeholder="Ölçü, Model, Kapasite..." />
                      <datalist id="opt-labels">{LABEL_PRESETS.map((l) => <option key={l} value={l} />)}</datalist>
                    </div>
                    <label className="flex items-center justify-between gap-3 self-end rounded-lg border p-3 text-sm font-medium">Renk / Tip Özelliği Kullan <Switch checked={useColor} onCheckedChange={setUseColor} /></label>
                  </div>

                  <div className="rounded-xl border border-dashed bg-muted/40 p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Wand2 className="h-4 w-4 text-primary" /> Hızlı Varyant Oluşturucu</div>
                    <div className="grid gap-4 md:grid-cols-2">
                      {useColor && (
                        <div className="space-y-2">
                          <Label>Seçenek 1 (Renk / Tip)</Label>
                          {qbColors.map((c, i) => (
                            <div key={i} className="flex gap-2">
                              <input type="color" value={c.hex} onChange={(e) => setQbColors((cs) => cs.map((x, k) => (k === i ? { ...x, hex: e.target.value } : x)))} className="h-9 w-10 cursor-pointer rounded border bg-transparent" />
                              <Input placeholder="Ör: Siyah" value={c.name} onChange={(e) => setQbColors((cs) => cs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                              <Button type="button" variant="ghost" size="icon" onClick={() => setQbColors((cs) => cs.filter((_, k) => k !== i))}><X /></Button>
                            </div>
                          ))}
                          <Button type="button" variant="ghost" size="sm" onClick={() => setQbColors((cs) => [...cs, { name: "", hex: "#cccccc" }])}><Plus /> Seçenek ekle</Button>
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label>Seçenek 2 (Ölçü / Kapasite / Model)</Label>
                        <div className="mb-2 flex flex-wrap gap-1">
                          {Object.entries(VARIANT_TEMPLATES).map(([name, values]) => (
                            <Button key={name} type="button" variant="outline" size="sm" className="h-6 px-1.5 text-[10px]" onClick={() => setQbSizes(values)}>{name}</Button>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {qbSizes.map(s => (
                            <Badge key={s} variant="secondary" className="cursor-pointer" onClick={() => setQbSizes(ss => ss.filter(x => x !== s))}>{s} <X className="ml-1 h-3 w-3" /></Badge>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <Input placeholder="Ör: 42 mm" value={qbCustomSize} onChange={(e) => setQbCustomSize(e.target.value)} />
                          <Button type="button" variant="outline" size="sm" onClick={() => { const v = qbCustomSize.trim(); if (v && !qbSizes.includes(v)) setQbSizes((s) => [...s, v]); setQbCustomSize(""); }}>Ekle</Button>
                        </div>
                      </div>
                    </div>
                    <Button type="button" className="mt-4 w-full sm:w-auto" onClick={generateMatrix}><Sparkles className="mr-2 h-4 w-4" /> Kombinasyonları Oluştur</Button>
                  </div>

                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {useColor && <TableHead className="w-40">Seçenek 1</TableHead>}
                          <TableHead className="w-32">Seçenek 2</TableHead>
                          <TableHead className="w-24">Stok</TableHead>
                          <TableHead>SKU / Kod</TableHead>
                          <TableHead className="w-28">Özel Fiyat</TableHead>
                          <TableHead className="w-10" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {variants.map((v, i) => (
                          <TableRow key={v.id ?? `new-${i}`}>
                            {useColor && (
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <input type="color" value={v.color_hex || "#000000"} onChange={(e) => updateVariant(i, { color_hex: e.target.value })} className="h-8 w-8 shrink-0 cursor-pointer rounded border" />
                                  <Input className="h-8 text-sm" value={v.color_name} onChange={(e) => updateVariant(i, { color_name: e.target.value })} />
                                </div>
                              </TableCell>
                            )}
                            <TableCell><Input className="h-8 text-sm" value={v.size} onChange={(e) => updateVariant(i, { size: e.target.value })} /></TableCell>
                            <TableCell><Input type="number" className="h-8 text-sm" value={v.stock_quantity} onChange={(e) => updateVariant(i, { stock_quantity: Number(e.target.value) })} /></TableCell>
                            <TableCell><Input className="h-8 text-xs font-mono" value={v.sku} onChange={(e) => updateVariant(i, { sku: e.target.value.toUpperCase() })} /></TableCell>
                            <TableCell><Input type="number" step="0.01" className="h-8 text-sm" value={v.price_override} onChange={(e) => updateVariant(i, { price_override: e.target.value })} /></TableCell>
                            <TableCell><Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setVariants(vs => vs.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="font-display text-lg">Teknik Özellikler & Filtreler</CardTitle>
                <Button type="button" variant="outline" size="sm" onClick={() => setSpecs((x) => [...x, { key: "", value: "" }])}><Plus className="mr-2 h-4 w-4" /> Özellik Ekle</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>Marka</Label><Input value={basics.brand} onChange={(e) => set({ brand: e.target.value })} placeholder="Örn. Marka" /></div>
                <div className="space-y-2"><Label>Hedef Kitle</Label><Input value={basics.gender} onChange={(e) => set({ gender: e.target.value })} placeholder="Örn. Unisex" /></div>
                <div className="space-y-2"><Label>Malzeme</Label><Input value={basics.metal} onChange={(e) => set({ metal: e.target.value })} placeholder="Örn. Çelik" /></div>
                <div className="space-y-2"><Label>Etiketler</Label><Input value={basics.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="Virgülle ayırın" /></div>
              </div>

              <div className="space-y-3 pt-4 border-t">
                {specs.map((sp, i) => (
                  <div key={i} className="flex gap-2">
                    <Input list="spec-key-suggestions" placeholder="Özellik adı" value={sp.key} onChange={(e) => setSpecs((x) => x.map((y, k) => (k === i ? { ...y, key: e.target.value } : y)))} />
                    <Input placeholder="Değer" value={sp.value} onChange={(e) => setSpecs((x) => x.map((y, k) => (k === i ? { ...y, value: e.target.value } : y)))} />
                    <Button type="button" variant="ghost" size="icon" onClick={() => setSpecs((x) => x.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="seo" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="font-display">SEO Ayarları</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="p-seo-slug">URL Adresi (Slug)</Label>
                  <Input id="p-seo-slug" value={basics.slug} onChange={(e) => { setSlugTouched(true); set({ slug: slugify(e.target.value) }); }} />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="p-seo-title">SEO Başlığı</Label>
                    <span className={cn("text-[10px]", meta.seoTitle.length > 60 ? "text-destructive" : "text-muted-foreground")}>{meta.seoTitle.length} / 60</span>
                  </div>
                  <Input id="p-seo-title" maxLength={70} value={meta.seoTitle} onChange={(e) => setMeta((m) => ({ ...m, seoTitle: e.target.value }))} placeholder={basics.title} />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="p-seo-description">Meta Açıklaması</Label>
                    <span className={cn("text-[10px]", meta.seoDescription.length > 160 ? "text-destructive" : "text-muted-foreground")}>{meta.seoDescription.length} / 160</span>
                  </div>
                  <Textarea id="p-seo-description" rows={4} maxLength={200} value={meta.seoDescription} onChange={(e) => setMeta((m) => ({ ...m, seoDescription: e.target.value }))} placeholder="Kısa açıklama..." />
                </div>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Label>Google Arama Önizlemesi</Label>
              <GooglePreview
                title={meta.seoTitle || basics.title}
                description={meta.seoDescription || basics.description}
                storeName={storeName}
                url={`${siteUrl}/product/${basics.slug || "ornek-urun"}`}
              />
              <Card>
                <CardHeader><CardTitle className="text-sm">Diğer Bilgiler</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="p-sku">Ana SKU</Label>
                    <Input id="p-sku" value={basics.sku} onChange={(e) => set({ sku: e.target.value.toUpperCase() })} />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </form>
  );
}

