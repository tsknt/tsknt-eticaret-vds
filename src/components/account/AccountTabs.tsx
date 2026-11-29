import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Star, Trash2, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard } from "@/components/store/ProductCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCart } from "@/lib/cart";
import { productsQuery } from "@/lib/store-data";
import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS, formatDate, formatTRY } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import { digitsOnly, invoiceValidationError, type InvoiceType } from "@/lib/invoice";
import { trackingUrl } from "@/lib/shipping";
import { cancelCustomerOrder } from "@/lib/order-tracking.functions";
import { isOrderCancellable } from "@/lib/order-cancellation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { TURKEY_CITIES, districtsOf, getCityByName } from "@/lib/turkey-locations";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Order = Tables<"orders"> & { order_items: Tables<"order_items">[] };
export type Address = Tables<"customer_addresses">;

export function StatusBadge({
  status,
  map = ORDER_STATUS,
}: {
  status: string;
  map?: Record<string, { label: string; tone: string }>;
}) {
  const s = map[status] ?? { label: status, tone: "bg-muted text-muted-foreground border-border" };
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.tone}`}>
      {s.label}
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-theme border border-dashed p-12 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function OrdersTab({ userId }: { userId: string }) {
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["account", "orders", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*)")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Order[];
    },
  });
  const [open, setOpen] = useState<Order | null>(null);
  if (isLoading) return <p className="text-sm text-muted-foreground">Siparişler yükleniyor…</p>;
  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold">Siparişlerim</h2>
      {orders.length === 0 ? (
        <Empty>
          Henüz siparişiniz yok.{" "}
          <Link to="/shop" className="underline underline-offset-4">
            Alışverişe başlayın
          </Link>
        </Empty>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-4 rounded-theme border p-4">
              <div className="flex -space-x-3">
                {o.order_items
                  .slice(0, 3)
                  .map(
                    (i) =>
                      i.image_url && (
                        <img
                          key={i.id}
                          src={i.image_url}
                          alt=""
                          className="h-14 w-11 rounded border-2 border-background object-cover"
                        />
                      ),
                  )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{o.order_number}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(o.created_at)} · {o.order_items.length} ürün
                </p>
                {o.tracking_number && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <Truck className="h-3.5 w-3.5" /> Kargo:{" "}
                    <strong className="font-semibold">{o.cargo_company || "Belirtilmedi"}</strong> ·
                    Takip no: <span className="font-mono">{o.tracking_number}</span>
                    <CargoTrackingLink
                      cargoCompany={o.cargo_company}
                      trackingNumber={o.tracking_number}
                    />
                  </p>
                )}
              </div>
              <StatusBadge status={o.status} />
              <p className="w-28 text-right font-semibold">{formatTRY(Number(o.total_amount))}</p>
              {isOrderCancellable(o.status, o.barcode_url) && (
                <CustomerCancelButton orderId={o.id} orderNumber={o.order_number} />
              )}
              <Button variant="outline" size="sm" onClick={() => setOpen(o)}>
                Detay
              </Button>
            </div>
          ))}
        </div>
      )}
      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>Sipariş {open.order_number}</DialogTitle>
              </DialogHeader>
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={open.status} />
                <StatusBadge status={open.payment_status} map={PAYMENT_STATUS} />
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Tarih</dt>
                  <dd>{formatDate(open.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Ödeme</dt>
                  <dd>{PAYMENT_METHOD[open.payment_method] ?? open.payment_method}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Kargo firması</dt>
                  <dd>{open.cargo_company || "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Takip no</dt>
                  <dd className="font-mono">{open.tracking_number || "—"}</dd>
                  <CargoTrackingLink
                    cargoCompany={open.cargo_company}
                    trackingNumber={open.tracking_number}
                  />
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Teslimat adresi</dt>
                  <dd>
                    {open.customer_name}, {open.shipping_address} {open.city}
                  </dd>
                </div>
              </dl>
              <ul className="divide-y border-y">
                {open.order_items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-3 text-sm">
                    {i.image_url && (
                      <img src={i.image_url} alt="" className="h-14 w-11 rounded object-cover" />
                    )}
                    <div className="flex-1">
                      <p className="font-medium">{i.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {i.variant_label} × {i.quantity}
                      </p>
                    </div>
                    <span>{formatTRY(Number(i.unit_price) * i.quantity)}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-1 text-sm">
                <Row k="Ara toplam" v={formatTRY(Number(open.subtotal))} />
                {Number(open.campaign_discount) > 0 && (
                  <Row
                    k={`Kampanya (${open.campaign_name})`}
                    v={`-${formatTRY(Number(open.campaign_discount))}`}
                  />
                )}
                {Number(open.discount_amount) > 0 && (
                  <Row
                    k={`Kupon (${open.coupon_code})`}
                    v={`-${formatTRY(Number(open.discount_amount))}`}
                  />
                )}
                <Row
                  k="Kargo"
                  v={
                    Number(open.shipping_amount)
                      ? formatTRY(Number(open.shipping_amount))
                      : "Ücretsiz"
                  }
                />
                <div className="flex justify-between border-t pt-2 font-semibold">
                  <span>Toplam</span>
                  <span>{formatTRY(Number(open.total_amount))}</span>
                </div>
              </div>
              {isOrderCancellable(open.status, open.barcode_url) && (
                <div className="border-t pt-4">
                  <CustomerCancelButton
                    orderId={open.id}
                    orderNumber={open.order_number}
                    onCancelled={() => setOpen(null)}
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    Yalnızca kargoya verilmemiş siparişler iptal edilebilir.
                  </p>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between">
    <span className="text-muted-foreground">{k}</span>
    <span>{v}</span>
  </div>
);

/** Onay pencereli müşteri sipariş iptali butonu (yalnız iptal edilebilir durumlarda render edilir). */
export function CustomerCancelButton({
  orderId,
  orderNumber,
  onCancelled,
}: {
  orderId: string;
  orderNumber: string;
  onCancelled?: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      const res = await cancelCustomerOrder({ data: { orderId } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${orderNumber} numaralı siparişiniz iptal edildi`);
      qc.invalidateQueries({ queryKey: ["account", "orders"] });
      onCancelled?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sipariş iptal edilemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive hover:text-destructive">
          Siparişi İptal Et
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sipariş iptal edilsin mi?</AlertDialogTitle>
          <AlertDialogDescription>
            {orderNumber} numaralı siparişiniz iptal edilecek ve ürün stokları geri eklenecek. Bu
            işlem geri alınamaz.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Vazgeç</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void cancel();
            }}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {busy ? "İptal ediliyor…" : "Evet, İptal Et"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** "Kargoda sorgula" link that opens the carrier's own tracking page; renders nothing for unknown carriers. */
export function CargoTrackingLink({
  cargoCompany,
  trackingNumber,
}: {
  cargoCompany: string | null;
  trackingNumber: string | null;
}) {
  const href = trackingUrl(cargoCompany, trackingNumber);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
    >
      Kargoda sorgula
    </a>
  );
}

