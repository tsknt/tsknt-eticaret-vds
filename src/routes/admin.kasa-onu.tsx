import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Loader2, Plus, Save, Sparkles, Trash2 } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import {
  calculateCheckoutUpsellPrice,
  DEFAULT_CHECKOUT_UPSELL_TITLE,
  normalizeCheckoutUpsells,
  type CheckoutUpsellDiscountType,
  type CheckoutUpsellOffer,
} from "@/lib/checkout-upsell";

export const Route = createFileRoute("/admin/kasa-onu")({
  component: CheckoutUpsellPage,
});

function makeOfferId() {
  return `ups-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

type AdminUpsellProduct = {
  id: string;
  title: string;
  sku: string | null;
  base_price: number;
  stock_quantity: number;
};

function CheckoutUpsellPage() {
  const qc = useQueryClient();
  const { data: settings, isLoading: settingsLoading } = useQuery(adminSettingsQuery);
  const { data: products = [] } = useQuery({
    queryKey: ["admin-checkout-upsell-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,sku,base_price,stock_quantity")
        .order("title");
      if (error) throw error;
      return data;
    },
  });

  const productsMap = useMemo(() => {
    const map = new Map<string, AdminUpsellProduct>();
    products.forEach((p) =>
      map.set(p.id, {
        ...p,
        base_price: Number(p.base_price),
        stock_quantity: Number(p.stock_quantity),
      }),
    );
    return map;
  }, [products]);

  const [offers, setOffers] = useState<CheckoutUpsellOffer[]>([]);

  useEffect(() => {
    if (settings) {
      const raw = (settings.homepage_config as Record<string, unknown> | null | undefined)?.[
        "checkout_upsells"
      ];
      setOffers(normalizeCheckoutUpsells(raw));
    }
  }, [settings]);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [title, setTitle] = useState(DEFAULT_CHECKOUT_UPSELL_TITLE);
  const [subtitle, setSubtitle] = useState("Sepetinize özel indirimli fiyat");
  const [productId, setProductId] = useState("");
  const [minCartTotal, setMinCartTotal] = useState("2500");
  const [discountType, setDiscountType] = useState<CheckoutUpsellDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState("20");
  const [maxQty, setMaxQty] = useState("1");

  const selectedProduct = productId ? productsMap.get(productId) : undefined;

  const preview = useMemo(
    () =>
      calculateCheckoutUpsellPrice({
        basePrice: selectedProduct?.base_price ?? 0,
        discountType,
        discountValue: Number(discountValue) || 0,
      }),
    [selectedProduct, discountType, discountValue],
  );

  const saveMutation = useMutation({
    mutationFn: async (nextOffers: CheckoutUpsellOffer[]) => {
      if (!settings) throw new Error("Mağaza ayarları bulunamadı");
      const currentHomepage =
        settings.homepage_config &&
        typeof settings.homepage_config === "object" &&
        !Array.isArray(settings.homepage_config)
          ? (settings.homepage_config as Record<string, unknown>)
          : {};
      const nextHomepage = {
        ...currentHomepage,
        checkout_upsells: nextOffers,
      };
      const { error } = await supabase
        .from("store_settings")
        .update({ homepage_config: nextHomepage as unknown as NonNullable<Json> })
        .eq("id", settings.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Kasa önü fırsatları kaydedildi");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function resetForm() {
    setEditingId(null);
    setActive(true);
    setTitle(DEFAULT_CHECKOUT_UPSELL_TITLE);
    setSubtitle("Sepetinize özel indirimli fiyat");
    setProductId("");
    setMinCartTotal("2500");
    setDiscountType("percent");
    setDiscountValue("20");
    setMaxQty("1");
  }

  function handleAddOrUpdateOffer() {
    if (!productId) {
      toast.error("Bir fırsat ürünü seçin");
      return;
    }
    const cleanTitle = title.trim() || DEFAULT_CHECKOUT_UPSELL_TITLE;
    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      toast.error("Geçerli bir indirim değeri girin");
      return;
    }
    const threshold = Number(minCartTotal);
    if (!Number.isFinite(threshold) || threshold < 0) {
      toast.error("Minimum sepet tutarı 0 veya daha büyük olmalıdır");
      return;
    }

    const nextOffer: CheckoutUpsellOffer = {
      id: editingId ?? makeOfferId(),
      active,
      title: cleanTitle,
      subtitle: subtitle.trim(),
      productId,
      minCartTotal: Math.max(0, Math.round(threshold * 100) / 100),
      discountType,
      discountValue: discountType === "percent" ? Math.min(100, val) : val,
      maxQty: Math.max(1, Math.floor(Number(maxQty) || 1)),
    };

    setOffers((prev) =>
      editingId
        ? prev.map((offer) => (offer.id === editingId ? nextOffer : offer))
        : [...prev, nextOffer],
    );
    resetForm();
  }

  function editOffer(offer: CheckoutUpsellOffer) {
    setEditingId(offer.id);
    setActive(offer.active);
    setTitle(offer.title);
    setSubtitle(offer.subtitle);
    setProductId(offer.productId);
    setMinCartTotal(String(offer.minCartTotal));
    setDiscountType(offer.discountType);
    setDiscountValue(String(offer.discountValue));
    setMaxQty(String(offer.maxQty));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Kasa Önü Fırsatları"
          description="Sepet çekmecesinde ve ödeme sayfasında sipariş özetinin hemen üstünde gösterilen indirimli ürün fırsatları."
        />
        <Button
          onClick={() => saveMutation.mutate(offers)}
          disabled={saveMutation.isPending || settingsLoading}
        >
          {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          Değişiklikleri Kaydet
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Gift className="h-5 w-5" /> {editingId ? "Fırsatı Düzenle" : "Yeni Kasa Önü Fırsatı"}
          </CardTitle>
          <CardDescription>
            Sepet tutarı eşiği aşıldığında müşteriye tek tıkla indirimli fiyatla siparişe
            ekleyebileceği bir ürün önerin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="ups-title">Kampanya Başlığı</Label>
              <Input
                id="ups-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={DEFAULT_CHECKOUT_UPSELL_TITLE}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ups-subtitle">Alt Başlık</Label>
              <Input
                id="ups-subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Sepetinize özel indirimli fiyat"
              />
            </div>
            <label className="flex items-center justify-between gap-3 self-end rounded-lg border px-3 py-2 text-sm font-medium">
              Aktif
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5 lg:col-span-2">
              <Label>Fırsat Ürünü</Label>
              <Select value={productId} onValueChange={setProductId}>
                <SelectTrigger>
                  <SelectValue placeholder="Ürün seçin…" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title} ({formatTRY(Number(p.base_price))})
                      {Number(p.stock_quantity) <= 0 ? " — stokta yok" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ups-min">Minimum Sepet Tutarı (₺)</Label>
              <Input
                id="ups-min"
                type="number"
                min={0}
                step="0.01"
                value={minCartTotal}
                onChange={(e) => setMinCartTotal(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                0 girilirse fırsat her sepette görünür.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[200px_180px_130px_1fr]">
            <div className="space-y-1.5">
              <Label>İndirim Türü</Label>
              <Select
                value={discountType}
                onValueChange={(v) => setDiscountType(v as CheckoutUpsellDiscountType)}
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
              <Label htmlFor="ups-val">
                {discountType === "percent" ? "İndirim Oranı (%)" : "İndirim Tutarı (₺)"}
              </Label>
              <Input
                id="ups-val"
                type="number"
                min={0.01}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ups-qty">Maks. Adet</Label>
              <Input
                id="ups-qty"
                type="number"
                min={1}
                step={1}
                value={maxQty}
                onChange={(e) => setMaxQty(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-stone px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Sparkles className="h-3 w-3" /> Canlı Kasa Önü Fiyat Önizlemesi
                </p>
                <p className="mt-0.5 truncate text-xs font-medium">
                  {selectedProduct ? selectedProduct.title : "Önizleme için ürün seçin"}
                </p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  {preview.listPrice > 0 && (
                    <span className="text-muted-foreground line-through">
                      {formatTRY(preview.listPrice)}
                    </span>
                  )}
                  <span className="text-lg font-bold text-primary">
                    {formatTRY(preview.upsellPrice)}
                  </span>
                </div>
              </div>
              {preview.savings > 0 && (
                <Badge className="bg-sale text-sale-foreground">
                  {formatTRY(preview.savings)} Tasarruf
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleAddOrUpdateOffer}>
              <Plus className="h-4 w-4" /> {editingId ? "Fırsatı Güncelle" : "Fırsatı Listeye Ekle"}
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
          <CardTitle className="font-display">Tanımlı Fırsatlar ({offers.length})</CardTitle>
          <CardDescription>
            Fırsatlar yalnızca aktifse ve sepet tutarı eşiği aşıldığında gösterilir. Sepette zaten
            bulunan ürünler tekrar önerilmez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fırsat</TableHead>
                <TableHead>Ürün</TableHead>
                <TableHead>Min. Sepet</TableHead>
                <TableHead>İndirim</TableHead>
                <TableHead className="text-right">Kasa Önü Fiyatı</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                    Henüz kasa önü fırsatı oluşturulmadı.
                  </TableCell>
                </TableRow>
              ) : (
                offers.map((offer) => {
                  const product = productsMap.get(offer.productId);
                  const summary = calculateCheckoutUpsellPrice({
                    basePrice: product?.base_price ?? 0,
                    discountType: offer.discountType,
                    discountValue: offer.discountValue,
                  });
                  return (
                    <TableRow key={offer.id}>
                      <TableCell>
                        <p className="font-medium">{offer.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {offer.subtitle || `Maks. ${offer.maxQty} adet`}
                        </p>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate">
                        {product ? product.title : "Ürün bulunamadı"}
                      </TableCell>
                      <TableCell>
                        {offer.minCartTotal > 0 ? formatTRY(offer.minCartTotal) : "Her sepet"}
                      </TableCell>
                      <TableCell>
                        {offer.discountType === "percent"
                          ? `%${offer.discountValue}`
                          : formatTRY(offer.discountValue)}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="mr-2 text-xs text-muted-foreground line-through">
                          {formatTRY(summary.listPrice)}
                        </span>
                        <span className="font-semibold">{formatTRY(summary.upsellPrice)}</span>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={offer.active}
                          onCheckedChange={(v) =>
                            setOffers((prev) =>
                              prev.map((row) => (row.id === offer.id ? { ...row, active: v } : row)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => editOffer(offer)}
                          >
                            Düzenle
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Fırsatı sil"
                            onClick={() =>
                              setOffers((prev) => prev.filter((row) => row.id !== offer.id))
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
