import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { adminSettingsQuery } from "@/lib/store-data";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import {
  calculateBundlePrice,
  normalizeBundles,
  type BundleItem,
  type ProductBundle,
} from "@/lib/bundles";

export const Route = createFileRoute("/admin/bundle-kampanyalar")({
  component: BundleCampaignsPage,
});

function makeBundleId() {
  return `bnd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function BundleCampaignsPage() {
  const qc = useQueryClient();
  const { data: settings, isLoading: settingsLoading } = useQuery(adminSettingsQuery);
  const { data: products = [] } = useQuery({
    queryKey: ["admin-bundle-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,sku,base_price")
        .order("title");
      if (error) throw error;
      return data;
    },
  });

  const productsMap = useMemo(() => {
    const map = new Map<string, { id: string; title: string; sku: string | null; base_price: number }>();
    products.forEach((p) => map.set(p.id, { ...p, base_price: Number(p.base_price) }));
    return map;
  }, [products]);

  const [bundles, setBundles] = useState<ProductBundle[]>([]);

  useEffect(() => {
    if (settings) {
      const raw = (settings.homepage_config as Record<string, unknown> | null | undefined)?.[
        "product_bundles"
      ];
      setBundles(normalizeBundles(raw));
    }
  }, [settings]);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [badgeText, setBadgeText] = useState("Paket Avantajı");
  const [active, setActive] = useState(true);
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [discountValue, setDiscountValue] = useState("10");
  const [items, setItems] = useState<BundleItem[]>([
    { productId: "", quantity: 1 },
    { productId: "", quantity: 1 },
  ]);

  const previewSummary = useMemo(
    () =>
      calculateBundlePrice(
        {
          items: items.filter((it) => it.productId),
          discountType,
          discountValue: Number(discountValue) || 0,
        },
        productsMap,
      ),
    [items, discountType, discountValue, productsMap],
  );

  const saveMutation = useMutation({
    mutationFn: async (nextBundles: ProductBundle[]) => {
      if (!settings) throw new Error("Mağaza ayarları bulunamadı");
      const currentHomepage =
        settings.homepage_config &&
        typeof settings.homepage_config === "object" &&
        !Array.isArray(settings.homepage_config)
          ? (settings.homepage_config as Record<string, unknown>)
          : {};
      const nextHomepage = {
        ...currentHomepage,
        product_bundles: nextBundles,
      };
      const { error } = await supabase
        .from("store_settings")
        .update({ homepage_config: nextHomepage as unknown as NonNullable<Json> })
        .eq("id", settings.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Paket kampanyalar kaydedildi");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setBadgeText("Paket Avantajı");
    setActive(true);
    setDiscountType("percent");
    setDiscountValue("10");
    setItems([
      { productId: "", quantity: 1 },
      { productId: "", quantity: 1 },
    ]);
  }

  function handleAddOrUpdateBundle() {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error("Paket başlığı gerekli");
      return;
    }

    const mergedByProduct = new Map<string, number>();
    for (const it of items) {
      if (!it.productId) continue;
      mergedByProduct.set(
        it.productId,
        (mergedByProduct.get(it.productId) ?? 0) + Math.max(1, Math.floor(it.quantity || 1)),
      );
    }
    const cleanItems: BundleItem[] = [...mergedByProduct.entries()].map(
      ([productId, quantity]) => ({ productId, quantity }),
    );
    if (cleanItems.length < 2) {
      toast.error("Bir paket en az 2 farklı ürün içermelidir");
      return;
    }

    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      toast.error("Geçerli bir indirim değeri girin");
      return;
    }

    const nextBundle: ProductBundle = {
      id: editingId ?? makeBundleId(),
      title: cleanTitle,
      description: description.trim(),
      active,
      items: cleanItems,
      discountType,
      discountValue: discountType === "percent" ? Math.min(100, val) : val,
      badgeText: badgeText.trim() || "Paket Avantajı",
    };

    setBundles((prev) =>
      editingId ? prev.map((b) => (b.id === editingId ? nextBundle : b)) : [...prev, nextBundle],
    );
    resetForm();
  }

  function editBundle(b: ProductBundle) {
    setEditingId(b.id);
    setTitle(b.title);
    setDescription(b.description);
    setBadgeText(b.badgeText);
    setActive(b.active);
    setDiscountType(b.discountType);
    setDiscountValue(String(b.discountValue));
    setItems(b.items.length >= 2 ? b.items : [...b.items, { productId: "", quantity: 1 }]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Paket Kampanyalar (Bundle)"
          description="Birlikte alındığında avantajlı fiyat sunan ürün paketleri oluşturun."
        />
        <Button
          onClick={() => saveMutation.mutate(bundles)}
          disabled={saveMutation.isPending || settingsLoading}
        >
          {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          Değişiklikleri Kaydet
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Boxes className="h-5 w-5" /> {editingId ? "Paketi Düzenle" : "Yeni Paket Oluştur"}
          </CardTitle>
          <CardDescription>
            En az 2 ürün seçerek paket indirimi (% veya sabit TL) tanımlayın.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="bnd-title">Paket Başlığı</Label>
              <Input
                id="bnd-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örn. Ofis Başlangıç Paketi"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bnd-badge">Rozet Metni</Label>
              <Input
                id="bnd-badge"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="Paket Avantajı"
              />
            </div>
            <label className="flex items-center justify-between gap-3 self-end rounded-lg border px-3 py-2 text-sm font-medium">
              Aktif
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bnd-desc">Açıklama (Opsiyonel)</Label>
            <Textarea
              id="bnd-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Paketin içeriği ve avantajı hakkında kısa bilgi…"
            />
          </div>

          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Pakete Dahil Ürünler</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItems((prev) => [...prev, { productId: "", quantity: 1 }])}
              >
                <Plus className="h-4 w-4" /> Ürün Satırı Ekle
              </Button>
            </div>
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 sm:grid-cols-[1fr_110px_auto] sm:items-center"
                >
                  <Select
                    value={item.productId}
                    onValueChange={(val) =>
                      setItems((prev) =>
                        prev.map((row, k) => (k === idx ? { ...row, productId: val } : row)),
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Ürün seçin…" />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.title} ({formatTRY(Number(p.base_price))})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, k) =>
                          k === idx
                            ? { ...row, quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) }
                            : row,
                        ),
                      )
                    }
                    aria-label="Adet"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={items.length <= 2}
                    aria-label="Satırı sil"
                    onClick={() => setItems((prev) => prev.filter((_, k) => k !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[200px_180px_1fr]">
            <div className="space-y-1.5">
              <Label>İndirim Türü</Label>
              <Select
                value={discountType}
                onValueChange={(v) => setDiscountType(v as "percent" | "fixed")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">Yüzde İndirim (%)</SelectItem>
                  <SelectItem value="fixed">Sabit TL İndirim (₺)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bnd-val">
                {discountType === "percent" ? "İndirim Oranı (%)" : "İndirim Tutarı (₺)"}
              </Label>
              <Input
                id="bnd-val"
                type="number"
                min={0.01}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-stone px-4 py-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Canlı Paket Fiyat Önizlemesi</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  {previewSummary.listTotal > 0 && (
                    <span className="text-muted-foreground line-through">
                      {formatTRY(previewSummary.listTotal)}
                    </span>
                  )}
                  <span className="text-lg font-bold text-primary">
                    {formatTRY(previewSummary.bundlePrice)}
                  </span>
                </div>
              </div>
              {previewSummary.savings > 0 && (
                <Badge className="bg-sale text-sale-foreground">
                  {formatTRY(previewSummary.savings)} Tasarruf
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleAddOrUpdateBundle}>
              <Plus className="h-4 w-4" /> {editingId ? "Paketi Güncelle" : "Paketi Listeye Ekle"}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Vazgeç
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display">Tanımlı Paketler ({bundles.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Paket</TableHead>
                <TableHead>Ürün Sayısı</TableHead>
                <TableHead>İndirim</TableHead>
                <TableHead className="text-right">Paket Fiyatı</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bundles.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Henüz paket kampanya oluşturulmadı.
                  </TableCell>
                </TableRow>
              ) : (
                bundles.map((b) => {
                  const summary = calculateBundlePrice(b, productsMap);
                  return (
                    <TableRow key={b.id}>
                      <TableCell>
                        <p className="font-medium">{b.title}</p>
                        <p className="text-xs text-muted-foreground">{b.badgeText}</p>
                      </TableCell>
                      <TableCell>{b.items.length} ürün</TableCell>
                      <TableCell>
                        {b.discountType === "percent"
                          ? `%${b.discountValue}`
                          : formatTRY(b.discountValue)}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="mr-2 text-xs text-muted-foreground line-through">
                          {formatTRY(summary.listTotal)}
                        </span>
                        <span className="font-semibold">{formatTRY(summary.bundlePrice)}</span>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={b.active}
                          onCheckedChange={(v) =>
                            setBundles((prev) =>
                              prev.map((row) => (row.id === b.id ? { ...row, active: v } : row)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button type="button" size="sm" variant="ghost" onClick={() => editBundle(b)}>
                            Düzenle
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Paketi sil"
                            onClick={() =>
                              setBundles((prev) => prev.filter((row) => row.id !== b.id))
                            }
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