export const addressesQuery = (userId: string) => ({
  queryKey: ["account", "addresses", userId],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("customer_addresses")
      .select("*")
      .order("is_default", { ascending: false })
      .order("created_at");
    if (error) throw error;
    return data;
  },
});

const blank = {
  title: "Ev",
  full_name: "",
  phone: "",
  city: "",
  district: "",
  address_line: "",
  is_default: false,
  invoice_type: "individual" as InvoiceType,
  company_name: "",
  tax_office: "",
  tax_number: "",
};

export function AddressesTab({
  userId,
  defaults,
}: {
  userId: string;
  defaults: { full_name: string; phone: string };
}) {
  const qc = useQueryClient();
  const { data: list = [] } = useQuery(addressesQuery(userId));
  const [edit, setEdit] = useState<(typeof blank & { id?: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["account", "addresses"] });

  async function clearDefault() {
    await supabase
      .from("customer_addresses")
      .update({ is_default: false })
      .eq("user_id", userId)
      .eq("is_default", true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    if (!edit.city.trim() || !edit.district.trim()) {
      toast.error("Lütfen il ve ilçe seçiniz.");
      return;
    }
    const invoiceError = invoiceValidationError({
      invoiceType: edit.invoice_type,
      companyName: edit.company_name ?? "",
      taxOffice: edit.tax_office ?? "",
      taxNumber: edit.tax_number ?? "",
    });
    if (invoiceError) {
      toast.error(invoiceError);
      return;
    }
    setSaving(true);
    const { id, ...row } = edit;
    const makeDefault = row.is_default || list.length === 0;
    if (makeDefault) await clearDefault();
    const payload = {
      ...row,
      is_default: makeDefault,
      user_id: userId,
      company_name: row.invoice_type === "corporate" ? row.company_name?.trim() || null : null,
      tax_office: row.invoice_type === "corporate" ? row.tax_office?.trim() || null : null,
      tax_number: digitsOnly(row.tax_number ?? "") || null,
    };
    const { error } = id
      ? await supabase.from("customer_addresses").update(payload).eq("id", id)
      : await supabase.from("customer_addresses").insert(payload);
    setSaving(false);
    if (error) {
      toast.error("Adres kaydedilemedi: " + error.message);
      return;
    }
    toast.success("Adres kaydedildi");
    setEdit(null);
    refresh();
  }
  async function setDefault(id: string) {
    await clearDefault();
    const { error } = await supabase
      .from("customer_addresses")
      .update({ is_default: true })
      .eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Varsayılan adres güncellendi");
    refresh();
  }
  async function remove(id: string) {
    if (!confirm("Bu adres silinsin mi?")) return;
    const { error } = await supabase.from("customer_addresses").delete().eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Adres silindi");
    refresh();
  }
  const set =
    (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setEdit((s) => s && { ...s, [k]: e.target.value });

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-semibold">Adres Defterim</h2>
        <Button onClick={() => setEdit({ ...blank, ...defaults })}>
          <Plus className="h-4 w-4" /> Yeni Adres
        </Button>
      </div>
      {list.length === 0 ? (
        <Empty>
          Kayıtlı adresiniz yok. İlk adresinizi ekleyin; ödeme sayfasında tek tıkla seçebilirsiniz.
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((a) => (
            <div
              key={a.id}
              className={`rounded-theme border p-5 ${a.is_default ? "border-primary" : ""}`}
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="font-semibold">{a.title}</p>
                {a.is_default && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                    Varsayılan
                  </span>
                )}
              </div>
              <p className="text-sm">
                {a.full_name} · {a.phone}
              </p>
              <p className="text-sm text-muted-foreground">{a.address_line}</p>
              <p className="text-sm text-muted-foreground">
                {a.district}
                {a.district && " / "}
                {a.city}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEdit({
                      ...a,
                      invoice_type: a.invoice_type as InvoiceType,
                      company_name: a.company_name ?? "",
                      tax_office: a.tax_office ?? "",
                      tax_number: a.tax_number ?? "",
                    })
                  }
                >
                  <Pencil className="h-3.5 w-3.5" /> Düzenle
                </Button>
                {!a.is_default && (
                  <Button size="sm" variant="outline" onClick={() => setDefault(a.id)}>
                    <Star className="h-3.5 w-3.5" /> Varsayılan yap
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => remove(a.id)}
                  aria-label="Sil"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edit?.id ? "Adresi Düzenle" : "Yeni Adres"}</DialogTitle>
          </DialogHeader>
          {edit && (
            <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
              <F l="Adres başlığı">
                <Input required value={edit.title} onChange={set("title")} placeholder="Ev, İş…" />
              </F>
              <F l="Ad Soyad">
                <Input required value={edit.full_name} onChange={set("full_name")} />
              </F>
              <F l="Telefon">
                <Input required type="tel" value={edit.phone} onChange={set("phone")} />
              </F>
              <F l="İl">
                <Select
                  value={edit.city}
                  onValueChange={(v) => setEdit((s) => s && { ...s, city: v, district: "" })}
                >
                  <SelectTrigger aria-required="true" aria-invalid={!edit.city}>
                    <SelectValue placeholder="İl seçiniz" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {TURKEY_CITIES.map((c) => (
                      <SelectItem key={c.code} value={c.name}>
                        {c.code} — {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </F>
              <F l="İlçe">
                <Select
                  value={edit.district}
                  onValueChange={(v) => setEdit((s) => s && { ...s, district: v })}
                  disabled={!getCityByName(edit.city)}
                >
                  <SelectTrigger aria-required="true" aria-invalid={!edit.district}>
                    <SelectValue
                      placeholder={getCityByName(edit.city) ? "İlçe seçiniz" : "Önce il seçiniz"}
                    />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {districtsOf(edit.city).map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </F>
              <div className="sm:col-span-2">
                <F l="Açık adres">
                  <Textarea
                    required
                    rows={3}
                    value={edit.address_line}
                    onChange={set("address_line")}
                  />
                </F>
              </div>
              <div className="sm:col-span-2">
                <F l="Fatura tipi">
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={edit.invoice_type === "individual" ? "default" : "outline"}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          invoice_type: "individual",
                          company_name: "",
                          tax_office: "",
                        })
                      }
                    >
                      Bireysel
                    </Button>
                    <Button
                      type="button"
                      variant={edit.invoice_type === "corporate" ? "default" : "outline"}
                      onClick={() => setEdit({ ...edit, invoice_type: "corporate" })}
                    >
                      Kurumsal
                    </Button>
                  </div>
                </F>
              </div>
              {edit.invoice_type === "corporate" ? (
                <>
                  <div className="sm:col-span-2">
                    <F l="Firma Unvanı">
                      <Input value={edit.company_name ?? ""} onChange={set("company_name")} />
                    </F>
                  </div>
                  <F l="Vergi Dairesi">
                    <Input value={edit.tax_office ?? ""} onChange={set("tax_office")} />
                  </F>
                  <F l="VKN / TCKN">
                    <Input
                      inputMode="numeric"
                      maxLength={11}
                      value={edit.tax_number ?? ""}
                      onChange={(e) =>
                        setEdit({ ...edit, tax_number: digitsOnly(e.target.value).slice(0, 11) })
                      }
                    />
                  </F>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <F l="TCKN">
                    <Input
                      inputMode="numeric"
                      maxLength={11}
                      value={edit.tax_number ?? ""}
                      onChange={(e) =>
                        setEdit({ ...edit, tax_number: digitsOnly(e.target.value).slice(0, 11) })
                      }
                    />
                  </F>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Switch
                  checked={edit.is_default}
                  onCheckedChange={(v) => setEdit({ ...edit, is_default: v })}
                />{" "}
                Varsayılan adres olarak kullan
              </label>
              <Button type="submit" disabled={saving} className="sm:col-span-2">
                {saving ? "Kaydediliyor…" : "Kaydet"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
const F = ({ l, children }: { l: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5">
    <span className="text-sm font-medium">{l}</span>
    {children}
  </label>
);

export function FavoritesTab() {
  const { favorites } = useCart();
  const { data: products = [] } = useQuery(productsQuery);
  const list = products.filter((p) => favorites.includes(p.id));
  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold">Favorilerim</h2>
      {list.length === 0 ? (
        <Empty>
          Henüz favori ürününüz yok. Ürünlerdeki kalp ikonuna tıklayarak ekleyebilirsiniz.
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3">
          {list.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileTab({
  userId,
  email,
  profile,
}: {
  userId: string;
  email: string;
  profile: { full_name: string | null; phone: string | null } | null;
}) {
  const qc = useQueryClient();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const parts = (profile?.full_name ?? "").trim().split(/\s+/);
    setLast(parts.length > 1 ? (parts.pop() ?? "") : "");
    setFirst(parts.join(" "));
    setPhone(profile?.phone ?? "");
  }, [profile]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: `${first} ${last}`.trim(), phone: phone.trim() })
      .eq("id", userId);
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Profil güncellendi");
    qc.invalidateQueries({ queryKey: ["account", "profile"] });
  }
  async function savePw(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) {
      toast.error("Şifre en az 8 karakter olmalı");
      return;
    }
    if (pw !== pw2) {
      toast.error("Şifreler eşleşmiyor");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPw("");
    setPw2("");
    toast.success("Şifreniz değiştirildi");
  }
  return (
    <div className="grid gap-10 xl:grid-cols-2">
      <form onSubmit={saveProfile} className="space-y-4">
        <h2 className="text-xl font-semibold">Profil Bilgileri</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <F l="Ad">
            <Input value={first} onChange={(e) => setFirst(e.target.value)} required />
          </F>
          <F l="Soyad">
            <Input value={last} onChange={(e) => setLast(e.target.value)} />
          </F>
        </div>
        <F l="Telefon">
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </F>
        <F l="E-posta">
          <Input value={email} disabled />
        </F>
        <Button type="submit" disabled={busy}>
          Bilgileri Kaydet
        </Button>
      </form>
      <form onSubmit={savePw} className="space-y-4">
        <h2 className="text-xl font-semibold">Şifre Değiştir</h2>
        <F l="Yeni şifre">
          <Input
            type="password"
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
          />
        </F>
        <F l="Yeni şifre (tekrar)">
          <Input
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            required
          />
        </F>
        <Button type="submit" disabled={busy}>
          Şifreyi Güncelle
        </Button>
      </form>
    </div>
  );
}
