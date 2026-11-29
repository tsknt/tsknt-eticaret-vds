import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { categoriesQuery } from "@/lib/store-data";
import { formatTRY } from "@/lib/format";

type Campaign = Tables<"campaigns">;
type CampaignTier = Tables<"campaign_tiers">;
type Combination = "best" | "stack";
type DiscountMode = "percent" | "amount";
type TierForm = { min_quantity: string; max_quantity: string; discount_percent: string };

const PAYMENT_LABELS: Record<string, string> = {
  transfer: "Havale/EFT",
  card: "Kredi Kartı",
  paytr_link: "PayTR Güvenli Link",
  cod: "Kapıda Ödeme",
};

const TYPE_LABELS: Record<string, string> = {
  buy_x_get_y: "X Al Y Öde",
  cart_threshold_discount: "Sepet Tutarına % İndirim",
  tiered_quantity: "Kademeli Adet İndirimi",
  payment_method: "Ödeme Yöntemi İndirimi",
  scheduled_percent: "Süreli İndirim",
  gift_product: "Hediye Ürün",
};

const defaultTiers = (): TierForm[] => [
  { min_quantity: "3", max_quantity: "9", discount_percent: "10" },
  { min_quantity: "10", max_quantity: "", discount_percent: "18" },
];

const empty = {
  name: "",
  campaign_type: "buy_x_get_y" as Campaign["campaign_type"],
  min_quantity: "3",
  pay_quantity: "2",
  min_cart_amount: "1500",
  discount_percent: "15",
  discount_amount: "",
  payment_method: "transfer",
  payment_discount_type: "percent" as DiscountMode,
  target_category_id: "all",
  target_brand: "",
  target_product_id: "all",
  gift_trigger: "cart_threshold",
  gift_product_id: "none",
  tiers: defaultTiers(),
  is_active: true,
  starts_at: "",
  ends_at: "",
  coupon_combination: "best" as Combination,
  campaign_combination: "best" as Combination,
};
type Form = typeof empty;

