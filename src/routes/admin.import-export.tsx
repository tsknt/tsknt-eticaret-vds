import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileUp, Link2, Loader2, Play, Save, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { slugify } from "@/lib/catalog";
import { formatTRY } from "@/lib/format";
import { fetchFeed } from "@/lib/feed.functions";
import { seedDemoData, clearDemoData } from "@/lib/demo-seed.functions";
import {
  IMPORT_FIELDS, adjustPrice, analyzeXml, buildRows, columnSamples, guessMapping, parseCsv, parseXlsx, toCsv, toXlsxBlob, toXml, xmlGrid,
  type Ending, type ImportRow, type Mapping, type XmlNode, type XmlPathStat,
} from "@/lib/import-export";
import { DEFAULT_PRODUCT_META, isPriceLocked, mergeProductSpecifications } from "@/lib/product-meta";
import { attributesToLegacy, attributeSignature, decodeVariantMeta, encodeVariantMeta, legacyAttributes } from "@/lib/variant-attributes";

export const Route = createFileRoute("/admin/import-export")({ component: ImportExportPage });

const ENDINGS: { v: Ending; l: string }[] = [
  { v: "none", l: "Yuvarlama yok" }, { v: "90", l: ",90 ile bitir" }, { v: "99", l: ",99 ile bitir" }, { v: "00", l: "Tam liraya yuvarla" },
];
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

function ImportExportPage() {
  return (
    <div>
      <AdminPageHeader title="XML / CSV Aktarım" description="Tedarikçi dosyalarından toplu ürün yükleyin, ürünlerinizi dışa aktarın, fiyat ve stokları topluca güncelleyin." />
      <Tabs defaultValue="import">
        <TabsList className="mb-6 flex-wrap">
          <TabsTrigger value="import">Toplu İçe Aktar</TabsTrigger>
          <TabsTrigger value="export">Dışa Aktar</TabsTrigger>
          <TabsTrigger value="bulk">Toplu Fiyat & Stok</TabsTrigger>
        </TabsList>
        <TabsContent value="import"><ImportTab /></TabsContent>
        <TabsContent value="export"><ExportTab /></TabsContent>
        <TabsContent value="bulk"><BulkTab /></TabsContent>
      </Tabs>
      <DemoSeedSection />
    </div>
  );
}

