import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search, Trash2, Copy, FileSpreadsheet, ChevronLeft, ChevronRight, BadgePercent } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { SpecFilterPanel } from "@/components/admin/SpecFilterPanel";
import { BulkPricingDialog } from "@/components/admin/BulkPricingDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CRITICAL_STOCK, discountPercent } from "@/lib/catalog";
import { decodeVariantMeta } from "@/lib/variant-attributes";
import { formatTRY } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/products/")({ component: ProductsPage });

const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 75, 100, 250, 500];

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  sku: string | null;
  base_price: number;
  compare_at_price: number | null;
  is_active: boolean;
  is_featured: boolean;
  category_id: string | null;
  has_variants: boolean;
  stock_quantity: number;
  created_at: string;
  specifications: unknown;
  categories: { name: string | null } | null;
  product_images: { image_url: string; sort_order: number }[] | null;
  product_variants: { stock_quantity: number; color_name: string | null; color_hex: string | null; size: string | null }[] | null;
};

async function fetchProducts() {
  const [prods, cats] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id,title,slug,description,sku,base_price,compare_at_price,is_active,is_featured,category_id,has_variants,stock_quantity,created_at,specifications,categories(name),product_images(image_url,sort_order),product_variants(stock_quantity,color_name,color_hex,size)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("categories").select("id,name,parent_id").order("sort_order"),
  ]);
  if (prods.error) throw prods.error;
  if (cats.error) throw cats.error;

  const categoryMap = new Map((cats.data ?? []).map((c) => [c.id, c]));
  const breadcrumb = (catId: string | null): string => {
    if (!catId) return "";
    const c = categoryMap.get(catId);
    if (!c?.name) return "";
    const parent = c.parent_id ? categoryMap.get(c.parent_id) : null;
    return parent?.name ? `${parent.name} › ${c.name}` : c.name;
  };

  return {
    categories: cats.data,
    products: ((prods.data ?? []) as unknown as ProductRow[]).map((p) => {
      const imgs = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
      const variants = p.product_variants ?? [];
      const stocks = p.has_variants ? variants.map((v) => v.stock_quantity) : [p.stock_quantity];
      const labels = [...new Set(variants.map((v) => {
        const meta = decodeVariantMeta(v.color_hex);
        if (meta) return Object.values(meta.attributes).join(" / ");
        return [v.color_name, v.size].filter(Boolean).join(" / ");
      }).filter(Boolean))];
      return {
        ...p,
        thumb: imgs[0]?.image_url ?? null,
        totalStock: stocks.reduce((s, n) => s + n, 0),
        variantCount: p.has_variants ? stocks.length : 0,
        hasCritical: stocks.some((n) => n <= CRITICAL_STOCK),
        categoryPath: breadcrumb(p.category_id),
        variantLabels: labels.slice(0, 3).join(", ") + (labels.length > 3 ? ` +${labels.length - 3}` : ""),
      };
    }),
  };
}

function ProductsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-products"], queryFn: fetchProducts });
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [status, setStatus] = useState("all");
  const [critical, setCritical] = useState(false);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchMode, setSearchMode] = useState<"exact" | "word">("exact");
  const [searchIn, setSearchIn] = useState<"title" | "all">("title");
  const [bulkPricingOpen, setBulkPricingOpen] = useState(false);

  const rows = useMemo(() => {
    const term = q.trim().toLocaleLowerCase("tr");
    const words = term.split(/\s+/).filter(Boolean);
    return (data?.products ?? []).filter((p) => {
      const title = p.title.toLocaleLowerCase("tr");
      const sku = (p.sku ?? "").toLocaleLowerCase("tr");
      const desc = (p.description ?? "").toLocaleLowerCase("tr");
      const inTitle =
        searchMode === "exact"
          ? title.includes(term) || sku.includes(term)
          : words.every((w) => title.includes(w) || sku.includes(w));
      const inAll =
        searchMode === "exact"
          ? inTitle || desc.includes(term)
          : words.every((w) => title.includes(w) || sku.includes(w) || desc.includes(w));
      const matchesSearch = searchIn === "title" ? inTitle : inAll;
      return (
        matchesSearch &&
        (cat === "all" || p.category_id === cat) &&
        (status === "all" || (status === "active" ? p.is_active : !p.is_active)) &&
        (!critical || p.hasCritical)
      );
    });
  }, [data, q, cat, status, critical, searchMode, searchIn]);

  useEffect(() => {
    setPage(1);
  }, [q, cat, status, critical, searchMode, searchIn, pageSize]);

  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const paginatedRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const allPageSelected = paginatedRows.length > 0 && paginatedRows.every((p) => selectedIds.has(p.id));

  const toggleSingle = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("products").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-products"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleBulk = useMutation({
    mutationFn: async ({ ids, is_active }: { ids: string[]; is_active: boolean }) => {
      const { error } = await supabase.from("products").update({ is_active }).in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      setSelectedIds(new Set());
      toast.success("Seçili ürünlerin durumu güncellendi");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteSingle = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.success("Ürün silindi");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteBulk = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("products").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      setSelectedIds(new Set());
      toast.success("Seçili ürünler silindi");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const duplicate = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("products")
        .select("*, product_images(image_url, sort_order), product_variants(color_name, color_hex, size, stock_quantity, sku, price_override)")
        .eq("id", id)
        .single();
      if (error) throw error;
      const { id: _id, created_at, slug, title, product_images, product_variants, ...rest } = data;
      const newTitle = `${title} (Kopya)`;
      const newSlug = `${slug}-kopya-${Date.now()}`;
      const { data: inserted, error: insertError } = await supabase
        .from("products")
        .insert({ ...rest, title: newTitle, slug: newSlug })
        .select("id")
        .single();
      if (insertError) throw insertError;
      const newId = inserted.id;
      if (product_images?.length) {
        const { error: imgError } = await supabase
          .from("product_images")
          .insert(product_images.map((img: { image_url: string; sort_order: number }, i: number) => ({ product_id: newId, image_url: img.image_url, sort_order: i })));
        if (imgError) throw imgError;
      }
      if (product_variants?.length) {
        const { error: varError } = await supabase.from("product_variants").insert(
          product_variants.map((v: { color_name: string | null; color_hex: string | null; size: string | null; stock_quantity: number; sku: string | null; price_override: number | null }) => ({
            product_id: newId,
            color_name: v.color_name,
            color_hex: v.color_hex,
            size: v.size,
            stock_quantity: v.stock_quantity,
            sku: v.sku ? `${v.sku}-KOPYA` : null,
            price_override: v.price_override,
          })),
        );
        if (varError) throw varError;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.success("Ürün kopyalandı");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleAllPage = () => {
    const next = new Set(selectedIds);
    if (allPageSelected) {
      paginatedRows.forEach((p) => next.delete(p.id));
    } else {
      paginatedRows.forEach((p) => next.add(p.id));
    }
    setSelectedIds(next);
  };

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <AdminPageHeader title="Ürünler" description={`${data?.products.length ?? 0} ürün`} />
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setBulkPricingOpen(true)}>
            <BadgePercent className="mr-2 h-4 w-4" /> Toplu Fiyat &amp; Kampanya
          </Button>
          <Button asChild variant="outline">
            <Link to="/admin/import-export">
              <FileSpreadsheet className="mr-2 h-4 w-4" /> İçe Aktar
            </Link>
          </Button>
          <Button asChild>
            <Link to="/admin/products/new">
              <Plus className="mr-2 h-4 w-4" /> Yeni Ekle
            </Link>
          </Button>
        </div>
      </div>

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Ürün adı, SKU veya açıklama ara…"
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm kategoriler</SelectItem>
            {data?.categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm durumlar</SelectItem>
            <SelectItem value="active">Aktif</SelectItem>
            <SelectItem value="passive">Pasif</SelectItem>
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={critical} onCheckedChange={setCritical} /> Kritik stok (≤{CRITICAL_STOCK})
        </label>
      </Card>

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Arama modu:</span>
          <Select value={searchMode} onValueChange={(v) => setSearchMode(v as "exact" | "word")}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="exact">Tam Eşleşme</SelectItem>
              <SelectItem value="word">Kelime Kelime Ara</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Ara:</span>
          <Select value={searchIn} onValueChange={(v) => setSearchIn(v as "title" | "all")}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="title">Sadece Başlıkta</SelectItem>
              <SelectItem value="all">Başlık ve İçerikte</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <SpecFilterPanel products={data?.products ?? []} />

      {selectedIds.size > 0 && (
        <Card className="mb-4 flex flex-wrap items-center gap-2 bg-muted/50 p-3">
          <span className="text-sm font-medium">{selectedIds.size} ürün seçildi</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => toggleBulk.mutate({ ids: [...selectedIds], is_active: true })}
              disabled={toggleBulk.isPending}
            >
              Aktif Yap
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => toggleBulk.mutate({ ids: [...selectedIds], is_active: false })}
              disabled={toggleBulk.isPending}
            >
              Pasif Yap
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (window.confirm("Seçili ürünleri silmek istediğinize emin misiniz?")) {
                  deleteBulk.mutate([...selectedIds]);
                }
              }}
              disabled={deleteBulk.isPending}
            >
              <Trash2 className="mr-2 h-4 w-4" /> Sil
            </Button>
          </div>
        </Card>
      )}

      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Satır:</span>
          <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
            <SelectTrigger className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>Toplam {total} sonuç</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[4rem] text-center text-sm">
            {safePage} / {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            disabled={safePage >= pageCount}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox checked={allPageSelected} onCheckedChange={toggleAllPage} aria-label="Tümünü seç" />
              </TableHead>
              <TableHead className="w-16">Resim</TableHead>
              <TableHead>Ürün Adı</TableHead>
              <TableHead className="text-right">Stok</TableHead>
              <TableHead className="text-right">Fiyat</TableHead>
              <TableHead className="text-right">İ.Oranı</TableHead>
              <TableHead className="text-center">Etiketler</TableHead>
              <TableHead className="w-32 text-center">İşlem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && paginatedRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Ürün bulunamadı.
                </TableCell>
              </TableRow>
            )}
            {paginatedRows.map((p) => {
              const off = discountPercent(Number(p.base_price), p.compare_at_price ? Number(p.compare_at_price) : null);
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <Checkbox checked={selectedIds.has(p.id)} onCheckedChange={() => toggleRow(p.id)} aria-label={`${p.title} seç`} />
                  </TableCell>
                  <TableCell>
                    <div className="h-12 w-12 overflow-hidden rounded-md bg-muted">
                      {p.thumb && <img src={p.thumb} alt="" className="h-full w-full object-cover" />}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Link to="/admin/products/$id" params={{ id: p.id }} className="font-medium hover:text-primary">
                      {p.title}
                    </Link>
                    {p.categoryPath && (
                      <div className="text-xs text-muted-foreground">{p.categoryPath}</div>
                    )}
                    <div className="text-xs text-muted-foreground">Depo Kodu: {p.sku ?? "—"}</div>
                    {p.variantLabels && <div className="text-xs text-muted-foreground">{p.variantLabels}</div>}
                    <div className="text-[11px] text-muted-foreground">
                      Ekl.Tarihi: {new Date(p.created_at).toLocaleString("tr-TR")}
                    </div>
                  </TableCell>
                  <TableCell className={cn("text-right", p.hasCritical && "font-semibold text-destructive")}>
                    {p.totalStock}
                    <div className="text-xs font-normal text-muted-foreground">
                      {p.variantCount ? `${p.variantCount} varyant` : "Tekil ürün"}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="font-medium">{formatTRY(Number(p.base_price))}</div>
                    {off && p.compare_at_price && (
                      <div className="text-xs text-muted-foreground line-through">
                        {formatTRY(Number(p.compare_at_price))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {off ? <span className="text-destructive">%{off}</span> : <span className="text-muted-foreground">%0.00</span>}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex flex-wrap justify-center gap-1">
                      {p.is_active ? (
                        <Badge className="bg-emerald-600 text-[10px] hover:bg-emerald-700">Aktif</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">Pasif</Badge>
                      )}
                      {p.is_featured && <Badge variant="secondary" className="text-[10px]">Öne Çıkan</Badge>}
                      {off && <Badge className="text-[10px]">%{off}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => duplicate.mutate(p.id)}
                        disabled={duplicate.isPending}
                        aria-label="Kopyala"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Button asChild variant="ghost" size="icon" className="h-8 w-8" aria-label="Düzenle">
                        <Link to="/admin/products/$id" params={{ id: p.id }}>
                          <Pencil className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => {
                          if (window.confirm("Bu ürünü silmek istediğinize emin misiniz?")) {
                            deleteSingle.mutate(p.id);
                          }
                        }}
                        disabled={deleteSingle.isPending}
                        aria-label="Sil"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <BulkPricingDialog
        open={bulkPricingOpen}
        onClose={() => setBulkPricingOpen(false)}
        categories={data?.categories ?? []}
        onApplied={() => qc.invalidateQueries({ queryKey: ["admin-products"] })}
      />

      <Card className="flex items-center justify-between gap-3 p-3">
        <div className="text-sm text-muted-foreground">Toplam {total} sonuç</div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[4rem] text-center text-sm">
            {safePage} / {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            disabled={safePage >= pageCount}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </Card>
    </div>
  );
}
