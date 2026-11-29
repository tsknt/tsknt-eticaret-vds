import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { BulkCsvTools } from "@/components/admin/BulkCsvTools";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchFeed } from "@/lib/feed.functions";
import { runAllSupplierSyncs, runSupplierSync } from "@/lib/supplier.functions";
import { analyzeXml, xmlGrid, type XmlNode, type XmlPathStat } from "@/lib/import-export";
import {
  SUPPLIER_FIELDS,
  normalizeSupplierMapping,
  parseSupplierRows,
  suggestSupplierMapping,
  supplierColumnSamples,
  type SupplierFieldKey,
  type SupplierMapping,
} from "@/lib/supplier-sync";
import { formatDate, formatTRY } from "@/lib/format";

export const Route = createFileRoute("/admin/entegrasyonlar")({ component: IntegrationsPage });

function IntegrationsPage() {
  return (
    <div>
      <AdminPageHeader
        title="Tedarikçi Entegrasyonları"
        description="XML tedarikçilerini bağlayın, kâr marjı kurallarını yönetin ve Excel/CSV ile toplu işlem yapın."
      />
      <Tabs defaultValue="suppliers">
        <TabsList className="mb-6 flex-wrap">
          <TabsTrigger value="suppliers">Tedarikçiler</TabsTrigger>
          <TabsTrigger value="pricing">Kâr Marjı Kuralları</TabsTrigger>
          <TabsTrigger value="bulk">Excel / CSV Toplu İşlem</TabsTrigger>
          <TabsTrigger value="xml-feed">XML Feed</TabsTrigger>
        </TabsList>
        <TabsContent value="suppliers">
          <SuppliersTab />
        </TabsContent>
        <TabsContent value="pricing">
          <PricingTab />
        </TabsContent>
        <TabsContent value="bulk">
          <BulkCsvTools />
        </TabsContent>
        <TabsContent value="xml-feed">
          <XmlFeedTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

type SupplierRow = Tables<"suppliers">;

type SupplierDraft = {
  id?: string;
  name: string;
  feed_url: string;
  items_path: string;
  default_markup_percent: number;
  default_markup_fixed: number;
  vat_percent: number;
  is_active: boolean;
  mapping: SupplierMapping;
};

const EMPTY_SUPPLIER: SupplierDraft = {
  name: "",
  feed_url: "",
  items_path: "",
  default_markup_percent: 30,
  default_markup_fixed: 0,
  vat_percent: 20,
  is_active: true,
  mapping: {},
};

const draftFrom = (supplier: SupplierRow): SupplierDraft => ({
  id: supplier.id,
  name: supplier.name,
  feed_url: supplier.feed_url,
  items_path: supplier.items_path,
  default_markup_percent: Number(supplier.default_markup_percent),
  default_markup_fixed: Number(supplier.default_markup_fixed),
  vat_percent: Number(supplier.vat_percent),
  is_active: supplier.is_active,
  mapping: normalizeSupplierMapping(supplier.mapping),
});

const syncTone = (status: string | null) =>
  status === "ok"
    ? "bg-success/15 text-success border-success/40"
    : status === "error"
      ? "bg-destructive/10 text-destructive border-destructive/30"
      : status === "running"
        ? "bg-warning/15 text-foreground border-warning/40"
        : "bg-muted text-muted-foreground border-border";

function SuppliersTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<SupplierDraft | null>(null);

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ["admin-suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-suppliers"] });
    qc.invalidateQueries({ queryKey: ["bulk-products"] });
  };

  const syncOne = useMutation({
    mutationFn: (supplierId: string) => runSupplierSync({ data: { supplierId } }),
    onSuccess: (result) => {
      toast.success(
        `${result.supplierName}: ${result.added} eklendi, ${result.updated} güncellendi, ${result.removed} stok sıfırlandı`,
      );
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const syncAll = useMutation({
    mutationFn: () => runAllSupplierSyncs(),
    onSuccess: (runs) => {
      const ok = runs.filter((run) => run.ok).length;
      if (ok) toast.success(`${ok}/${runs.length} tedarikçi senkronize edildi`);
      const failed = runs.filter((run) => !run.ok);
      if (failed.length)
        toast.error(failed.map((run) => `${run.supplierName}: ${run.error}`).join(" · "));
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("suppliers").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("suppliers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tedarikçi silindi");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <Card className="p-4 text-sm">
        <p className="font-medium">Otomatik senkronizasyon &amp; Bellek Dostu Akış Motoru</p>
        <p className="mt-1 text-muted-foreground">
          Büyük kataloglar (50.000+ ürün) 250&apos;şerli paketler (batch) halinde akış (streaming) yöntemiyle bellek dostu şekilde işlenir. 
          Harici bir zamanlayıcıdan <code className="rounded bg-muted px-1">POST /api/public/supplier-sync</code> adresine{" "}
          <code className="mx-1 rounded bg-muted px-1">
            Authorization: Bearer &lt;LOVABLE_CRON_SECRET&gt;
          </code>{" "}
          ile istek atın. Gövdeye{" "}
          <code className="rounded bg-muted px-1">{'{ "supplierId": "..." }'}</code> vererek tek
          tedarikçiyi, boş gövdeyle tüm aktif tedarikçileri senkronize edebilirsiniz.
        </p>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{suppliers.length} tedarikçi tanımlı</p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => syncAll.mutate()}
            disabled={syncAll.isPending || !suppliers.length}
          >
            <RefreshCw className={syncAll.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} /> Tümünü
            Senkronize Et
          </Button>
          <Button onClick={() => setEditing({ ...EMPTY_SUPPLIER })}>
            <Plus className="h-4 w-4" /> Yeni Tedarikçi
          </Button>
        </div>
      </div>

      {editing && (
        <SupplierEditor
          key={editing.id ?? "new"}
          draft={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}

      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tedarikçi</TableHead>
              <TableHead>Feed</TableHead>
              <TableHead>Varsayılan Marj / KDV</TableHead>
              <TableHead>Son Senkron</TableHead>
              <TableHead>Aktif</TableHead>
              <TableHead className="text-right">İşlem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && !suppliers.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  Henüz tedarikçi eklenmedi.
                </TableCell>
              </TableRow>
            )}
            {suppliers.map((supplier) => (
              <TableRow key={supplier.id}>
                <TableCell>
                  <p className="font-medium">{supplier.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {supplier.items_path || "Otomatik düğüm"}
                  </p>
                </TableCell>
                <TableCell className="max-w-[220px]">
                  <span className="block truncate font-mono text-xs" title={supplier.feed_url}>
                    {supplier.feed_url}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  %{Number(supplier.default_markup_percent)} +{" "}
                  {formatTRY(Number(supplier.default_markup_fixed))} · KDV %
                  {Number(supplier.vat_percent)}
                </TableCell>
                <TableCell className="text-sm">
                  <Badge variant="outline" className={syncTone(supplier.last_sync_status)}>
                    {supplier.last_sync_status ?? "hiç"}
                  </Badge>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {supplier.last_synced_at ? formatDate(supplier.last_synced_at) : "—"}
                  </p>
                  {supplier.last_sync_message && (
                    <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                      {supplier.last_sync_message}
                    </p>
                  )}
                </TableCell>
                <TableCell>
                  <Switch
                    checked={supplier.is_active}
                    onCheckedChange={(checked) =>
                      toggleActive.mutate({ id: supplier.id, is_active: checked })
                    }
                  />
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => syncOne.mutate(supplier.id)}
                      disabled={syncOne.isPending && syncOne.variables === supplier.id}
                    >
                      <RefreshCw
                        className={
                          syncOne.isPending && syncOne.variables === supplier.id
                            ? "h-4 w-4 animate-spin"
                            : "h-4 w-4"
                        }
                      />{" "}
                      Senkronize
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(draftFrom(supplier))}
                      aria-label="Düzenle"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Sil"
                      onClick={() => {
                        if (confirm(`"${supplier.name}" tedarikçisi silinsin mi?`))
                          remove.mutate(supplier.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

type FeedPreview = { doc: XmlNode; grid: string[][]; nodes: XmlPathStat[]; path: string };

function SupplierEditor({
  draft,
  onClose,
  onSaved,
}: {
  draft: SupplierDraft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(draft.name);
  const [feedUrl, setFeedUrl] = useState(draft.feed_url);
  const [itemsPath, setItemsPath] = useState(draft.items_path);
  const [markup, setMarkup] = useState(String(draft.default_markup_percent));
  const [fixed, setFixed] = useState(String(draft.default_markup_fixed));
  const [vat, setVat] = useState(String(draft.vat_percent));
  const [active, setActive] = useState(draft.is_active);
  const [mapping, setMapping] = useState<SupplierMapping>(draft.mapping);
  const [feed, setFeed] = useState<FeedPreview | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(false);

  const headers = useMemo(() => {
    const set = new Set<string>(feed?.grid[0] ?? []);
    for (const field of SUPPLIER_FIELDS) {
      const value = mapping[field.key];
      if (typeof value === "string" && value) set.add(value);
    }
    for (const value of mapping.gallery ?? []) set.add(value);
    for (const pair of mapping.specs ?? []) {
      if (pair.key) set.add(pair.key);
      if (pair.value) set.add(pair.value);
    }
    return [...set];
  }, [feed, mapping]);

  const samples = useMemo(() => {
    if (!feed) return new Map<string, string>();
    const values = supplierColumnSamples(feed.grid);
    return new Map((feed.grid[0] ?? []).map((header, i) => [header, values[i] ?? ""]));
  }, [feed]);

  const preview = useMemo(
    () => (feed ? parseSupplierRows(feed.grid, mapping).slice(0, 3) : []),
    [feed, mapping],
  );

  async function loadFeed() {
    const url = feedUrl.trim();
    if (!url) {
      toast.error("Önce XML adresini girin");
      return;
    }
    setLoadingFeed(true);
    try {
      const response = await fetchFeed({ data: { url } });
      const analysis = analyzeXml(response.text);
      const path =
        itemsPath && analysis.nodes.some((node) => node.path === itemsPath)
          ? itemsPath
          : analysis.defaultPath;
      const grid = xmlGrid(analysis.doc, path);
      setFeed({ doc: analysis.doc, grid, nodes: analysis.nodes, path });
      setItemsPath(path);
      setMapping((current) => ({
        ...suggestSupplierMapping(grid[0] ?? [], supplierColumnSamples(grid)),
        ...current,
      }));
      toast.success(`${Math.max(0, grid.length - 1)} ürün satırı bulundu`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "XML getirilemedi");
    } finally {
      setLoadingFeed(false);
    }
  }

  function changeNode(path: string) {
    if (!feed) return;
    setItemsPath(path);
    setFeed({ ...feed, path, grid: xmlGrid(feed.doc, path) });
  }

  function setField(key: SupplierFieldKey, value: string | undefined) {
    setMapping((current) => {
      const next = { ...current };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  }

  function toggleGallery(header: string, checked: boolean) {
    setMapping((current) => {
      const values = new Set(current.gallery ?? []);
      if (checked) values.add(header);
      else values.delete(header);
      const next = { ...current };
      if (values.size) next.gallery = [...values];
      else delete next.gallery;
      return next;
    });
  }

  function updateSpec(index: number, side: "key" | "value", value: string) {
    setMapping((current) => {
      const specs = [...(current.specs ?? [])];
      const pair = { ...(specs[index] ?? { key: "", value: "" }) };
      pair[side] = value === "none" ? "" : value;
      specs[index] = pair;
      return { ...current, specs };
    });
  }

  function removeSpec(index: number) {
    setMapping((current) => {
      const specs = (current.specs ?? []).filter((_, i) => i !== index);
      const next = { ...current };
      if (specs.length) next.specs = specs;
      else delete next.specs;
      return next;
    });
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Tedarikçi adı zorunlu");
      try {
        const url = new URL(feedUrl.trim());
        if (!/^https?:$/.test(url.protocol)) throw new Error();
      } catch {
        throw new Error("Geçerli bir XML adresi girin");
      }
      if (!mapping.sku || !mapping.title || !mapping.price) {
        throw new Error("SKU, ürün adı ve alış fiyatı eşleştirmesi zorunlu");
      }
      const payload: Database["public"]["Tables"]["suppliers"]["Insert"] = {
        name: name.trim(),
        feed_url: feedUrl.trim(),
        items_path: itemsPath.trim(),
        default_markup_percent: Math.max(0, Number(markup) || 0),
        default_markup_fixed: Math.max(0, Number(fixed) || 0),
        vat_percent: Math.min(100, Math.max(0, Number(vat) || 0)),
        is_active: active,
        mapping,
      };
      if (draft.id) {
        const { error } = await supabase.from("suppliers").update(payload).eq("id", draft.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("suppliers").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Tedarikçi kaydedildi");
      qc.invalidateQueries({ queryKey: ["admin-suppliers"] });
      onSaved();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const hasMapping = !!mapping.sku || !!mapping.title || !!mapping.price;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="text-base">
            {draft.id ? "Tedarikçiyi Düzenle" : "Yeni Tedarikçi"}
          </CardTitle>
          <CardDescription>
            XML adresini getirip alanları eşleştirin; fiyatlar senkronizasyonda bu kurallarla
            hesaplanır.
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Kapat">
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="supplier-name">Tedarikçi Adı *</Label>
            <Input
              id="supplier-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Örn. ABC Toptan"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supplier-feed">XML Feed Adresi *</Label>
            <div className="flex gap-2">
              <Input
                id="supplier-feed"
                value={feedUrl}
                onChange={(event) => setFeedUrl(event.target.value)}
                placeholder="https://…/feed.xml"
              />
              <Button variant="outline" onClick={loadFeed} disabled={loadingFeed}>
                {loadingFeed ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}{" "}
                Getir
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Varsayılan Kâr Marjı (%)</Label>
            <Input
              type="number"
              min={0}
              step="0.1"
              value={markup}
              onChange={(event) => setMarkup(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Sabit Kâr Eklemesi (₺)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={fixed}
              onChange={(event) => setFixed(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>KDV (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={vat}
              onChange={(event) => setVat(event.target.value)}
            />
          </div>
          <div className="flex items-end gap-2 pb-2">
            <Switch checked={active} onCheckedChange={setActive} />
            <span className="text-sm">Aktif (otomatik senkronizasyona dahil)</span>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          Satış fiyatı = (alış fiyatı + alış × marj% + sabit ekleme) × (1 + KDV%). Maliyet
          aralığına/kategoriye özel kurallar varsa varsayılan yerine onlar uygulanır.
        </div>

        {feed && (
          <div className="space-y-1.5">
            <Label>XML Ürün Düğümü</Label>
            <Select value={feed.path} onValueChange={changeNode}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {feed.nodes.map((node) => (
                  <SelectItem key={node.path} value={node.path}>
                    {node.path} ({node.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Alan Eşleştirmesi</p>
            {!feed && (
              <p className="text-xs text-muted-foreground">
                Önerileri görmek için XML'i getirin; kayıtlı eşleştirmeler korunur.
              </p>
            )}
          </div>
          {!headers.length && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              Henüz sütun yok. XML adresini getirdikten sonra sütunları eşleştirebilirsiniz.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {headers.length > 0 &&
              SUPPLIER_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <Label>
                    {field.label}
                    {field.required ? " *" : ""}
                  </Label>
                  <Select
                    value={mapping[field.key] ?? "none"}
                    onValueChange={(value) =>
                      setField(field.key, value === "none" ? undefined : value)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Eşleştirilmedi</SelectItem>
                      {headers.map((header) => (
                        <SelectItem key={header} value={header}>
                          {header}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {mapping[field.key] && samples.get(mapping[field.key]!) && (
                    <p
                      className="truncate text-xs text-muted-foreground"
                      title={samples.get(mapping[field.key]!)}
                    >
                      Örnek: {samples.get(mapping[field.key]!)}
                    </p>
                  )}
                </div>
              ))}
          </div>
        </div>

        {headers.length > 0 && (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="mb-2 font-medium">Galeri Görselleri</p>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
                {headers.map((header) => (
                  <label
                    key={header}
                    className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted"
                  >
                    <Checkbox
                      checked={mapping.gallery?.includes(header) ?? false}
                      onCheckedChange={(checked) => toggleGallery(header, checked === true)}
                    />
                    <span className="truncate" title={header}>
                      {header}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 font-medium">Özellik Çiftleri (ad / değer)</p>
              <div className="space-y-2">
                {(mapping.specs ?? []).map((pair, index) => (
                  <div key={index} className="flex gap-2">
                    <Select
                      value={pair.key || "none"}
                      onValueChange={(value) => updateSpec(index, "key", value)}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Ad sütunu" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Seçin</SelectItem>
                        {headers.map((header) => (
                          <SelectItem key={header} value={header}>
                            {header}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={pair.value || "none"}
                      onValueChange={(value) => updateSpec(index, "value", value)}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Değer sütunu" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Seçin</SelectItem>
                        {headers.map((header) => (
                          <SelectItem key={header} value={header}>
                            {header}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeSpec(index)}
                      aria-label="Kaldır"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setMapping((current) => ({
                      ...current,
                      specs: [...(current.specs ?? []), { key: "", value: "" }],
                    }))
                  }
                >
                  <Plus className="h-4 w-4" /> Özellik çifti ekle
                </Button>
              </div>
            </div>
          </div>
        )}

        {preview.length > 0 && (
          <div>
            <p className="mb-2 font-medium">Önizleme</p>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Ürün</TableHead>
                    <TableHead>Alış</TableHead>
                    <TableHead>Stok</TableHead>
                    <TableHead>Kategori</TableHead>
                    <TableHead>Durum</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.map((row) => (
                    <TableRow key={row.record}>
                      <TableCell className="font-mono text-xs">{row.sku || "—"}</TableCell>
                      <TableCell className="max-w-[220px] truncate" title={row.title}>
                        {row.title || "—"}
                      </TableCell>
                      <TableCell>{formatTRY(row.cost)}</TableCell>
                      <TableCell>{row.stock}</TableCell>
                      <TableCell className="max-w-[160px] truncate">
                        {row.categoryPath.join(" > ") || "—"}
                      </TableCell>
                      <TableCell
                        className={row.errors.length ? "text-destructive" : "text-muted-foreground"}
                      >
                        {row.errors.join(", ") || "Hazır"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || (!feed && !hasMapping)}>
            <Save className="h-4 w-4" /> Kaydet
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type PricingRuleRow = Tables<"pricing_rules">;

type RuleDraft = {
  id?: string;
  name: string;
  supplier_id: string;
  category_id: string;
  cost_min: string;
  cost_max: string;
  markup_percent: string;
  fixed_markup: string;
  priority: string;
  is_active: boolean;
};

const EMPTY_RULE: RuleDraft = {
  name: "",
  supplier_id: "all",
  category_id: "all",
  cost_min: "",
  cost_max: "",
  markup_percent: "20",
  fixed_markup: "0",
  priority: "100",
  is_active: true,
};

const draftFromRule = (rule: PricingRuleRow): RuleDraft => ({
  id: rule.id,
  name: rule.name,
  supplier_id: rule.supplier_id ?? "all",
  category_id: rule.category_id ?? "all",
  cost_min: rule.cost_min == null ? "" : String(rule.cost_min),
  cost_max: rule.cost_max == null ? "" : String(rule.cost_max),
  markup_percent: String(rule.markup_percent),
  fixed_markup: String(rule.fixed_markup),
  priority: String(rule.priority),
  is_active: rule.is_active,
});

function PricingTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<RuleDraft | null>(null);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["admin-suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("id,name").order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["admin-category-options"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id,name").order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ["admin-pricing-rules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pricing_rules")
        .select("*")
        .order("priority")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const toggleRule = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("pricing_rules").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-pricing-rules"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const removeRule = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("pricing_rules").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Kural silindi");
      qc.invalidateQueries({ queryKey: ["admin-pricing-rules"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const scopeLabel = (rule: PricingRuleRow) => {
    const supplier = suppliers.find((item) => item.id === rule.supplier_id)?.name;
    const category = categories.find((item) => item.id === rule.category_id)?.name;
    if (supplier && category) return `${supplier} · ${category}`;
    if (supplier) return supplier;
    if (category) return category;
    return "Tüm ürünler";
  };

  const costRange = (rule: PricingRuleRow) => {
    if (rule.cost_min == null && rule.cost_max == null) return "Tüm maliyetler";
    const min = rule.cost_min == null ? "0" : formatTRY(Number(rule.cost_min));
    const max = rule.cost_max == null ? "∞" : formatTRY(Number(rule.cost_max));
    return `${min} – ${max}`;
  };

  return (
    <div className="space-y-6">
      <Card className="p-4 text-sm text-muted-foreground">
        Kurallar senkronizasyonda alış fiyatına uygulanır. Küçük{" "}
        <code className="rounded bg-muted px-1">öncelik</code> değeri önce gelir; eşitlikte daha
        özel kural (kategori &gt; tedarikçi &gt; genel) kazanır. Eşleşen kural yoksa tedarikçinin
        varsayılan marjı kullanılır.
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => setEditing({ ...EMPTY_RULE })}>
          <Plus className="h-4 w-4" /> Yeni Kural
        </Button>
      </div>

      {editing && (
        <RuleEditor
          key={editing.id ?? "new"}
          draft={editing}
          suppliers={suppliers}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            qc.invalidateQueries({ queryKey: ["admin-pricing-rules"] });
          }}
        />
      )}

      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kural</TableHead>
              <TableHead>Kapsam</TableHead>
              <TableHead>Maliyet Aralığı</TableHead>
              <TableHead>Marj</TableHead>
              <TableHead>Öncelik</TableHead>
              <TableHead>Aktif</TableHead>
              <TableHead className="text-right">İşlem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && !rules.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Henüz kural yok; varsayılan marjlar kullanılır.
                </TableCell>
              </TableRow>
            )}
            {rules.map((rule) => (
              <TableRow key={rule.id}>
                <TableCell className="font-medium">{rule.name}</TableCell>
                <TableCell className="text-sm">{scopeLabel(rule)}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{costRange(rule)}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  %{Number(rule.markup_percent)}
                  {Number(rule.fixed_markup) ? ` + ${formatTRY(Number(rule.fixed_markup))}` : ""}
                </TableCell>
                <TableCell>{rule.priority}</TableCell>
                <TableCell>
                  <Switch
                    checked={rule.is_active}
                    onCheckedChange={(checked) =>
                      toggleRule.mutate({ id: rule.id, is_active: checked })
                    }
                  />
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(draftFromRule(rule))}
                      aria-label="Düzenle"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Sil"
                      onClick={() => {
                        if (confirm(`"${rule.name}" kuralı silinsin mi?`))
                          removeRule.mutate(rule.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function RuleEditor({
  draft,
  suppliers,
  categories,
  onClose,
  onSaved,
}: {
  draft: RuleDraft;
  suppliers: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<RuleDraft>(draft);
  const set = <K extends keyof RuleDraft>(key: K, value: RuleDraft[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Kural adı zorunlu");
      const costMin = form.cost_min.trim() === "" ? null : Math.max(0, Number(form.cost_min));
      const costMax = form.cost_max.trim() === "" ? null : Math.max(0, Number(form.cost_max));
      if (costMin != null && !Number.isFinite(costMin)) throw new Error("Alt maliyet geçersiz");
      if (costMax != null && !Number.isFinite(costMax)) throw new Error("Üst maliyet geçersiz");
      if (costMin != null && costMax != null && costMax < costMin)
        throw new Error("Üst maliyet, alt maliyetten küçük olamaz");
      const payload: Database["public"]["Tables"]["pricing_rules"]["Insert"] = {
        name: form.name.trim(),
        supplier_id: form.supplier_id === "all" ? null : form.supplier_id,
        category_id: form.category_id === "all" ? null : form.category_id,
        cost_min: costMin,
        cost_max: costMax,
        markup_percent: Math.max(0, Number(form.markup_percent) || 0),
        fixed_markup: Math.max(0, Number(form.fixed_markup) || 0),
        priority: Math.trunc(Number(form.priority) || 0),
        is_active: form.is_active,
      };
      if (draft.id) {
        const { error } = await supabase.from("pricing_rules").update(payload).eq("id", draft.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("pricing_rules").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Kural kaydedildi");
      onSaved();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="text-base">
            {draft.id ? "Kuralı Düzenle" : "Yeni Kâr Marjı Kuralı"}
          </CardTitle>
          <CardDescription>
            Kapsam ve maliyet aralığı boş bırakılırsa kural tüm ürünlere uygulanır.
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Kapat">
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Kural Adı *</Label>
            <Input
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Örn. 500₺ üzeri %15"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Tedarikçi</Label>
            <Select value={form.supplier_id} onValueChange={(value) => set("supplier_id", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tümü</SelectItem>
                {suppliers.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Kategori</Label>
            <Select value={form.category_id} onValueChange={(value) => set("category_id", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tümü</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Alt Maliyet (₺)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.cost_min}
              onChange={(event) => set("cost_min", event.target.value)}
              placeholder="Boş = sınır yok"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Üst Maliyet (₺)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.cost_max}
              onChange={(event) => set("cost_max", event.target.value)}
              placeholder="Boş = sınır yok"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Kâr Marjı (%)</Label>
            <Input
              type="number"
              min={0}
              step="0.1"
              value={form.markup_percent}
              onChange={(event) => set("markup_percent", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Sabit Ekleme (₺)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.fixed_markup}
              onChange={(event) => set("fixed_markup", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Öncelik (küçük önce)</Label>
            <Input
              type="number"
              step={1}
              value={form.priority}
              onChange={(event) => set("priority", event.target.value)}
            />
          </div>
          <div className="flex items-end gap-2 pb-2">
            <Switch
              checked={form.is_active}
              onCheckedChange={(checked) => set("is_active", checked)}
            />
            <span className="text-sm">Aktif</span>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="h-4 w-4" /> Kaydet
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function XmlFeedTab() {
  const feedUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/api/public/feeds/google-merchant.xml`;
  }, []);

  async function copyToClipboard() {
    if (!feedUrl) return;
    try {
      await navigator.clipboard.writeText(feedUrl);
      toast.success("Feed adresi kopyalandı");
    } catch {
      toast.error("Kopyalanamadı");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Rss className="h-5 w-5" /> Google Merchant / Meta Katalog Feed
          </CardTitle>
          <CardDescription>
            Aktif ve stokta olan ürünlerinizi Google Merchant Center, Meta Commerce ve benzeri
            platformlara göndermek için kullanabileceğiniz XML beslemesi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={feedUrl} className="font-mono text-sm" />
            <div className="flex gap-2">
              <Button variant="outline" onClick={copyToClipboard} disabled={!feedUrl}>
                <Copy className="mr-2 h-4 w-4" /> Kopyala
              </Button>
              <Button variant="outline" asChild disabled={!feedUrl}>
                <a href={feedUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Önizle
                </a>
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Google Merchant Center'da bir feed kaynağı eklerken bu adresi yapıştırın. Feed RSS 2.0
            formatında ve <code>g:</code> ad alanı ile oluşturulur; fiyatlar TRY cinsindendir.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