function DemoSeedSection() {
  const [loadingSeed, setLoadingSeed] = useState(false);
  const [loadingClear, setLoadingClear] = useState(false);
  const [seedResult, setSeedResult] = useState<any | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [clearResult, setClearResult] = useState<any | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);

  const qc = useQueryClient();

  async function handleSeed() {
    setLoadingSeed(true);
    setSeedResult(null);
    setSeedError(null);
    try {
      const res = await seedDemoData();
      if (!res.ok) {
        setSeedError(res.error);
        toast.error(res.error);
      } else {
        setSeedResult(res);
        toast.success(res.message);
        qc.invalidateQueries();
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      setSeedError(errMsg);
      toast.error(errMsg);
    } finally {
      setLoadingSeed(false);
    }
  }

  async function handleClear() {
    if (!confirm("Tüm demo verileri (DEMO-SP- siparişler, demo*@test.local müşteriler, DEMO-URN- ürünler) kalıcı olarak silinecek. Emin misiniz?")) {
      return;
    }
    setLoadingClear(true);
    setClearResult(null);
    setClearError(null);
    try {
      const res = await clearDemoData();
      if (!res.ok) {
        setClearError(res.error);
        toast.error(res.error);
      } else {
        setClearResult(res);
        toast.success(res.message);
        qc.invalidateQueries();
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      setClearError(errMsg);
      toast.error(errMsg);
    } finally {
      setLoadingClear(false);
    }
  }

  return (
    <Card className="p-6 mt-6 border-dashed">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Test / Demo Verisi Yönetimi</h3>
          <p className="text-sm text-muted-foreground">
            Test ve geliştirme amaçlı örnek kategoriler, ürünler (varyantlı/düşük stoklu), test müşterileri ve farklı durumlarda örnek siparişler yükleyin veya temizleyin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={handleSeed} disabled={loadingSeed || loadingClear}>
            {loadingSeed && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Örnek Verileri Doldur (Ürün, Müşteri, Sipariş)
          </Button>
          <Button variant="destructive" onClick={handleClear} disabled={loadingSeed || loadingClear}>
            {loadingClear && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            <Trash2 className="mr-2 h-4 w-4" />
            Tüm Demo Verilerini Toplu Sil
          </Button>
        </div>
      </div>
      {seedError && (
        <div className="mt-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive border border-destructive/20">
          <p className="font-semibold">⚠️ Örnek veriler yüklenirken hata oluştu:</p>
          <p className="mt-1 font-mono text-xs break-all">{seedError}</p>
        </div>
      )}
      {clearError && (
        <div className="mt-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive border border-destructive/20">
          <p className="font-semibold">⚠️ Demo veriler silinirken hata oluştu:</p>
          <p className="mt-1 font-mono text-xs break-all">{clearError}</p>
        </div>
      )}
      {seedResult && seedResult.summary && (
        <div className="mt-4 rounded-lg bg-muted/50 p-4 text-sm">
          <p className="font-semibold text-green-600 dark:text-green-400">✓ {seedResult.message}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><b>Kategori:</b> {seedResult.summary.categories}</div>
            <div><b>Ürün:</b> {seedResult.summary.products}</div>
            <div><b>Müşteri:</b> {seedResult.summary.customers}</div>
            <div><b>Sipariş:</b> {seedResult.summary.orders}</div>
          </div>
        </div>
      )}
      {clearResult && clearResult.deleted && (
        <div className="mt-4 rounded-lg bg-muted/50 p-4 text-sm">
          <p className="font-semibold text-destructive">🗑️ {clearResult.message}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><b>Silinen Sipariş:</b> {clearResult.deleted.orders}</div>
            <div><b>Silinen Ürün:</b> {clearResult.deleted.products}</div>
            <div><b>Silinen Kategori:</b> {clearResult.deleted.categories}</div>
            <div><b>Silinen Müşteri:</b> {clearResult.deleted.customers}</div>
          </div>
        </div>
      )}
    </Card>
  );
}

type Template = { name: string; fields: Record<string, string>; gallery: string[]; margin: string; nodePath?: string; url?: string };
const TPL_KEY = "import-templates";
const readTemplates = (): Template[] => { try { return JSON.parse(localStorage.getItem(TPL_KEY) || "[]"); } catch { return []; } };
const short = (v: string) => (v.length > 40 ? v.slice(0, 40) + "…" : v);

function ImportTab() {
  const qc = useQueryClient();
  const [grid, setGrid] = useState<string[][] | null>(null);
  const [xml, setXml] = useState<{ doc: XmlNode; nodes: XmlPathStat[] } | null>(null);
  const [nodePath, setNodePath] = useState("");
  const [source, setSource] = useState("");
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [mapping, setMapping] = useState<Mapping>({});
  const [margin, setMargin] = useState("0");
  const [fixedAdd, setFixedAdd] = useState("0");
  const [vatPct, setVatPct] = useState("0");
  const [zeroMissing, setZeroMissing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [report, setReport] = useState<{ added: number; updated: number; skipped: number; failed: string[] } | null>(null);
  const [templates, setTemplates] = useState<Template[]>(() => (typeof window === "undefined" ? [] : readTemplates()));
  const [tplName, setTplName] = useState("");
  const [activeTpl, setActiveTpl] = useState<Template | null>(null);

  function applyGrid(g: string[][], tpl: Template | null) {
    if (g.length < 2) throw new Error("Seçilen düğümde ürün satırı bulunamadı");
    setGrid(g); setReport(null);
    const head = g[0]!;
    if (tpl) {
      const m: Mapping = {};
      for (const [k, col] of Object.entries(tpl.fields)) { const i = head.indexOf(col); if (i >= 0) (m as Record<string, number>)[k] = i; }
      const gal = tpl.gallery.map((c) => head.indexOf(c)).filter((i) => i >= 0);
      if (gal.length) m.gallery = gal;
      setMapping(m); setMargin(tpl.margin);
    } else setMapping(guessMapping(head, columnSamples(g)));
  }
  function load(text: string, hint: string, name: string) {
    try {
      const t = text.trimStart();
      const tpl = activeTpl;
      if (hint.includes("xml") || t.startsWith("<")) {
        const a = analyzeXml(t);
        const path = tpl?.nodePath && a.nodes.some((n) => n.path === tpl.nodePath) ? tpl.nodePath : a.defaultPath;
        setXml({ doc: a.doc, nodes: a.nodes }); setNodePath(path);
        applyGrid(xmlGrid(a.doc, path), tpl);
      } else { setXml(null); applyGrid(parseCsv(t), tpl); }
      setSource(name);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Dosya okunamadı"); }
  }
  function changeNode(p: string) {
    if (!xml) return;
    setNodePath(p);
    try { applyGrid(xmlGrid(xml.doc, p), null); } catch (e) { toast.error(e instanceof Error ? e.message : "Düğüm okunamadı"); }
  }
  function saveTemplate() {
    if (!grid || !tplName.trim()) return;
    const head = grid[0]!;
    const fields: Record<string, string> = {};
    for (const f of IMPORT_FIELDS) { const i = mapping[f.key]; if (i != null && head[i]) fields[f.key] = head[i]!; }
    const t: Template = { name: tplName.trim(), fields, gallery: (mapping.gallery ?? []).map((i) => head[i]!).filter(Boolean), margin, ...(xml ? { nodePath } : {}), ...(source.startsWith("http") ? { url: source } : {}) };
    const next = [...templates.filter((x) => x.name !== t.name), t];
    localStorage.setItem(TPL_KEY, JSON.stringify(next)); setTemplates(next); setActiveTpl(t);
    toast.success(`"${t.name}" şablonu kaydedildi`);
  }
  function pickTemplate(name: string) {
    const t = templates.find((x) => x.name === name) ?? null;
    setActiveTpl(t);
    if (!t) return;
    if (t.url) setUrl(t.url);
    setMargin(t.margin);
    if (grid) applyGrid(xml && t.nodePath ? xmlGrid(xml.doc, t.nodePath) : grid, t);
    if (xml && t.nodePath) setNodePath(t.nodePath);
  }
  function deleteTemplate() {
    if (!activeTpl) return;
    const next = templates.filter((x) => x.name !== activeTpl.name);
    localStorage.setItem(TPL_KEY, JSON.stringify(next)); setTemplates(next); setActiveTpl(null);
  }
  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 150_000_000) { toast.error("Dosya çok büyük (en fazla 150 MB)"); return; }
    const name = f.name.toLowerCase();
    try {
      if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        const buf = await f.arrayBuffer();
        const gridData = await parseXlsx(buf);
        const tpl = activeTpl;
        setXml(null);
        applyGrid(gridData, tpl);
        setSource(f.name);
      } else {
        load(await f.text(), name, f.name);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Dosya okunamadı");
    }
  }
  async function onUrl() {
    setLoading(true);
    try {
      const r = await fetchFeed({ data: { url } });
      load(r.text, r.contentType + url.toLowerCase(), url);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Link okunamadı"); }
    finally { setLoading(false); }
  }

  function downloadTemplate(type: "csv" | "xlsx") {
    const header = ["SKU", "Ürün Adı", "Kategori", "Fiyat", "Liste Fiyatı", "Stok", "Varyant SKU", "Renk", "Seçenek", "Varyant Fiyatı", "Varyant Liste Fiyatı", "Varyant Özellikleri", "Varyant Aktif", "Varyant Görseli", "Görseller", "Açıklama", "Aktif", "Marka", "KDV Oranı", "Birim", "Desi", "Kısa Açıklama", "SEO Meta Başlık", "SEO Meta Açıklama", "Etiketler", "Min. Sipariş Adedi", "GTIN / Barkod"];
    const sampleRow = [
      "URUN-001",
      "Örnek Akıllı Saat",
      "Elektronik > Giyilebilir Teknoloji",
      1499.90,
      1999.90,
      50,
      "URUN-001-BLK",
      "Siyah",
      "Standart",
      1499.90,
      1799.90,
      "Renk=Siyah;Ölçü=Standart;Malzeme=Silikon",
      "Evet",
      "",
      "https://images.unsplash.com/photo-1523275335684-37898b6baf30|https://images.unsplash.com/photo-1505740420928-5e560c06d30e",
      "Yüksek kaliteli akıllı saat, uzun pil ömrü.",
      "Evet",
      "TechBrand",
      20,
      "Adet",
      1,
      "En yeni nesil akıllı saat",
      "Akıllı Saat Fiyatları",
      "Akıllı saat, akıllı bileklik, teknoloji",
      "akıllı saat,teknoloji",
      1,
      "8680000000001"
    ];
    if (type === "csv") {
      const csvContent = toCsv(header, [sampleRow]);
      download(csvContent, "ornek-urun-sablonu.csv", "text/csv;charset=utf-8");
    } else {
      const blob = toXlsxBlob(header, [sampleRow]);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ornek-urun-sablonu.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }

  const samples = useMemo(() => (grid ? columnSamples(grid) : []), [grid]);
  const rows = useMemo(() => (grid ? buildRows(grid, mapping, Number(margin) || 0, Number(fixedAdd) || 0, Number(vatPct) || 0) : []), [grid, mapping, margin, fixedAdd, vatPct]);
  const valid = rows.filter((r) => r.errors.length === 0);
  const invalid = rows.length - valid.length;
  const missing = IMPORT_FIELDS.filter((f) => f.required && mapping[f.key] == null);

  async function run() {
    setProgress(0); setReport(null);
    const failed: string[] = [];
    let added = 0, updated = 0;
    try {
      const [p, c] = await Promise.all([
        supabase.from("products").select("id,sku,slug,has_variants,specifications"),
        supabase.from("categories").select("id,name,slug,parent_id"),
      ]);
      if (p.error) throw p.error; if (c.error) throw c.error;
      const bySku = new Map(p.data.filter((x) => x.sku).map((x) => [x.sku!.toLowerCase(), x]));
      const slugs = new Set(p.data.map((x) => x.slug));
      const cats = new Map(c.data.map((x) => [`${x.parent_id ?? ""}|${x.name.toLowerCase()}`, x.id]));
      const catSlugs = new Set(c.data.map((x) => x.slug));
      const unique = (base: string, set: Set<string>) => { let s = base || "urun", i = 2; while (set.has(s)) s = `${base}-${i++}`; set.add(s); return s; };

      const list = [...new Map(valid.map((r) => [r.sku.toLowerCase(), r])).values()];
      const variantsBySku = new Map<string, ImportRow[]>();
      for (const r of valid) {
        const key = r.sku.toLowerCase();
        if (!r.variantSku && !Object.keys(r.variantAttributes).length && r.variantPrice == null) continue;
        const group = variantsBySku.get(key) ?? [];
        group.push(r);
        variantsBySku.set(key, group);
      }
      const leafOf = new Map<string, string | null>();

      for (const r of list) {
        if (!r.categoryPath.length || bySku.has(r.sku.toLowerCase()) || leafOf.has(r.category)) continue;
        let parent: string | null = null;
        for (const name of r.categoryPath) {
          const key = `${parent ?? ""}|${name.toLowerCase()}`;
          let id = cats.get(key);
          if (!id) {
            const { data, error }: { data: { id: string } | null; error: { message: string } | null } = await supabase.from("categories").insert({ name, parent_id: parent, slug: unique(slugify(name), catSlugs) }).select("id").single();
            if (error) { failed.push(`Kategori "${name}": ${error.message}`); parent = null; break; }
            id = data!.id; cats.set(key, id);
          }
          parent = id;
        }
        leafOf.set(r.category, parent);
      }

      let done = 0;
      const batchSize = 50;
      for (const part of chunk(list, batchSize)) {
        const updates: any[] = [];
        const inserts: any[] = [];
        const insertImages: { productSku: string; images: string[] }[] = [];

        for (const r of part) {
          const ex = bySku.get(r.sku.toLowerCase());
          if (ex) {
            const patch: any = isPriceLocked(ex.specifications) ? {} : { base_price: r.price };
            if (r.compareAtPrice !== null) patch.compare_at_price = r.compareAtPrice;
            if (!ex.has_variants) patch.stock_quantity = r.stock;
            if (r.brand) patch.brand = r.brand;
            if (r.vatRate != null) patch.vat_rate = r.vatRate;
            if (r.unit) patch.unit = r.unit;
            if (r.desi != null) patch.desi = r.desi;
            if (r.shortDescription) patch.short_description = r.shortDescription;
            if (r.seoTitle) patch.seo_title = r.seoTitle;
            if (r.seoDescription) patch.seo_description = r.seoDescription;
            if (r.tags.length) patch.tags = r.tags;
            if (r.minOrderQty != null) patch.min_order_qty = r.minOrderQty;
            if (r.barcode) patch.barcode = r.barcode;
            if (variantsBySku.has(r.sku.toLowerCase())) patch.has_variants = true;
            patch.is_active = r.active;

            if (Object.keys(patch).length) {
              updates.push({ id: ex.id, ...patch });
            }
            updated++;
          } else {
            const newSlug = unique(slugify(r.title), slugs);
            inserts.push({
              title: r.title,
              slug: newSlug,
              sku: r.sku,
              base_price: r.price,
              compare_at_price: r.compareAtPrice,
              stock_quantity: r.stock,
              has_variants: variantsBySku.has(r.sku.toLowerCase()),
              description: r.description || null,
              category_id: leafOf.get(r.category) ?? null,
              brand: r.brand || null,
              vat_rate: r.vatRate,
              unit: r.unit,
              desi: r.desi,
              short_description: r.shortDescription || null,
              seo_title: r.seoTitle || null,
              seo_description: r.seoDescription || null,
              tags: r.tags,
              min_order_qty: r.minOrderQty,
              barcode: r.barcode || r.sku,
              is_active: r.active,
              specifications: mergeProductSpecifications([], {
                ...DEFAULT_PRODUCT_META,
                priceMode: "xml",
                marginPercent: Number(margin) || 0,
                fixedAdd: Number(fixedAdd) || 0,
                vatPercent: Number(vatPct) || 0,
              }),
            });
            if (r.images.length) {
              insertImages.push({ productSku: r.sku, images: r.images });
            }
            added++;
          }
        }

        for (const up of updates) {
          const { id, ...fields } = up;
          const { error } = await supabase.from("products").update(fields).eq("id", id);
          if (error) failed.push(`Güncelleme hatası: ${error.message}`);
        }

        if (inserts.length > 0) {
          const { data: insertedProducts, error: insErr } = await supabase.from("products").insert(inserts).select("id, sku");
          if (insErr) {
            failed.push(`Toplu ekleme hatası: ${insErr.message}`);
          } else if (insertedProducts) {
            const insIdMap = new Map(insertedProducts.map((p) => [p.sku?.toLowerCase(), p.id]));
            const allImages: { product_id: string; image_url: string; sort_order: number }[] = [];
            for (const imgGroup of insertImages) {
              const pId = insIdMap.get(imgGroup.productSku.toLowerCase());
              if (pId) {
                imgGroup.images.forEach((imgUrl, sIdx) => {
                  allImages.push({ product_id: pId, image_url: imgUrl, sort_order: sIdx });
                });
              }
            }
            if (allImages.length > 0) {
              await supabase.from("product_images").insert(allImages);
            }
          }
        }

        done += part.length;
        setProgress(Math.round((done / list.length) * 100));
      }

      if (variantsBySku.size > 0) {
        const idBySku = new Map<string, string>();
        for (const skuChunk of chunk([...variantsBySku.keys()], 50)) {
          const { data: found, error: findErr } = await supabase.from("products").select("id,sku").in("sku", skuChunk);
          if (findErr) throw findErr;
          for (const row of found ?? []) if (row.sku) idBySku.set(row.sku.toLowerCase(), row.id);
        }
        type VariantRow = { id: string; product_id: string; sku: string | null; color_name: string | null; color_hex: string | null; size: string | null };
        const existingByProduct = new Map<string, VariantRow[]>();
        const productIds = [...new Set([...idBySku.values()])];
        for (const idChunk of chunk(productIds, 50)) {
          const { data: variantData, error: varErr } = await supabase
            .from("product_variants")
            .select("id,product_id,sku,color_name,color_hex,size")
            .in("product_id", idChunk);
          if (varErr) throw varErr;
          for (const v of (variantData ?? []) as VariantRow[]) {
            const arr = existingByProduct.get(v.product_id) ?? [];
            arr.push(v);
            existingByProduct.set(v.product_id, arr);
          }
        }

        for (const [sku, variantRows] of variantsBySku) {
          const productId = idBySku.get(sku);
          if (!productId) continue;
          const existing = existingByProduct.get(productId) ?? [];
          for (const r of variantRows) {
            const attributes = r.variantAttributes;
            const signature = attributeSignature(attributes);
            const match = existing.find((v) =>
              r.variantSku
                ? v.sku === r.variantSku
                : attributeSignature(decodeVariantMeta(v.color_hex)?.attributes ?? legacyAttributes(v.color_name, v.size, "Seçenek")) === signature,
            );
            const legacy = attributesToLegacy(attributes);
            const payload = {
              product_id: productId,
              color_name: legacy.color_name || r.color || null,
              color_hex: encodeVariantMeta({
                attributes,
                compare_at_price: r.variantCompareAtPrice,
                is_active: r.variantActive,
                image_url: r.variantImage || null,
                color_hex: null,
              }),
              size: legacy.size || r.option || null,
              stock_quantity: r.stock,
              sku: r.variantSku || null,
              price_override: r.variantPrice ?? r.price,
            };
            if (match) {
              const { error } = await supabase.from("product_variants").update(payload).eq("id", match.id);
              if (error) failed.push(`${r.variantSku || sku}: varyant güncellenemedi (${error.message})`);
            } else {
              const { data: created, error } = await supabase.from("product_variants").insert(payload).select("id,product_id,sku,color_name,color_hex,size").single();
              if (error) failed.push(`${r.variantSku || sku}: varyant eklenemedi (${error.message})`);
              else if (created) existing.push(created as VariantRow);
            }
          }
        }
      }

      if (zeroMissing) {
        const importedSkus = new Set(list.map((r) => r.sku.toLowerCase()));
        const missingProducts = p.data.filter((x) => x.sku && !importedSkus.has(x.sku.toLowerCase()));
        if (missingProducts.length > 0) {
          const missingIds = missingProducts.map((x) => x.id);
          for (const chunkIds of chunk(missingIds, 50)) {
            await supabase.from("products").update({ stock_quantity: 0, is_active: false }).in("id", chunkIds);
          }
        }
      }

      setReport({ added, updated, skipped: invalid, failed });
      toast.success(`Aktarım tamamlandı: ${added} eklendi, ${updated} güncellendi`);
      qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Aktarım başarısız");
    } finally { setProgress(null); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border bg-card text-card-foreground shadow-sm">
        <div>
          <h4 className="font-semibold text-sm">Toplu İçe Aktarım Örnek Şablonları</h4>
          <p className="text-xs text-muted-foreground">Tüm veritabanı alanlarını içeren ve örnek ürün barındıran şablonları indirerek veri yükleyin.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadTemplate("xlsx")}>
            <Download className="mr-2 h-4 w-4" /> Örnek Excel Şablonu (.xlsx)
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadTemplate("csv")}>
            <Download className="mr-2 h-4 w-4" /> Örnek CSV Şablonu (.csv)
          </Button>
        </div>
      </div>

      {templates.length > 0 && (
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <Label>Kayıtlı tedarikçi şablonu</Label>
            <Select value={activeTpl?.name ?? "none"} onValueChange={(v) => pickTemplate(v === "none" ? "" : v)}>
              <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Şablon yok (otomatik eşleştir) —</SelectItem>
                {templates.map((t) => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {activeTpl && <Button variant="ghost" size="sm" onClick={deleteTemplate}><Trash2 className="h-4 w-4" /> Şablonu sil</Button>}
          <p className="text-xs text-muted-foreground">Şablon seçiliyken yüklenen dosyada alanlar, ürün düğümü ve kâr marjı otomatik ayarlanır{activeTpl?.url ? "; link de dolduruldu" : ""}.</p>
        </Card>
      )}
      <Card className="grid gap-6 p-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label className="flex items-center gap-2"><FileUp className="h-4 w-4" /> Bilgisayardan dosya (.csv / .xml / .xlsx)</Label>
          <Input type="file" accept=".csv,.xml,.txt,.xlsx,.xls,text/csv,application/xml,text/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <div className="space-y-2">
          <Label className="flex items-center gap-2"><Link2 className="h-4 w-4" /> Tedarikçi XML linki</Label>
          <div className="flex gap-2">
            <Input placeholder="https://tedarikci.com/urunler.xml" value={url} onChange={(e) => setUrl(e.target.value)} />
            <Button onClick={onUrl} disabled={!url || loading}>{loading ? "İndiriliyor…" : "Getir"}</Button>
          </div>
        </div>
      </Card>

      {grid && (<>
        <Card className="p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-semibold">Alan Eşleştirme</h3>
              <p className="text-sm text-muted-foreground">{source} · {grid.length - 1} ürün okundu. Her alanın yanında ilk üründeki örnek değer görünür.</p>
            </div>
            {xml && (
              <div className="w-full space-y-1.5 sm:w-80">
                <Label>Ürün düğümü yolu</Label>
                <Select value={nodePath} onValueChange={changeNode}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{xml.nodes.map((n) => <SelectItem key={n.path} value={n.path}>{n.path} ({n.count} adet)</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {IMPORT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label>{f.label}{f.required && " *"}</Label>
                <Select value={mapping[f.key] == null ? "none" : String(mapping[f.key])} onValueChange={(v) => setMapping((m) => { const n = { ...m }; if (v === "none") delete n[f.key]; else n[f.key] = Number(v); return n; })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— Kullanma —</SelectItem>
                    {grid[0]!.map((h, i) => <SelectItem key={i} value={String(i)}>{h || `Sütun ${i + 1}`}{samples[i] ? ` — (Örnek: "${short(samples[i]!)}")` : " — (boş)"}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <div className="space-y-1.5">
              <Label>Kâr marjı ekle (%)</Label>
              <Input type="number" min="0" step="1" value={margin} onChange={(e) => setMargin(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Sabit ek tutar (+TL)</Label>
              <Input type="number" min="0" step="1" value={fixedAdd} onChange={(e) => setFixedAdd(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>KDV Oranı (%)</Label>
              <Input type="number" min="0" step="1" value={vatPct} onChange={(e) => setVatPct(e.target.value)} />
            </div>
            <div className="flex items-center space-x-2 pt-6">
              <Checkbox id="zeroMissing" checked={zeroMissing} onCheckedChange={(c) => setZeroMissing(!!c)} />
              <Label htmlFor="zeroMissing" className="text-xs font-medium cursor-pointer">XML'de olmayanların stoğunu 0 yap / pasife al</Label>
            </div>
          </div>
          <div className="mt-5">
            <Label>Ek galeri görselleri</Label>
            <p className="mb-2 text-xs text-muted-foreground">Seçilen sütunlardaki görsel linkleri ana görselden sonra sırayla ürün galerisine eklenir.</p>
            <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
              {grid[0]!.map((h, i) => i === mapping.image ? null : (
                <label key={i} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={mapping.gallery?.includes(i) ?? false} onCheckedChange={(c) => setMapping((m) => {
                    const g = new Set(m.gallery ?? []); if (c) g.add(i); else g.delete(i);
                    return { ...m, gallery: [...g].sort((x, y) => x - y) };
                  })} />
                  <span className="truncate">{h}<span className="text-muted-foreground">{samples[i] ? ` — ${short(samples[i]!)}` : ""}</span></span>
                </label>
              ))}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-end gap-2 border-t pt-4">
            <div className="space-y-1.5">
              <Label>Tedarikçi şablonu olarak kaydet</Label>
              <Input placeholder="Örn: Ebijuteri XML" value={tplName} onChange={(e) => setTplName(e.target.value)} className="w-60" />
            </div>
            <Button variant="outline" onClick={saveTemplate} disabled={!tplName.trim()}><Save className="h-4 w-4" /> Kaydet</Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">SKU'su mağazada olan ürünlerin yalnızca fiyatı ve stoğu güncellenir; yenileri tekil ürün olarak eklenir. "Giyim &gt; Kadın &gt; Elbise" gibi kategori yolları ağaç olarak oluşturulur ve ürün en alt kategoriye bağlanır.</p>
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">Önizleme (ilk 5 ürün)</h3>
              <p className="text-sm text-muted-foreground">{valid.length} aktarılabilir · {invalid} hatalı satır atlanacak</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPreviewOpen(true)} disabled={valid.length === 0}>XML Önizle / Test Et</Button>
              <Button onClick={run} disabled={progress !== null || missing.length > 0 || valid.length === 0}><Play className="h-4 w-4" /> Aktarımı Başlat</Button>
            </div>
          </div>
          {missing.length > 0 && <p className="mb-3 text-sm text-destructive">Eşleştirilmesi gereken alanlar: {missing.map((m) => m.label).join(", ")}</p>}
          {progress !== null && <div className="mb-4 space-y-1"><Progress value={progress} /><p className="text-xs text-muted-foreground">%{progress}</p></div>}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Satır</TableHead><TableHead>SKU</TableHead><TableHead>Ürün</TableHead><TableHead>Satış fiyatı</TableHead><TableHead>Stok</TableHead><TableHead>Kategori</TableHead><TableHead>Durum</TableHead></TableRow></TableHeader>
              <TableBody>
                {rows.slice(0, 5).map((r) => (
                  <TableRow key={r.record}>
                    <TableCell>{r.record}</TableCell><TableCell className="font-mono text-xs">{r.sku}</TableCell>
                    <TableCell className="flex items-center gap-2">{r.image && <img src={r.image} alt="" className="h-10 w-8 rounded object-cover" />}{r.title}</TableCell>
                    <TableCell>{formatTRY(r.price)}</TableCell><TableCell>{r.stock}</TableCell><TableCell>{r.category || "—"}</TableCell>
                    <TableCell className={r.errors.length ? "text-destructive" : ""}>{r.errors.join(", ") || "Hazır"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {report && (
            <div className="mt-4 rounded-md border bg-muted/40 p-4 text-sm">
              <p className="font-medium">Rapor: {report.added} ürün eklendi · {report.updated} ürün güncellendi · {report.skipped} satır atlandı</p>
              {report.failed.length > 0 && <ul className="mt-2 list-disc pl-5 text-destructive">{report.failed.slice(0, 10).map((f) => <li key={f}>{f}</li>)}</ul>}
            </div>
          )}
        </Card>
      </>)}

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[85vh] w-full max-w-4xl overflow-y-auto p-6 bg-background">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">XML Önizleme ve Fiyat Testi (İlk 5 Ürün)</h3>
              <Button variant="ghost" size="sm" onClick={() => setPreviewOpen(false)}>Kapat</Button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Toplam {valid.length} geçerli ürün bulundu. Uygulanan kâr marjı (%{margin}), sabit ek ({fixedAdd} TL) ve KDV (%{vatPct}) hesaplamaları:
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Ürün Adı</TableHead>
                  <TableHead>Tedarikçi Fiyatı</TableHead>
                  <TableHead>Hesaplanan Satış Fiyatı</TableHead>
                  <TableHead>Stok</TableHead>
                  <TableHead>Kategori</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {valid.slice(0, 5).map((r, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono text-xs">{r.sku}</TableCell>
                    <TableCell className="font-medium">{r.title}</TableCell>
                    <TableCell>{formatTRY(r.rawPrice)}</TableCell>
                    <TableCell className="font-semibold text-primary">{formatTRY(r.price)}</TableCell>
                    <TableCell>{r.stock}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.category || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="mt-6 flex justify-end">
              <Button onClick={() => setPreviewOpen(false)}>Tamam</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function download(content: string, name: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function loadAll() {
  const { data, error } = await supabase.from("products")
    .select("id,title,slug,sku,description,base_price,compare_at_price,is_active,has_variants,stock_quantity,option_label,brand,vat_rate,unit,desi,short_description,seo_title,seo_description,tags,min_order_qty,barcode,categories(name),product_images(image_url,sort_order),product_variants(sku,color_name,color_hex,size,stock_quantity,price_override)")
    .order("created_at");
  if (error) throw error;
  return data.map((p) => ({ ...p, images: [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image_url) }));
}

function ExportTab() {
  const [busy, setBusy] = useState<string | null>(null);
  const stamp = new Date().toISOString().slice(0, 10);
  async function exp(kind: "csv" | "xlsx" | "xml") {
    setBusy(kind);
    try {
      const list = await loadAll();
      const header = ["SKU", "Ürün Adı", "Kategori", "Fiyat", "Liste Fiyatı", "Stok", "Varyant SKU", "Renk", "Seçenek", "Varyant Fiyatı", "Varyant Liste Fiyatı", "Varyant Özellikleri", "Varyant Aktif", "Varyant Görseli", "Görseller", "Açıklama", "Aktif", "Marka", "KDV Oranı", "Birim", "Desi", "Kısa Açıklama", "SEO Meta Başlık", "SEO Meta Açıklama", "Etiketler", "Min. Sipariş Adedi", "GTIN / Barkod"];
      const variantAttributes = (v: { color_name: string | null; color_hex: string | null; size: string | null }, label: string) => {
        const meta = decodeVariantMeta(v.color_hex);
        return meta ? meta.attributes : legacyAttributes(v.color_name, v.size, label);
      };
      const rows = list.flatMap((p) => {
        const base = [p.sku, p.title, p.categories?.name ?? "", Number(p.base_price), p.compare_at_price == null ? null : Number(p.compare_at_price)];
        const commonTail = [
          p.images.join("|"),
          p.description ?? "",
          p.is_active ? "Evet" : "Hayır",
          p.brand ?? "",
          p.vat_rate ?? 20,
          p.unit ?? "Adet",
          p.desi ?? 0,
          p.short_description ?? "",
          p.seo_title ?? "",
          p.seo_description ?? "",
          (p.tags ?? []).join(","),
          p.min_order_qty ?? 1,
          p.barcode ?? p.sku
        ];
        if (!p.has_variants || p.product_variants.length === 0) return [[...base, p.stock_quantity, "", "", "", "", "", "", "", "", ...commonTail]];
        return p.product_variants.map((v) => {
          const meta = decodeVariantMeta(v.color_hex);
          const attrs = variantAttributes(v, p.option_label ?? "Seçenek");
          const attrText = Object.entries(attrs).map(([key, value]) => `${key}=${value}`).join(";");
          return [...base, v.stock_quantity, v.sku ?? "", v.color_name ?? "", v.size ?? "", v.price_override == null ? null : Number(v.price_override), meta?.compare_at_price ?? "", attrText, (meta?.is_active ?? true) ? "Evet" : "Hayır", meta?.image_url ?? "", ...commonTail];
        });
      });

      if (kind === "csv") {
        download(toCsv(header, rows as (string | number | null)[][]), `urunler-${stamp}.csv`, "text/csv;charset=utf-8");
      } else if (kind === "xlsx") {
        const blob = toXlsxBlob(header, rows as (string | number | null)[][]);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `urunler-${stamp}.xlsx`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } else {
        download(toXml(list.map((p) => ({
          Id: p.id, Sku: p.sku, Name: p.title, Category: p.categories?.name ?? "", Price: Number(p.base_price),
          ListPrice: p.compare_at_price ?? "", Currency: "TRY",
          Stock: p.has_variants ? p.product_variants.reduce((s, v) => s + v.stock_quantity, 0) : p.stock_quantity,
          Active: p.is_active, Description: p.description ?? "", Images: p.images,
          Brand: p.brand, VatRate: p.vat_rate, Unit: p.unit, Desi: p.desi, Barcode: p.barcode,
          Variants: p.has_variants ? p.product_variants.map((v) => ({ Sku: v.sku ?? "", Color: v.color_name ?? "", Option: v.size ?? "", OptionName: p.option_label, Stock: v.stock_quantity, Price: v.price_override ?? Number(p.base_price) })) : [],
        }))), `urunler-${stamp}.xml`, "application/xml");
      }
      toast.success(`${list.length} ürün dışa aktarıldı`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Dışa aktarma başarısız"); }
    finally { setBusy(null); }
  }
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <Card className="p-6">
        <h3 className="font-semibold">CSV (Excel uyumlu)</h3>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">Her varyant ayrı satırda; fiyat, stok, kategori ve görsel linkleriyle. CSV formatında indirir.</p>
        <Button onClick={() => exp("csv")} disabled={!!busy}><Download className="h-4 w-4" /> {busy === "csv" ? "Hazırlanıyor…" : "CSV İndir"}</Button>
      </Card>
      <Card className="p-6">
        <h3 className="font-semibold">Excel (.xlsx) Olarak Dışa Aktar</h3>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">Tüm ürün ve varyant detaylarını doğrudan Microsoft Excel formatında (.xlsx) dışa aktarır.</p>
        <Button onClick={() => exp("xlsx")} disabled={!!busy}><Download className="h-4 w-4" /> {busy === "xlsx" ? "Hazırlanıyor…" : "Excel İndir"}</Button>
      </Card>
      <Card className="p-6">
        <h3 className="font-semibold">E-Ticaret XML</h3>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">Pazaryerleri ve diğer sistemler için standart ürün XML'i; varyantlar ürünün içinde yer alır.</p>
        <Button onClick={() => exp("xml")} disabled={!!busy}><Download className="h-4 w-4" /> {busy === "xml" ? "Hazırlanıyor…" : "XML İndir"}</Button>
      </Card>
    </div>
  );
}

function BulkTab() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["bulk-products"],
    queryFn: async () => {
      const [p, c] = await Promise.all([
        supabase.from("products").select("id,title,base_price,category_id,has_variants,stock_quantity,product_variants(id,price_override,stock_quantity)"),
        supabase.from("categories").select("id,name,parent_id").order("sort_order"),
      ]);
      if (p.error) throw p.error; if (c.error) throw c.error;
      return { products: p.data, categories: c.data };
    },
  });
  const [cat, setCat] = useState("all");
  const [pct, setPct] = useState("0");
  const [ending, setEnding] = useState<Ending>("none");
  const [stockMode, setStockMode] = useState<"none" | "add" | "set">("none");
  const [stockVal, setStockVal] = useState("0");
  const [progress, setProgress] = useState<number | null>(null);

  const targets = useMemo(() => {
    if (!data) return [];
    if (cat === "all") return data.products;
    const ids = new Set([cat, ...data.categories.filter((c) => c.parent_id === cat).map((c) => c.id)]);
    return data.products.filter((p) => p.category_id && ids.has(p.category_id));
  }, [data, cat]);
  const p = Number(pct) || 0, sv = Math.floor(Number(stockVal) || 0);
  const priceOn = p !== 0 || ending !== "none";
  const newStock = (s: number) => Math.max(0, stockMode === "add" ? s + sv : stockMode === "set" ? sv : s);

  async function apply() {
    if (!confirm(`${targets.length} ürün güncellenecek. Emin misiniz?`)) return;
    setProgress(0);
    let done = 0, failed = 0;
    for (const part of chunk(targets, 15)) {
      await Promise.all(part.map(async (t) => {
        const patch: { base_price?: number; stock_quantity?: number } = {};
        if (priceOn) patch.base_price = adjustPrice(Number(t.base_price), p, ending);
        if (stockMode !== "none" && !t.has_variants) patch.stock_quantity = newStock(t.stock_quantity);
        const ops = [];
        if (Object.keys(patch).length) ops.push(supabase.from("products").update(patch).eq("id", t.id));
        if (t.has_variants) for (const v of t.product_variants) {
          const vp: { price_override?: number; stock_quantity?: number } = {};
          if (priceOn && v.price_override != null) vp.price_override = adjustPrice(Number(v.price_override), p, ending);
          if (stockMode !== "none") vp.stock_quantity = newStock(v.stock_quantity);
          if (Object.keys(vp).length) ops.push(supabase.from("product_variants").update(vp).eq("id", v.id));
        }
        const res = await Promise.all(ops);
        if (res.some((r) => r.error)) failed++;
      }));
      done += part.length;
      setProgress(Math.round((done / targets.length) * 100));
    }
    setProgress(null);
    if (failed) toast.error(`${failed} ürün güncellenemedi`); else toast.success(`${targets.length} ürün güncellendi`);
    qc.invalidateQueries();
  }

  return (
    <div className="space-y-6">
      <Card className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Kapsam</Label>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm mağaza</SelectItem>
              {data?.categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.parent_id ? "— " : ""}{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Fiyat değişimi (%) — zam için +, indirim için −</Label>
          <Input type="number" step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Yuvarlama</Label>
          <Select value={ending} onValueChange={(v) => setEnding(v as Ending)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{ENDINGS.map((e) => <SelectItem key={e.v} value={e.v}>{e.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Stok işlemi</Label>
          <Select value={stockMode} onValueChange={(v) => setStockMode(v as typeof stockMode)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Stoğa dokunma</SelectItem>
              <SelectItem value="add">Stoğa ekle / çıkar (adet)</SelectItem>
              <SelectItem value="set">Stoğu şu değere ayarla</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {stockMode !== "none" && (
          <div className="space-y-1.5">
            <Label>{stockMode === "add" ? "Adet (+/−)" : "Yeni stok"}</Label>
            <Input type="number" step="1" value={stockVal} onChange={(e) => setStockVal(e.target.value)} />
          </div>
        )}
      </Card>
      <Card className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{targets.length} ürün etkilenecek. Varyantlarda stok her varyanta ayrı uygulanır.</p>
          <Button onClick={apply} disabled={progress !== null || targets.length === 0 || (!priceOn && stockMode === "none")}>Güncellemeyi Uygula</Button>
        </div>
        {progress !== null && <Progress value={progress} className="mb-4" />}
        <Table>
          <TableHeader><TableRow><TableHead>Ürün</TableHead><TableHead>Mevcut fiyat</TableHead><TableHead>Yeni fiyat</TableHead></TableRow></TableHeader>
          <TableBody>
            {targets.slice(0, 5).map((t) => (
              <TableRow key={t.id}>
                <TableCell>{t.title}</TableCell>
                <TableCell>{formatTRY(Number(t.base_price))}</TableCell>
                <TableCell className="font-medium">{formatTRY(priceOn ? adjustPrice(Number(t.base_price), p, ending) : Number(t.base_price))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
