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
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import {
  calculateCheckoutUpsellPrice,
  DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY,
  DEFAULT_CHECKOUT_UPSELL_TITLE,
  normalizeCheckoutUpsells,
  type CheckoutUpsellDiscountType,
  type CheckoutUpsellOffer,
  type CheckoutUpsellTargetType,
  type CheckoutUpsellTriggerType,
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
  category_id: string | null;
};

type AdminUpsellCategory = {
  id: string;
  name: string;
  slug: string;
};

type PricingMode = "regular" | "discount";

function toggleId(list: string[], id: string, checked: boolean) {
  if (checked) return list.includes(id) ? list : [...list, id];
  return list.filter((value) => value !== id);
}

function triggerSummary(offer: CheckoutUpsellOffer) {
  const triggerType = offer.triggerType ?? "cart_total";
  if (triggerType === "product") {
    const count = offer.triggerProductIds?.length ?? 0;
    return `Ürün tetikleyici (${count} ürün)`;
  }
  if (triggerType === "category") {
    const count = offer.triggerCategoryIds?.length ?? 0;
    return `Kategori tetikleyici (${count} kategori)`;
  }
  return offer.minCartTotal > 0 ? `${formatTRY(offer.minCartTotal)} üzeri sepet` : "Her sepet";
}

function discountSummary(offer: CheckoutUpsellOffer) {
  if (offer.discountValue <= 0) return "İndirimsiz";
  return offer.discountType === "percent"
    ? `%${offer.discountValue}`
    : formatTRY(offer.discountValue);
}

