import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, ArrowDown, ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from "lucide-react";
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
  VAT_RATES,
  calculateAutoPrice,
  mergeProductSpecifications,
  normalizeVatRate,
  splitProductSpecifications,
  type ProductMeta,
} from "@/lib/product-meta";
import { getProductDesi } from "@/lib/shipping-calculator";
import { buildAttributeMatrix, CRITICAL_STOCK, discountPercent, slugify, type VariantDraft } from "@/lib/catalog";
import {
  attributeSignature,
  attributesToLegacy,
  buildAttributeGroups,
  decodeVariantMeta,
  encodeVariantMeta,
  isColorKey,
  legacyAttributes,
  normalizeAttributes,
  splitAttributeValues,
} from "@/lib/variant-attributes";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { deleteImageByUrl, uploadImage } from "@/lib/storage";
import { suggestedSpecKeysForCategory } from "@/lib/spec-filters";
import { cn } from "@/lib/utils";

const ATTRIBUTE_PRESETS = [
  { key: "Ölçü", values: "60x40x30 cm, 80x50x40 cm, 100x60x50 cm" },
  { key: "Renk", values: "Gri, Siyah, Beyaz, Lacivert" },
  { key: "Malzeme Kalitesi", values: "1. Sınıf PP, 2. Sınıf PP, Cam Elyaf" },
  { key: "Kalınlık", values: "2 mm, 3 mm, 4 mm" },
];
type SpecRow = { key: string; value: string };
type AttributeGroupDraft = { key: string; valuesText: string };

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
  const [attributeGroups, setAttributeGroups] = useState<AttributeGroupDraft[]>([]);
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkCompare, setBulkCompare] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [singleStock, setSingleStock] = useState(0);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [meta, setMeta] = useState<ProductMeta>({ ...DEFAULT_PRODUCT_META, priceMode: "manual" });
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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
    const parsedSpecs = splitProductSpecifications(p.specifications);
    setSpecs(parsedSpecs.specs);
    setMeta(parsedSpecs.meta);
    setImages([...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image_url));
    const loaded = (p.product_variants ?? []).map((v) => {
      const parsedMeta = decodeVariantMeta(v.color_hex);
      const attributes = parsedMeta?.attributes ?? legacyAttributes(v.color_name, v.size, p.option_label || "Seçenek");
      return {
        id: v.id,
        color_name: v.color_name ?? "",
        color_hex: parsedMeta?.color_hex ?? "",
        size: v.size ?? "",
        stock_quantity: v.stock_quantity,
        sku: v.sku ?? "",
        price_override: v.price_override != null ? String(v.price_override) : "",
        attributes,
        compare_at_price: parsedMeta?.compare_at_price != null ? String(parsedMeta.compare_at_price) : "",
        is_active: parsedMeta?.is_active ?? true,
        image_url: parsedMeta?.image_url ?? "",
      } satisfies VariantDraft;
    });
    setVariants(loaded);
    const groups = buildAttributeGroups(loaded.map((variant) => variant.attributes));
    setAttributeGroups(groups.length ? groups.map((group) => ({ key: group.key, valuesText: group.values.join(", ") })) : [{ key: p.option_label || "Ölçü", valuesText: "" }]);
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
    setVariants((vs) => [...vs, {
      color_name: "", color_hex: "", size: "", stock_quantity: 0, sku: "", price_override: "",
      attributes: {}, compare_at_price: "", is_active: true, image_url: "",
    }]);

  const activeGroups = useMemo(
    () =>
      attributeGroups
        .map((group) => ({ key: group.key.trim(), values: splitAttributeValues(group.valuesText) }))
        .filter((group) => group.key && group.values.length),
    [attributeGroups],
  );

  function generateMatrix() {
    if (!activeGroups.length) {
      toast.error("En az bir özellik başlığı ve değer girin");
      return;
    }
    const rows = buildAttributeMatrix(activeGroups, basics.sku);
    const existingKeys = new Set(variants.map((variant) => attributeSignature(variant.attributes)));
    const fresh = rows.filter((row) => !existingKeys.has(attributeSignature(row.attributes)));
    setVariants((vs) => [...vs, ...fresh]);
    toast.success(fresh.length ? `${fresh.length} yeni varyant eklendi` : "Tüm kombinasyonlar zaten mevcut");
  }

  function applyBulk(target: "price" | "compare" | "stock" | "all") {
    const usePrice = target === "price" || target === "all";
    const useCompare = target === "compare" || target === "all";
    const useStock = target === "stock" || target === "all";
    const patch: Partial<VariantDraft> = {};
    if (usePrice && bulkPrice.trim() !== "") {
      if (!Number.isFinite(Number(bulkPrice))) { toast.error("Fiyat geçersiz"); return; }
      patch.price_override = bulkPrice.trim();
    }
    if (useCompare && bulkCompare.trim() !== "") {
      if (!Number.isFinite(Number(bulkCompare))) { toast.error("Liste fiyatı geçersiz"); return; }
      patch.compare_at_price = bulkCompare.trim();
    }
    if (useStock && bulkStock.trim() !== "") {
      const stock = Number(bulkStock);
      if (!Number.isFinite(stock) || stock < 0) { toast.error("Stok geçersiz"); return; }
      patch.stock_quantity = Math.floor(stock);
    }
    if (!Object.keys(patch).length) { toast.error("Uygulanacak değer girin"); return; }
    setVariants((vs) => vs.map((variant) => ({ ...variant, ...patch })));
    toast.success(target === "all" ? "Tüm değerler varyantlara uygulandı" : "Değer varyantlara uygulandı");
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const saveAction = submitter?.value ?? "list";
    if (!basics.title.trim()) {
      toast.error("Ürün adı gerekli");
      return;
    }
    if (!Number.isFinite(meta.moq) || meta.moq < 1 || meta.moq > 100000) {
      toast.error("Minimum sipariş adedi 1 ile 100000 arasında olmalı");
      return;
    }
    for (const tier of meta.priceTiers) {
      if (!Number.isFinite(tier.minQty) || tier.minQty < 2) {
        toast.error("Kademe minimum adedi en az 2 olmalı");
        return;
      }
      const hasFixed = tier.unitPrice !== null && Number.isFinite(tier.unitPrice) && tier.unitPrice > 0;
      const hasPercent = Number.isFinite(tier.discountPercent) && tier.discountPercent > 0 && tier.discountPercent <= 100;
      if (!hasFixed && !hasPercent) {
        toast.error("Her kademe için geçerli birim fiyat veya indirim yüzdesi girin");
        return;
      }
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
        option_label: activeGroups[0]?.key || optionLabel.trim() || "Seçenek",
        specifications: mergeProductSpecifications(
          specs
            .map((x) => ({ key: x.key.trim(), value: x.value.trim() }))
            .filter((x) => x.key)
            .filter(
              (x) =>
                !(
                  x.value === "" &&
                  ["desi", "en_cm", "boy_cm", "yukseklik_cm"].includes(
                    x.key.toLocaleLowerCase("tr"),
                  )
                ),
            ),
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
      const toRow = (v: VariantDraft) => {
        const attributes = normalizeAttributes(v.attributes);
        const legacy = attributesToLegacy(attributes);
        return {
          product_id: id!,
          color_name: legacy.color_name || v.color_name || null,
          color_hex: encodeVariantMeta({
            attributes,
            compare_at_price: v.compare_at_price ? Number(v.compare_at_price) : null,
            is_active: v.is_active !== false,
            image_url: v.image_url || null,
            color_hex: v.color_hex || null,
          }),
          size: legacy.size || v.size || null,
          stock_quantity: Number(v.stock_quantity) || 0,
          sku: v.sku || null,
          price_override: v.price_override ? Number(v.price_override) : null,
        };
      };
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
                  <div className="space-y-2">
                    <Label>KDV Oranı</Label>
                    <Select
                      value={String(meta.vatRate)}
                      onValueChange={(v) => setMeta((m) => ({ ...m, vatRate: normalizeVatRate(v) }))}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {VAT_RATES.map((rate) => (
                          <SelectItem key={rate} value={String(rate)}>%{rate}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Fatura kesim özetinde KDV ayrıştırması için kullanılır.</p>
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

          <Card>
            <CardHeader>
              <CardTitle className="font-display">B2B Toptan Alım & Kademeli Fiyat</CardTitle>
              <CardDescription>Minimum sipariş adedi ve miktara göre birim fiyat kademeleri.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="max-w-xs space-y-2">
                <Label htmlFor="p-moq">Minimum Sipariş Adedi (MOQ)</Label>
                <Input
                  id="p-moq"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  value={meta.moq}
                  onChange={(e) =>
                    setMeta((m) => ({
                      ...m,
                      moq: Math.min(100000, Math.max(1, Math.floor(Number(e.target.value) || 1))),
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">Varsayılan 1. Müşteri bu adedin altında sipariş veremez.</p>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Label>Miktar Bazlı Kademeli Fiyatlar</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMeta((m) => {
                        const last = m.priceTiers[m.priceTiers.length - 1];
                        return {
                          ...m,
                          priceTiers: [
                            ...m.priceTiers,
                            { minQty: (last?.minQty ?? 1) + 1, unitPrice: null, discountPercent: 5 },
                          ],
                        };
                      })
                    }
                  >
                    <Plus className="mr-1 h-4 w-4" /> Kademe Ekle
                  </Button>
                </div>
                {!meta.priceTiers.length && (
                  <p className="text-xs text-muted-foreground">Henüz kademe eklenmedi.</p>
                )}
                {meta.priceTiers.map((tier, index) => {
                  const fixed = tier.unitPrice !== null;
                  return (
                    <div key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[120px_1fr_1fr_40px] sm:items-end">
                      <div className="space-y-1">
                        <Label htmlFor={`tier-min-${index}`}>Min. Adet</Label>
                        <Input
                          id={`tier-min-${index}`}
                          type="number"
                          min={2}
                          step={1}
                          value={tier.minQty}
                          onChange={(e) =>
                            setMeta((m) => ({
                              ...m,
                              priceTiers: m.priceTiers.map((t, k) =>
                                k === index ? { ...t, minQty: Math.max(2, Math.floor(Number(e.target.value) || 2)) } : t,
                              ),
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>İndirim Tipi</Label>
                        <Select
                          value={fixed ? "fixed" : "percent"}
                          onValueChange={(v) =>
                            setMeta((m) => ({
                              ...m,
                              priceTiers: m.priceTiers.map((t, k) =>
                                k !== index
                                  ? t
                                  : v === "fixed"
                                    ? {
                                        ...t,
                                        unitPrice: t.unitPrice ?? (Number(basics.base_price || 0) || 1),
                                        discountPercent: 0,
                                      }
                                    : { ...t, unitPrice: null, discountPercent: t.discountPercent > 0 ? t.discountPercent : 5 },
                              ),
                            }))
                          }
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="percent">Yüzde İndirim (%)</SelectItem>
                            <SelectItem value="fixed">Sabit Birim Fiyat (₺)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`tier-value-${index}`}>{fixed ? "Birim Fiyat (₺)" : "İndirim (%)"}</Label>
                        <Input
                          id={`tier-value-${index}`}
                          type="number"
                          min={0.01}
                          step="0.01"
                          value={fixed ? (tier.unitPrice ?? "") : tier.discountPercent}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            setMeta((m) => ({
                              ...m,
                              priceTiers: m.priceTiers.map((t, k) =>
                                k !== index
                                  ? t
                                  : fixed
                                    ? { ...t, unitPrice: Number.isFinite(n) ? n : null }
                                    : { ...t, discountPercent: Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0)) },
                              ),
                            }));
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Kademeyi sil"
                        onClick={() =>
                          setMeta((m) => ({ ...m, priceTiers: m.priceTiers.filter((_, k) => k !== index) }))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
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
                  <div className="rounded-xl border border-dashed bg-muted/40 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" /> Çoklu Özellik Grubu</div>
                      <div className="flex flex-wrap gap-1">
                        {ATTRIBUTE_PRESETS.map((preset) => (
                          <Button key={preset.key} type="button" variant="outline" size="sm" className="h-7 text-[10px]"
                            onClick={() => setAttributeGroups((groups) => groups.some((group) => group.key === preset.key) ? groups : [...groups, { key: preset.key, valuesText: preset.values }])}>
                            + {preset.key}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <p className="mb-4 text-xs text-muted-foreground">Her başlık için değerleri virgül veya Enter ile ayırın. "Kombinasyonları Oluştur" tüm başlıkların kartezyen çarpımını üretir; mevcut satırların fiyat/stok verileri korunur.</p>
                    <div className="space-y-3">
                      {attributeGroups.map((group, index) => (
                        <div key={index} className="grid gap-2 sm:grid-cols-[220px_1fr_auto]">
                          <Input placeholder="Özellik başlığı (Ölçü, Renk...)" value={group.key}
                            onChange={(e) => setAttributeGroups((groups) => groups.map((g, k) => (k === index ? { ...g, key: e.target.value } : g)))} />
                          <Textarea rows={1} placeholder="Değerler: 60x40, 80x50, 100x60" value={group.valuesText}
                            onChange={(e) => setAttributeGroups((groups) => groups.map((g, k) => (k === index ? { ...g, valuesText: e.target.value } : g)))} />
                          <div className="flex items-start gap-1">
                            {splitAttributeValues(group.valuesText).length > 1 && (
                              <Badge variant="secondary" className="h-9 shrink-0">{splitAttributeValues(group.valuesText).length} değer</Badge>
                            )}
                            <Button type="button" variant="ghost" size="icon" aria-label="Özellik grubunu sil"
                              onClick={() => setAttributeGroups((groups) => groups.filter((_, k) => k !== index))}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={() => setAttributeGroups((groups) => [...groups, { key: "", valuesText: "" }])}><Plus className="h-4 w-4" /> Özellik Grubu Ekle</Button>
                      <Button type="button" onClick={generateMatrix}><Sparkles className="h-4 w-4" /> Varyant Kombinasyonlarını Oluştur</Button>
                    </div>
                  </div>

                  <div className="rounded-xl border bg-muted/30 p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold">Tümüne Toplu Fiyat / Stok Uygula</div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5"><Label className="text-xs">Fiyat (₺)</Label><Input type="number" step="0.01" min="0" value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder="Ör: 249,90" /></div>
                      <div className="space-y-1.5"><Label className="text-xs">Liste Fiyatı (₺)</Label><Input type="number" step="0.01" min="0" value={bulkCompare} onChange={(e) => setBulkCompare(e.target.value)} placeholder="Ör: 299,90" /></div>
                      <div className="space-y-1.5"><Label className="text-xs">Stok</Label><Input type="number" min="0" value={bulkStock} onChange={(e) => setBulkStock(e.target.value)} placeholder="Ör: 25" /></div>
                      <div className="flex items-end"><Button type="button" className="w-full" onClick={() => applyBulk("all")}>Tümüne Uygula</Button></div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {activeGroups.map((group) => <TableHead key={group.key} className="min-w-28">{group.key}</TableHead>)}
                          <TableHead className="w-28">Görsel</TableHead>
                          <TableHead className="w-40">SKU / Kod</TableHead>
                          <TableHead className="w-24">Fiyat (₺)</TableHead>
                          <TableHead className="w-28">Liste Fiyatı (₺)</TableHead>
                          <TableHead className="w-20">Stok</TableHead>
                          <TableHead className="w-16">Aktif</TableHead>
                          <TableHead className="w-10" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {variants.map((variant, index) => (
                          <TableRow key={variant.id ?? `new-${index}`}>
                            {activeGroups.map((group) => (
                              <TableCell key={group.key}>
                                <Input className="h-8 min-w-24 text-sm" value={variant.attributes[group.key] ?? ""}
                                  onChange={(e) => updateVariant(index, { attributes: { ...variant.attributes, [group.key]: e.target.value } })} />
                                {isColorKey(group.key) && (
                                  <input type="color" value={variant.color_hex || "#cccccc"} onChange={(e) => updateVariant(index, { color_hex: e.target.value })}
                                    className="mt-1 h-6 w-full cursor-pointer rounded border bg-transparent" aria-label={`${group.key} rengi`} />
                                )}
                              </TableCell>
                            ))}
                            <TableCell>
                              <div className="flex items-center gap-1">
                                {variant.image_url ? <img src={variant.image_url} alt="" className="h-8 w-8 rounded object-cover" /> : null}
                                <Input className="h-8 min-w-24 text-xs" value={variant.image_url} onChange={(e) => updateVariant(index, { image_url: e.target.value })} placeholder="https://…" />
                              </div>
                            </TableCell>
                            <TableCell><Input className="h-8 text-xs font-mono" value={variant.sku} onChange={(e) => updateVariant(index, { sku: e.target.value.toUpperCase() })} /></TableCell>
                            <TableCell><Input type="number" step="0.01" className="h-8 text-sm" value={variant.price_override} onChange={(e) => updateVariant(index, { price_override: e.target.value })} /></TableCell>
                            <TableCell><Input type="number" step="0.01" className="h-8 text-sm" value={variant.compare_at_price} onChange={(e) => updateVariant(index, { compare_at_price: e.target.value })} /></TableCell>
                            <TableCell><Input type="number" min="0" className={cn("h-8 text-sm", variant.stock_quantity <= CRITICAL_STOCK && "border-destructive text-destructive")} value={variant.stock_quantity} onChange={(e) => updateVariant(index, { stock_quantity: Number(e.target.value) })} /></TableCell>
                            <TableCell><Switch checked={variant.is_active} onCheckedChange={(checked) => updateVariant(index, { is_active: checked })} /></TableCell>
                            <TableCell><Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setVariants((vs) => vs.filter((_, k) => k !== index))}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {variants.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Henüz varyant yok. Özellik gruplarını tanımlayıp kombinasyonları oluşturun.</p>}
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
              {/* Kargo Ölçüleri / Desi Hesaplama */}
              <div className="rounded-lg border bg-muted/40 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">Kargo Ölçüleri / Desi</h4>
                    <p className="text-xs text-muted-foreground">Ürün boyutlarından desi otomatik hesaplanır. Manuel desi girilirse öncelikli olur.</p>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    Hesaplanan Desi: {getProductDesi({ specifications: specs.map(s => ({ key: s.key, value: s.value })) } as any)}
                  </Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-2">
                    <Label htmlFor="spec-desi">Desi (Manuel)</Label>
                    <Input
                      id="spec-desi"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Otomatik hesaplanır"
                      value={specs.find(s => s.key.trim().toLocaleLowerCase("tr") === "desi")?.value ?? ""}
                      onChange={(e) => {
                        const key = "desi";
                        const existingIndex = specs.findIndex(s => s.key.trim().toLocaleLowerCase("tr") === key);
                        if (existingIndex >= 0) {
                          setSpecs(x => x.map((y, k) => k === existingIndex ? { ...y, value: e.target.value } : y));
                        } else {
                          setSpecs(x => [...x, { key, value: e.target.value }]);
                        }
                      }}
                    />
                    <p className="text-[11px] text-muted-foreground">Boş bırakılırsa boyutlardan hesaplanır</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="spec-en">En (cm)</Label>
                    <Input
                      id="spec-en"
                      type="number"
                      min="1"
                      step="0.1"
                      placeholder="Örn. 60"
                      value={specs.find(s => s.key.trim().toLocaleLowerCase("tr") === "en_cm")?.value ?? ""}
                      onChange={(e) => {
                        const key = "en_cm";
                        const existingIndex = specs.findIndex(s => s.key.trim().toLocaleLowerCase("tr") === key);
                        if (existingIndex >= 0) {
                          setSpecs(x => x.map((y, k) => k === existingIndex ? { ...y, value: e.target.value } : y));
                        } else {
                          setSpecs(x => [...x, { key, value: e.target.value }]);
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="spec-boy">Boy (cm)</Label>
                    <Input
                      id="spec-boy"
                      type="number"
                      min="1"
                      step="0.1"
                      placeholder="Örn. 40"
                      value={specs.find(s => s.key.trim().toLocaleLowerCase("tr") === "boy_cm")?.value ?? ""}
                      onChange={(e) => {
                        const key = "boy_cm";
                        const existingIndex = specs.findIndex(s => s.key.trim().toLocaleLowerCase("tr") === key);
                        if (existingIndex >= 0) {
                          setSpecs(x => x.map((y, k) => k === existingIndex ? { ...y, value: e.target.value } : y));
                        } else {
                          setSpecs(x => [...x, { key, value: e.target.value }]);
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="spec-yukseklik">Yükseklik (cm)</Label>
                    <Input
                      id="spec-yukseklik"
                      type="number"
                      min="1"
                      step="0.1"
                      placeholder="Örn. 30"
                      value={specs.find(s => s.key.trim().toLocaleLowerCase("tr") === "yukseklik_cm")?.value ?? ""}
                      onChange={(e) => {
                        const key = "yukseklik_cm";
                        const existingIndex = specs.findIndex(s => s.key.trim().toLocaleLowerCase("tr") === key);
                        if (existingIndex >= 0) {
                          setSpecs(x => x.map((y, k) => k === existingIndex ? { ...y, value: e.target.value } : y));
                        } else {
                          setSpecs(x => [...x, { key, value: e.target.value }]);
                        }
                      }}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Formül: <code className="bg-background px-1 rounded">Desi = Ceil(En × Boy × Yükseklik / 3000)</code> ·
                  Girilmezse varsayılan <b>1 desi</b> kabul edilir.
                </p>
              </div>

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