export const Route = createFileRoute("/admin/kampanyalar")({
  head: () => ({
    meta: [
      { title: "Sepet Kampanyaları | Yönetim" },
      {
        name: "description",
        content:
          "X al Y öde, kademeli adet, ödeme yöntemi, süreli ve hediye kampanyalarını yönetin.",
      },
      { property: "og:title", content: "Sepet Kampanyaları | Yönetim" },
      {
        property: "og:description",
        content:
          "X al Y öde, kademeli adet, ödeme yöntemi, süreli ve hediye kampanyalarını yönetin.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CampaignsPage,
});

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
function toForm(c: Campaign, tiers: CampaignTier[]): Form {
  return {
    name: c.name,
    campaign_type: c.campaign_type,
    min_quantity: c.min_quantity == null ? "" : String(c.min_quantity),
    pay_quantity: c.pay_quantity == null ? "" : String(c.pay_quantity),
    min_cart_amount: c.min_cart_amount == null ? "" : String(c.min_cart_amount),
    discount_percent: c.discount_percent == null ? "" : String(c.discount_percent),
    discount_amount: c.discount_amount == null ? "" : String(c.discount_amount),
    payment_method: c.payment_method ?? "transfer",
    payment_discount_type: c.discount_amount != null ? "amount" : "percent",
    target_category_id: c.target_category_id ?? "all",
    target_brand: c.target_brand ?? "",
    target_product_id: c.target_product_id ?? "all",
    gift_trigger: c.gift_trigger ?? "cart_threshold",
    gift_product_id: c.gift_product_id ?? "none",
    tiers: tiers.length
      ? tiers.map((tier) => ({
          min_quantity: String(tier.min_quantity),
          max_quantity: tier.max_quantity == null ? "" : String(tier.max_quantity),
          discount_percent: String(tier.discount_percent),
        }))
      : defaultTiers(),
    is_active: c.is_active,
    starts_at: localDateTime(c.starts_at),
    ends_at: localDateTime(c.ends_at),
    coupon_combination: c.coupon_combination as Combination,
    campaign_combination: c.campaign_combination as Combination,
  };
}

function CampaignsPage() {
  const qc = useQueryClient();
  const { data: categories = [] } = useQuery(categoriesQuery);
  const { data: products = [] } = useQuery({
    queryKey: ["admin-campaign-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,has_variants,is_active")
        .order("title");
      if (error) throw error;
      return data;
    },
  });
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-campaigns"],
    queryFn: async () => {
      const { data, error } = await supabase.from("campaigns").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const { data: tiers = [] } = useQuery({
    queryKey: ["admin-campaign-tiers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_tiers")
        .select("*")
        .order("min_quantity");
      if (error) throw error;
      return data;
    },
  });
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null);
  const set = (patch: Partial<Form>) =>
    setEditing((current) =>
      current ? { ...current, form: { ...current.form, ...patch } } : current,
    );
  const setTier = (index: number, patch: Partial<TierForm>) =>
    setEditing((current) =>
      current
        ? {
            ...current,
            form: {
              ...current.form,
              tiers: current.form.tiers.map((tier, i) =>
                i === index ? { ...tier, ...patch } : tier,
              ),
            },
          }
        : current,
    );
  const tiersFor = (id: string) => tiers.filter((tier) => tier.campaign_id === id);
  const productTitle = (id: string | null) =>
    products.find((product) => product.id === id)?.title ?? "Ürün";
  const giftProducts = products.filter((product) => !product.has_variants);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-campaigns"] });
    qc.invalidateQueries({ queryKey: ["admin-campaign-tiers"] });
    qc.invalidateQueries({ queryKey: ["store", "cart-discounts"] });
    qc.invalidateQueries({ queryKey: ["store", "cart-gifts"] });
  };

  function campaignSummary(c: Campaign, campaignTiers: CampaignTier[]) {
    if (c.campaign_type === "buy_x_get_y") return `${c.min_quantity} al ${c.pay_quantity} öde`;
    if (c.campaign_type === "cart_threshold_discount")
      return `${formatTRY(Number(c.min_cart_amount))} üzeri %${Number(c.discount_percent)} indirim`;
    if (c.campaign_type === "tiered_quantity") {
      return campaignTiers.length
        ? campaignTiers
            .map(
              (tier) =>
                `${tier.min_quantity}${tier.max_quantity == null ? "+" : `–${tier.max_quantity}`} adet %${tier.discount_percent}`,
            )
            .join(" · ")
        : "Basamak tanımlanmadı";
    }
    if (c.campaign_type === "payment_method") {
      return `${PAYMENT_LABELS[c.payment_method ?? ""] ?? c.payment_method} · ${c.discount_amount != null ? formatTRY(Number(c.discount_amount)) : `%${Number(c.discount_percent)}`} indirim`;
    }
    if (c.campaign_type === "scheduled_percent") {
      const target = c.target_brand
        ? `Marka: ${c.target_brand}`
        : (categories.find((category) => category.id === c.target_category_id)?.name ??
          "Tüm ürünler");
      return `%${Number(c.discount_percent)} · ${target}`;
    }
    return c.gift_trigger === "cart_threshold"
      ? `${formatTRY(Number(c.min_cart_amount))} üzeri hediye: ${productTitle(c.gift_product_id)}`
      : `${productTitle(c.target_product_id)} alana hediye: ${productTitle(c.gift_product_id)}`;
  }
  function targetSummary(c: Campaign) {
    const targets = [
      c.target_brand ? `Marka: ${c.target_brand}` : null,
      c.target_product_id ? productTitle(c.target_product_id) : null,
      c.target_category_id
        ? categories.find((category) => category.id === c.target_category_id)?.name
        : null,
    ].filter(Boolean);
    return targets.length ? targets.join(" + ") : "Tüm ürünler";
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const f = editing.form;
      if (!f.name.trim()) throw new Error("Kampanya adı zorunludur");
      if (f.starts_at && f.ends_at && new Date(f.ends_at) <= new Date(f.starts_at))
        throw new Error("Bitiş tarihi başlangıçtan sonra olmalı");
      const type = f.campaign_type;
      const buy = type === "buy_x_get_y";
      const threshold = type === "cart_threshold_discount";
      const tiered = type === "tiered_quantity";
      const payment = type === "payment_method";
      const scheduled = type === "scheduled_percent";
      const gift = type === "gift_product";
      const minQuantity = Number(f.min_quantity);
      const payQuantity = Number(f.pay_quantity);
      const minAmount = Number(f.min_cart_amount);
      const percent = Number(f.discount_percent);
      const amount = Number(f.discount_amount);
      if (buy && (!(minQuantity >= 2) || !(payQuantity >= 0) || payQuantity >= minQuantity))
        throw new Error("X al Y öde için X en az 2, Y ise 0 veya daha büyük ve X'ten küçük olmalı");
      if (threshold && (!(minAmount > 0) || !(percent > 0) || percent > 100))
        throw new Error("Sepet tutarı ve %1–100 arasında indirim oranı girin");
      if (scheduled && (!(percent > 0) || percent > 100))
        throw new Error("Süreli indirim için %1–100 arasında oran girin");
      if (scheduled && f.target_category_id === "all" && !f.target_brand.trim())
        throw new Error("Süreli indirim için kategori veya marka seçin");
      if (payment && f.payment_discount_type === "percent" && (!(percent > 0) || percent > 100))
        throw new Error("Ödeme indirimi için %1–100 arasında oran girin");
      if (payment && f.payment_discount_type === "amount" && !(amount > 0))
        throw new Error("Ödeme indirimi için 0'dan büyük tutar girin");
      if (gift && f.gift_product_id === "none") throw new Error("Hediye ürün seçin");
      if (gift && f.gift_trigger === "cart_threshold" && !(minAmount > 0))
        throw new Error("Hediye için minimum sepet tutarı girin");
      if (gift && f.gift_trigger === "target_product" && f.target_product_id === "all")
        throw new Error("Hediye için hedef ürün seçin");

      const tierRows = f.tiers
        .map((tier) => ({
          min_quantity: Number(tier.min_quantity),
          max_quantity: tier.max_quantity.trim() ? Number(tier.max_quantity) : null,
          discount_percent: Number(tier.discount_percent),
        }))
        .sort((a, b) => a.min_quantity - b.min_quantity);
      if (tiered) {
        if (!tierRows.length) throw new Error("En az bir adet basamağı ekleyin");
        for (const tier of tierRows) {
          if (!Number.isInteger(tier.min_quantity) || tier.min_quantity < 1)
            throw new Error("Basamak alt sınırı 1 veya daha büyük tam sayı olmalı");
          if (
            tier.max_quantity != null &&
            (!Number.isInteger(tier.max_quantity) || tier.max_quantity < tier.min_quantity)
          )
            throw new Error("Basamak üst sınırı alt sınırdan küçük olamaz");
          if (!(tier.discount_percent > 0) || tier.discount_percent > 100)
            throw new Error("Basamak indirimi %1–100 arasında olmalı");
        }
        for (let i = 1; i < tierRows.length; i += 1) {
          const previous = tierRows[i - 1];
          const current = tierRows[i];
          if (!previous || !current) continue;
          if (previous.max_quantity == null || current.min_quantity <= previous.max_quantity)
            throw new Error("Basamak aralıkları çakışmamalı");
        }
      }

      const usesCategory = buy || threshold || tiered || scheduled;
      const payload = {
        name: f.name.trim(),
        campaign_type: type,
        min_quantity: buy ? minQuantity : null,
        pay_quantity: buy ? payQuantity : null,
        min_cart_amount:
          threshold || (gift && f.gift_trigger === "cart_threshold") ? minAmount : null,
        discount_percent:
          threshold || scheduled || (payment && f.payment_discount_type === "percent")
            ? percent
            : null,
        discount_amount: payment && f.payment_discount_type === "amount" ? amount : null,
        payment_method: payment ? f.payment_method : null,
        target_category_id:
          usesCategory && f.target_category_id !== "all" ? f.target_category_id : null,
        target_brand: scheduled && f.target_brand.trim() ? f.target_brand.trim() : null,
        target_product_id:
          gift && f.gift_trigger === "target_product" && f.target_product_id !== "all"
            ? f.target_product_id
            : null,
        gift_product_id: gift && f.gift_product_id !== "none" ? f.gift_product_id : null,
        gift_trigger: gift ? f.gift_trigger : null,
        is_active: f.is_active,
        starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null,
        ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null,
        coupon_combination: f.coupon_combination,
        campaign_combination: f.campaign_combination,
      };
      let campaignId = editing.id;
      if (campaignId) {
        const { error } = await supabase.from("campaigns").update(payload).eq("id", campaignId);
        if (error) throw error;
      } else {
        const { data: inserted, error } = await supabase
          .from("campaigns")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        campaignId = inserted.id;
      }
      if (!campaignId) throw new Error("Kampanya kaydedilemedi");
      const { error: clearError } = await supabase
        .from("campaign_tiers")
        .delete()
        .eq("campaign_id", campaignId);
      if (clearError) throw clearError;
      if (tiered) {
        const { error: tierError } = await supabase
          .from("campaign_tiers")
          .insert(tierRows.map((tier) => ({ ...tier, campaign_id: campaignId })));
        if (tierError) throw tierError;
      }
    },
    onSuccess: () => {
      toast.success("Kampanya kaydedildi");
      setEditing(null);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("campaigns").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Kampanya silindi");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toggle = useMutation({
    mutationFn: async (campaign: Campaign) => {
      const { error } = await supabase
        .from("campaigns")
        .update({ is_active: !campaign.is_active })
        .eq("id", campaign.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error: Error) => toast.error(error.message),
  });

  const form = editing?.form;
  const showCategory = form
    ? ["buy_x_get_y", "cart_threshold_discount", "tiered_quantity", "scheduled_percent"].includes(
        form.campaign_type,
      )
    : false;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Sepet Kampanyaları"
          description="X al Y öde, sepet tutarı, kademeli adet, ödeme yöntemi, süreli ve hediye kampanyalarını oluşturun."
        />
        <Button onClick={() => setEditing({ form: { ...empty, tiers: defaultTiers() } })}>
          <Plus /> Yeni kampanya
        </Button>
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kampanya</TableHead>
              <TableHead>Kural</TableHead>
              <TableHead>Hedef</TableHead>
              <TableHead>Kampanyalarla</TableHead>
              <TableHead>Kuponla</TableHead>
              <TableHead>Tarih</TableHead>
              <TableHead>Aktif</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  Henüz otomatik kampanya yok
                </TableCell>
              </TableRow>
            )}
            {data.map((campaign) => (
              <TableRow key={campaign.id}>
                <TableCell className="font-medium">
                  {campaign.name}
                  <div className="text-xs text-muted-foreground">
                    {TYPE_LABELS[campaign.campaign_type] ?? campaign.campaign_type}
                  </div>
                </TableCell>
                <TableCell>{campaignSummary(campaign, tiersFor(campaign.id))}</TableCell>
                <TableCell>{targetSummary(campaign)}</TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {campaign.campaign_combination === "stack" ? "Sırayla" : "En avantajlı"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {campaign.coupon_combination === "stack" ? "Birlikte" : "En avantajlı"}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {campaign.starts_at
                    ? new Date(campaign.starts_at).toLocaleDateString("tr-TR")
                    : "Şimdi"}{" "}
                  —{" "}
                  {campaign.ends_at
                    ? new Date(campaign.ends_at).toLocaleDateString("tr-TR")
                    : "Süresiz"}
                </TableCell>
                <TableCell>
                  <Switch
                    checked={campaign.is_active}
                    onCheckedChange={() => toggle.mutate(campaign)}
                    aria-label={`${campaign.name} aktif`}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Düzenle"
                    onClick={() =>
                      setEditing({ id: campaign.id, form: toForm(campaign, tiersFor(campaign.id)) })
                    }
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Sil"
                    onClick={() =>
                      confirm(`${campaign.name} silinsin mi?`) && del.mutate(campaign.id)
                    }
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Kampanyayı düzenle" : "Yeni kampanya"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="campaign-name">Kampanya adı</Label>
                <Input
                  id="campaign-name"
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="3 Al 2 Öde"
                />
              </div>
              <div className="space-y-2">
                <Label>Kampanya tipi</Label>
                <Select
                  value={form.campaign_type}
                  onValueChange={(value) =>
                    set({ campaign_type: value as Campaign["campaign_type"] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {showCategory && (
                <div className="space-y-2">
                  <Label>Hedef kategori</Label>
                  <Select
                    value={form.target_category_id}
                    onValueChange={(value) => set({ target_category_id: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        {form.campaign_type === "scheduled_percent"
                          ? "Kategori seçilmedi"
                          : "Tüm ürünler"}
                      </SelectItem>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {form.campaign_type === "scheduled_percent" && (
                <div className="space-y-2">
                  <Label htmlFor="target-brand">Hedef marka (opsiyonel)</Label>
                  <Input
                    id="target-brand"
                    value={form.target_brand}
                    onChange={(e) => set({ target_brand: e.target.value })}
                    placeholder="Örn. Marka A"
                  />
                </div>
              )}

              {form.campaign_type === "buy_x_get_y" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="min-quantity">Alınacak adet (X)</Label>
                    <Input
                      id="min-quantity"
                      type="number"
                      min="2"
                      value={form.min_quantity}
                      onChange={(e) => set({ min_quantity: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="pay-quantity">Ödenecek adet (Y)</Label>
                    <Input
                      id="pay-quantity"
                      type="number"
                      min="0"
                      value={form.pay_quantity}
                      onChange={(e) => set({ pay_quantity: e.target.value })}
                    />
                  </div>
                </>
              )}

              {form.campaign_type === "cart_threshold_discount" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="min-cart">Minimum sepet (TL)</Label>
                    <Input
                      id="min-cart"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.min_cart_amount}
                      onChange={(e) => set({ min_cart_amount: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="discount-percent">İndirim (%)</Label>
                    <Input
                      id="discount-percent"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={form.discount_percent}
                      onChange={(e) => set({ discount_percent: e.target.value })}
                    />
                  </div>
                </>
              )}

              {form.campaign_type === "tiered_quantity" && (
                <div className="space-y-3 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label>Adet basamakları</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        set({
                          tiers: [
                            ...form.tiers,
                            { min_quantity: "", max_quantity: "", discount_percent: "" },
                          ],
                        })
                      }
                    >
                      <Plus /> Basamak ekle
                    </Button>
                  </div>
                  <div className="hidden grid-cols-[1fr_1fr_1fr_auto] gap-2 text-xs text-muted-foreground sm:grid">
                    <span>Alt sınır (adet)</span>
                    <span>Üst sınır (boş = sınırsız)</span>
                    <span>İndirim (%)</span>
                    <span />
                  </div>
                  {form.tiers.map((tier, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2"
                    >
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        aria-label={`${index + 1}. basamak alt sınır`}
                        value={tier.min_quantity}
                        onChange={(e) => setTier(index, { min_quantity: e.target.value })}
                      />
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        aria-label={`${index + 1}. basamak üst sınır`}
                        value={tier.max_quantity}
                        onChange={(e) => setTier(index, { max_quantity: e.target.value })}
                        placeholder="Sınırsız"
                      />
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        aria-label={`${index + 1}. basamak indirimi`}
                        value={tier.discount_percent}
                        onChange={(e) => setTier(index, { discount_percent: e.target.value })}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Basamağı sil"
                        onClick={() => set({ tiers: form.tiers.filter((_, i) => i !== index) })}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    Adet, hedefe uyan sepet satırlarının toplamıdır. Aralıklar çakışmamalıdır; en
                    yüksek alt sınır eşleşen basamak uygulanır.
                  </p>
                </div>
              )}

              {form.campaign_type === "payment_method" && (
                <>
                  <div className="space-y-2">
                    <Label>Ödeme yöntemi</Label>
                    <Select
                      value={form.payment_method}
                      onValueChange={(value) => set({ payment_method: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(PAYMENT_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>İndirim türü</Label>
                    <Select
                      value={form.payment_discount_type}
                      onValueChange={(value) =>
                        set({ payment_discount_type: value as DiscountMode })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percent">Yüzde (%)</SelectItem>
                        <SelectItem value="amount">Sabit tutar (TL)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.payment_discount_type === "percent" ? (
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="payment-percent">İndirim (%)</Label>
                      <Input
                        id="payment-percent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={form.discount_percent}
                        onChange={(e) => set({ discount_percent: e.target.value })}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="payment-amount">İndirim tutarı (TL)</Label>
                      <Input
                        id="payment-amount"
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.discount_amount}
                        onChange={(e) => set({ discount_amount: e.target.value })}
                      />
                    </div>
                  )}
                </>
              )}

              {form.campaign_type === "scheduled_percent" && (
                <div className="space-y-2">
                  <Label htmlFor="scheduled-percent">İndirim (%)</Label>
                  <Input
                    id="scheduled-percent"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.discount_percent}
                    onChange={(e) => set({ discount_percent: e.target.value })}
                  />
                </div>
              )}

              {form.campaign_type === "gift_product" && (
                <>
                  <div className="space-y-2">
                    <Label>Hediye tetikleyicisi</Label>
                    <Select
                      value={form.gift_trigger}
                      onValueChange={(value) => set({ gift_trigger: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cart_threshold">Minimum sepet tutarı</SelectItem>
                        <SelectItem value="target_product">Hedef ürün alımı</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Hediye ürün</Label>
                    <Select
                      value={form.gift_product_id}
                      onValueChange={(value) => set({ gift_product_id: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Ürün seçin</SelectItem>
                        {giftProducts.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {form.gift_trigger === "cart_threshold" ? (
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="gift-min-cart">Minimum sepet (TL)</Label>
                      <Input
                        id="gift-min-cart"
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.min_cart_amount}
                        onChange={(e) => set({ min_cart_amount: e.target.value })}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2 sm:col-span-2">
                      <Label>Hedef ürün</Label>
                      <Select
                        value={form.target_product_id}
                        onValueChange={(value) => set({ target_product_id: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Ürün seçin</SelectItem>
                          {products.map((product) => (
                            <SelectItem key={product.id} value={product.id}>
                              {product.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Hediye ürünler sepete 0 TL satır olarak eklenir ve stok kontrolü sipariş
                    sırasında veritabanında yapılır.
                  </p>
                </>
              )}

              <div className="space-y-2">
                <Label>Diğer kampanyalarla kullanım</Label>
                <Select
                  value={form.campaign_combination}
                  onValueChange={(value) => set({ campaign_combination: value as Combination })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="best">En avantajlı kampanya</SelectItem>
                    <SelectItem value="stack">Sırayla uygula</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Kuponla kullanım</Label>
                <Select
                  value={form.coupon_combination}
                  onValueChange={(value) => set({ coupon_combination: value as Combination })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="best">En avantajlı biri</SelectItem>
                    <SelectItem value="stack">Birlikte uygulansın</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                “Sırayla uygula” seçilen kampanyalar oluşturulma sırasıyla toplanır. Sıralı grubun
                kupon tercihi, gruptaki son kampanyanın ayarından alınır. Toplam indirim sepet
                tutarını aşamaz.
              </p>
              <div className="space-y-2">
                <Label htmlFor="starts-at">Başlangıç (boş = hemen)</Label>
                <Input
                  id="starts-at"
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => set({ starts_at: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ends-at">Bitiş (boş = süresiz)</Label>
                <Input
                  id="ends-at"
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => set({ ends_at: e.target.value })}
                />
              </div>
              <div className="flex items-center gap-3 sm:col-span-2">
                <Switch
                  id="campaign-active"
                  checked={form.is_active}
                  onCheckedChange={(value) => set({ is_active: value })}
                />
                <Label htmlFor="campaign-active">Aktif</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Vazgeç
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