function CheckoutUpsellPage() {
  const qc = useQueryClient();
  const { data: settings, isLoading: settingsLoading } = useQuery(adminSettingsQuery);
  const { data: products = [] } = useQuery({
    queryKey: ["admin-checkout-upsell-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,sku,base_price,stock_quantity,category_id")
        .order("title");
      if (error) throw error;
      return data;
    },
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["admin-checkout-upsell-categories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("id,name,slug")
        .order("sort_order");
      if (error) throw error;
      return data as AdminUpsellCategory[];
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

  // Trigger
  const [triggerType, setTriggerType] = useState<CheckoutUpsellTriggerType>("cart_total");
  const [triggerProductIds, setTriggerProductIds] = useState<string[]>([]);
  const [triggerCategoryIds, setTriggerCategoryIds] = useState<string[]>([]);
  const [minCartTotal, setMinCartTotal] = useState("2500");

  // Target
  const [targetType, setTargetType] = useState<CheckoutUpsellTargetType>("product");
  const [productId, setProductId] = useState("");
  const [targetCategoryId, setTargetCategoryId] = useState("");
  const [maxDisplayCount, setMaxDisplayCount] = useState(
    String(DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY),
  );

  // Pricing
  const [pricingMode, setPricingMode] = useState<PricingMode>("discount");
  const [discountType, setDiscountType] = useState<CheckoutUpsellDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState("20");
  const [maxQty, setMaxQty] = useState("1");

  const previewProduct = useMemo(() => {
    if (targetType === "product") return productId ? productsMap.get(productId) : undefined;
    if (!targetCategoryId) return undefined;
    return products
      .filter((p) => p.category_id === targetCategoryId && Number(p.stock_quantity) > 0)
      .map((p) => productsMap.get(p.id))
      .filter((p): p is AdminUpsellProduct => Boolean(p))
      .sort((a, b) => a.base_price - b.base_price)[0];
  }, [targetType, productId, targetCategoryId, products, productsMap]);

  const preview = useMemo(
    () =>
      calculateCheckoutUpsellPrice({
        basePrice: previewProduct?.base_price ?? 0,
        discountType,
        discountValue: pricingMode === "regular" ? 0 : Number(discountValue) || 0,
      }),
    [previewProduct, discountType, discountValue, pricingMode],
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
    setTriggerType("cart_total");
    setTriggerProductIds([]);
    setTriggerCategoryIds([]);
    setMinCartTotal("2500");
    setTargetType("product");
    setProductId("");
    setTargetCategoryId("");
    setMaxDisplayCount(String(DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY));
    setPricingMode("discount");
    setDiscountType("percent");
    setDiscountValue("20");
    setMaxQty("1");
  }

  function handleAddOrUpdateOffer() {
    const cleanTitle = title.trim() || DEFAULT_CHECKOUT_UPSELL_TITLE;

    if (triggerType === "product" && triggerProductIds.length === 0) {
      toast.error("Tetikleyici olarak en az bir ürün seçin");
      return;
    }
    if (triggerType === "category" && triggerCategoryIds.length === 0) {
      toast.error("Tetikleyici olarak en az bir kategori seçin");
      return;
    }
    if (targetType === "product" && !productId) {
      toast.error("Önerilecek bir ürün seçin");
      return;
    }
    if (targetType === "category" && !targetCategoryId) {
      toast.error("Önerilecek bir kategori seçin");
      return;
    }

    const threshold = Number(minCartTotal);
    if (triggerType === "cart_total" && (!Number.isFinite(threshold) || threshold < 0)) {
      toast.error("Minimum sepet tutarı 0 veya daha büyük olmalıdır");
      return;
    }

    const val = Number(discountValue);
    if (pricingMode === "discount" && (!Number.isFinite(val) || val <= 0)) {
      toast.error("Geçerli bir indirim değeri girin");
      return;
    }

    const displayCount = Math.max(
      1,
      Math.floor(Number(maxDisplayCount) || DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY),
    );

    const nextOffer: CheckoutUpsellOffer = {
      id: editingId ?? makeOfferId(),
      active,
      title: cleanTitle,
      subtitle: subtitle.trim(),
      productId: targetType === "product" ? productId : "",
      minCartTotal:
        triggerType === "cart_total" ? Math.max(0, Math.round(threshold * 100) / 100) : 0,
      discountType,
      discountValue:
        pricingMode === "discount"
          ? discountType === "percent"
            ? Math.min(100, val)
            : val
          : 0,
      maxQty: Math.max(1, Math.floor(Number(maxQty) || 1)),
      triggerType,
      triggerProductIds: triggerType === "product" ? triggerProductIds : [],
      triggerCategoryIds: triggerType === "category" ? triggerCategoryIds : [],
      targetType,
      targetCategoryId: targetType === "category" ? targetCategoryId : "",
      maxDisplayCount:
        targetType === "category" ? displayCount : DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY,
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
    setTriggerType(offer.triggerType ?? "cart_total");
    setTriggerProductIds(offer.triggerProductIds ?? []);
    setTriggerCategoryIds(offer.triggerCategoryIds ?? []);
    setMinCartTotal(String(offer.minCartTotal));
    setTargetType(offer.targetType ?? "product");
    setProductId(offer.productId);
    setTargetCategoryId(offer.targetCategoryId ?? "");
    setMaxDisplayCount(String(offer.maxDisplayCount ?? DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY));
    setPricingMode(offer.discountValue > 0 ? "discount" : "regular");
    setDiscountType(offer.discountType);
    setDiscountValue(offer.discountValue > 0 ? String(offer.discountValue) : "20");
    setMaxQty(String(offer.maxQty));
  }

  function offerPreviewPrice(offer: CheckoutUpsellOffer) {
    const product =
      (offer.targetType ?? "product") === "product"
        ? productsMap.get(offer.productId)
        : products
            .filter(
              (p) =>
                p.category_id === offer.targetCategoryId && Number(p.stock_quantity) > 0,
            )
            .map((p) => productsMap.get(p.id))
            .filter((p): p is AdminUpsellProduct => Boolean(p))
            .sort((a, b) => a.base_price - b.base_price)[0];

    return {
      product,
      price: calculateCheckoutUpsellPrice({
        basePrice: product?.base_price ?? 0,
        discountType: offer.discountType,
        discountValue: offer.discountValue,
      }),
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Kasa Önü Fırsatları"
          description="Sepet çekmecesinde ve ödeme sayfasında sipariş özetinin hemen üstünde gösterilen ürün önerileri."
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
            Tetikleyici koşulu, önerilecek ürün/kategoriyi ve fiyatlandırma modunu seçin; müşteri
            tek tıkla siparişe ekleyebilsin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Temel bilgiler */}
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

          {/* Tetikleyici koşul */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <p className="text-sm font-semibold">Tetikleyici Koşul</p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Tetikleyici Türü</Label>
                <Select
                  value={triggerType}
                  onValueChange={(v) => setTriggerType(v as CheckoutUpsellTriggerType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cart_total">Genel Sepet Tutarı</SelectItem>
                    <SelectItem value="product">Sepette Belirli Ürün(ler) Varsa</SelectItem>
                    <SelectItem value="category">Sepette Belirli Kategoriden Ürün Varsa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {triggerType === "cart_total" && (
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
              )}
            </div>

            {triggerType === "product" && (
              <div className="space-y-1.5">
                <Label>Sepette Aranacak Ürünler ({triggerProductIds.length} seçili)</Label>
                <div className="max-h-56 overflow-y-auto rounded-lg border bg-background p-1.5">
                  {products.length === 0 ? (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">Ürün bulunamadı.</p>
                  ) : (
                    products.map((p) => (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"
                      >
                        <Checkbox
                          checked={triggerProductIds.includes(p.id)}
                          onCheckedChange={(v) =>
                            setTriggerProductIds((prev) => toggleId(prev, p.id, v === true))
                          }
                        />
                        <span className="truncate">{p.title}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                          {formatTRY(Number(p.base_price))}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}

            {triggerType === "category" && (
              <div className="space-y-1.5">
                <Label>Sepette Aranacak Kategoriler ({triggerCategoryIds.length} seçili)</Label>
                <div className="max-h-56 overflow-y-auto rounded-lg border bg-background p-1.5">
                  {categories.length === 0 ? (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">Kategori bulunamadı.</p>
                  ) : (
                    categories.map((category) => (
                      <label
                        key={category.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"
                      >
                        <Checkbox
                          checked={triggerCategoryIds.includes(category.id)}
                          onCheckedChange={(v) =>
                            setTriggerCategoryIds((prev) => toggleId(prev, category.id, v === true))
                          }
                        />
                        <span className="truncate">{category.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Önerilecek hedef */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <p className="text-sm font-semibold">Önerilecek Hedef</p>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[200px_1fr_130px]">
              <div className="space-y-1.5">
                <Label>Hedef Türü</Label>
                <Select
                  value={targetType}
                  onValueChange={(v) => setTargetType(v as CheckoutUpsellTargetType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product">Tek Ürün Öner</SelectItem>
                    <SelectItem value="category">Kategoriden Ürünler Öner</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {targetType === "product" ? (
                <div className="space-y-1.5">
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
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label>Önerilecek Kategori</Label>
                    <Select value={targetCategoryId} onValueChange={setTargetCategoryId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Kategori seçin…" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ups-display">Gösterim Adedi</Label>
                    <Input
                      id="ups-display"
                      type="number"
                      min={1}
                      max={12}
                      step={1}
                      value={maxDisplayCount}
                      onChange={(e) => setMaxDisplayCount(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Fiyatlandırma */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <p className="text-sm font-semibold">Fiyatlandırma Modu</p>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_200px_180px_130px]">
              <div className="space-y-1.5">
                <Label>Mod</Label>
                <Select
                  value={pricingMode}
                  onValueChange={(v) => setPricingMode(v as PricingMode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="regular">İndirimsiz (Normal Fiyatla Öner)</SelectItem>
                    <SelectItem value="discount">Özel İndirimli (% veya Sabit TL)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {pricingMode === "discount" && (
                <>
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
                </>
              )}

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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-stone px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Sparkles className="h-3 w-3" /> Canlı Kasa Önü Fiyat Önizlemesi
                </p>
                <p className="mt-0.5 truncate text-xs font-medium">
                  {previewProduct ? previewProduct.title : "Önizleme için hedef seçin"}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  {preview.hasDiscount && preview.listPrice > 0 && (
                    <span className="text-muted-foreground line-through">
                      {formatTRY(preview.listPrice)}
                    </span>
                  )}
                  <span className="text-lg font-bold text-primary">
                    {formatTRY(preview.hasDiscount ? preview.upsellPrice : preview.listPrice)}
                  </span>
                </div>
              </div>
              {preview.hasDiscount ? (
                <Badge className="bg-sale text-sale-foreground">
                  {formatTRY(preview.savings)} Tasarruf
                </Badge>
              ) : (
                <Badge variant="outline">İndirimsiz öneri</Badge>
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
            Fırsatlar yalnızca aktifse ve tetikleyici koşul sağlandığında gösterilir. Sepette zaten
            bulunan ürünler tekrar önerilmez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fırsat</TableHead>
                <TableHead>Koşul</TableHead>
                <TableHead>Hedef</TableHead>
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
                  const { product, price } = offerPreviewPrice(offer);
                  const targetLabel =
                    (offer.targetType ?? "product") === "category"
                      ? `${
                          categories.find((c) => c.id === offer.targetCategoryId)?.name ?? "Kategori"
                        } · ilk ${offer.maxDisplayCount ?? DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY} ürün`
                      : product?.title ?? "Ürün bulunamadı";

                  return (
                    <TableRow key={offer.id}>
                      <TableCell>
                        <p className="font-medium">{offer.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {offer.subtitle || `Maks. ${offer.maxQty} adet`}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">{triggerSummary(offer)}</TableCell>
                      <TableCell className="max-w-[240px] truncate text-xs">{targetLabel}</TableCell>
                      <TableCell>{discountSummary(offer)}</TableCell>
                      <TableCell className="text-right">
                        {price.listPrice > 0 ? (
                          <>
                            {price.hasDiscount && (
                              <span className="mr-2 text-xs text-muted-foreground line-through">
                                {formatTRY(price.listPrice)}
                              </span>
                            )}
                            <span className="font-semibold">{formatTRY(price.upsellPrice)}</span>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={offer.active}
                          onCheckedChange={(v) =>
                            setOffers((prev) =>
                              prev.map((row) =>
                                row.id === offer.id ? { ...row, active: v } : row,
                              ),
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
