import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Ban, Building2, Check, CheckCircle2, Copy, ExternalLink, FileText, Link2, Loader2, MessageCircle, Package, Printer, Search, Tag } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatTRY, ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/format";
import { calculateInvoiceBreakdown } from "@/lib/invoice-math";
import { DEFAULT_VAT_RATE, vatRateFromSpecifications, type VatRate } from "@/lib/product-meta";
import { normalizePaymentLink, paytrWhatsAppUrl } from "@/lib/payment-link";
import { normalizeTrPhone, resendPaymentLinkWhatsApp } from "@/lib/whatsapp.server";
import { CARGO_COMPANY_NAMES, trackingUrl } from "@/lib/shipping";
import { ShippingLabelDialog } from "@/components/admin/ShippingLabelDialog";
import {
  acceptGeliverOffer,
  createGeliverShipmentForOrder,
  fetchGeliverOffers,
  type GeliverOfferItem,
} from "@/lib/geliver.functions";
import { createShipmentLabel } from "@/lib/shipping-provider.functions";
import {
  PREFERRED_CARRIERS,
  normalizePreferredCarrier,
  type PreferredCarrier,
} from "@/lib/shipping-provider";
import { ADMIN_ORDER_STATUSES, updateOrderStatusAdmin } from "@/lib/admin-orders.functions";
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

type Order = Tables<"orders">;
type Item = Tables<"order_items">;

export const Route = createFileRoute("/admin/siparisler")({ component: OrdersPage });

function StatusBadge({ map, value }: { map: Record<string, { label: string; tone: string }>; value: string }) {
  const s = map[value];
  return <Badge variant="outline" className={s?.tone}>{s?.label ?? value}</Badge>;
}

function OrdersPage() {
  const { adminRoles } = Route.useRouteContext();
  const isFullAdmin = adminRoles.includes("admin");
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr");
    return data.filter((o) => (status === "all" || o.status === status) &&
      (!t || o.order_number.toLocaleLowerCase("tr").includes(t) || o.customer_name.toLocaleLowerCase("tr").includes(t)));
  }, [data, q, status]);

  return (
    <div>
      <AdminPageHeader title="Siparişler" description="Tüm siparişleri görüntüleyin, durumlarını ve kargo bilgilerini güncelleyin." />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sipariş no veya müşteri ara" className="pl-9" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm durumlar</SelectItem>
            {Object.entries(ORDER_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sipariş No</TableHead><TableHead>Müşteri</TableHead><TableHead>Tarih</TableHead>
              <TableHead>Ödeme</TableHead><TableHead className="text-right">Tutar</TableHead>
              <TableHead>Ödeme Durumu</TableHead><TableHead>Sipariş Durumu</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
            {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Sipariş bulunamadı</TableCell></TableRow>}
            {rows.map((o) => (
              <TableRow key={o.id} className="cursor-pointer" onClick={() => setOpenId(o.id)}>
                <TableCell className="font-medium">{o.order_number}</TableCell>
                <TableCell>{o.customer_name}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(o.created_at)}</TableCell>
                <TableCell>{PAYMENT_METHOD[o.payment_method] ?? o.payment_method}</TableCell>
                <TableCell className="text-right font-medium">{formatTRY(Number(o.total_amount))}</TableCell>
                <TableCell><StatusBadge map={PAYMENT_STATUS} value={o.payment_status} /></TableCell>
                <TableCell><StatusBadge map={ORDER_STATUS} value={o.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {openId && <OrderDialog order={data.find((o) => o.id === openId)!} isFullAdmin={isFullAdmin} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function OrderDialog({ order, isFullAdmin, onClose }: { order: Order; isFullAdmin: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({
    queryKey: ["admin-order-items", order.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("order_items").select("*").eq("order_id", order.id).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const [form, setForm] = useState({ status: order.status, payment_status: order.payment_status, cargo_company: order.cargo_company ?? "", tracking_number: order.tracking_number ?? "", payment_link: order.payment_link ?? "" });
  const [labelOpen, setLabelOpen] = useState(false);
  const cargoOptions = form.cargo_company && !CARGO_COMPANY_NAMES.includes(form.cargo_company) ? [...CARGO_COMPANY_NAMES, form.cargo_company] : CARGO_COMPANY_NAMES;
  const tracking = trackingUrl(form.cargo_company, form.tracking_number);
  useEffect(() => {
    setForm((f) => ({
      ...f,
      status: order.status,
      payment_status: order.payment_status,
      payment_link: order.payment_link ?? "",
      cargo_company: order.cargo_company ?? "",
      tracking_number: order.tracking_number ?? "",
    }));
  }, [order.status, order.payment_status, order.payment_link, order.cargo_company, order.tracking_number]);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
    qc.invalidateQueries({ queryKey: ["store"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("manage_order", {
        _order_id: order.id,
        _status: deliveryMethod === "own" || deliveryMethod === "ambar" ? "shipped" : form.status,
        _payment_status: isFullAdmin ? form.payment_status : order.payment_status,
        _cargo_company: deliveryMethod === "own" ? "Kendi Dağıtım Ekibimiz" : deliveryMethod === "ambar" ? (ambarName ? `Ambar (${ambarName})` : "Ambar ile Gönderim") : form.cargo_company,
        _tracking_number: deliveryMethod === "own" ? vehiclePlate : deliveryMethod === "ambar" ? ambarInvoiceNo : form.tracking_number,
        _payment_link: order.payment_link ?? "",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      const restock = ["cancelled", "refunded"].includes(form.status) && !["cancelled", "refunded"].includes(order.status);
      toast.success(restock ? "Sipariş güncellendi, stoklar iade edildi" : "Sipariş güncellendi");
      refresh();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resendWhatsApp = useMutation({
    mutationFn: () => resendPaymentLinkWhatsApp({ data: { orderId: order.id } }),
    onSuccess: () => toast.success("WhatsApp ödeme mesajı başarıyla tekrar gönderildi"),
    onError: (e: Error) => toast.error(e.message),
  });

  const saveLink = useMutation({
    mutationFn: async () => {
      const payment_link = normalizePaymentLink(form.payment_link);
      if (!payment_link) throw new Error("PayTR ödeme linkini girin");
      const { error } = await supabase.from("orders").update({ payment_link }).eq("id", order.id);
      if (error) throw error;
      setForm((f) => ({ ...f, payment_link }));
    },
    onSuccess: () => { toast.success("PayTR ödeme linki kaydedildi"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const confirmPaid = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("orders").update({ payment_status: "paid", status: order.status === "pending" ? "confirmed" : order.status }).eq("id", order.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Ödeme onaylandı, sipariş ödendi olarak işaretlendi"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  // Hızlı durum değiştirme (service role üzerinden; iptalde stok iadesi yapar).
  const [quickStatus, setQuickStatus] = useState<string>(order.status);
  useEffect(() => {
    setQuickStatus(order.status);
  }, [order.status]);

  const [deliveryMethod, setDeliveryMethod] = useState<"geliver" | "own" | "ambar">("geliver");
  const [ambarName, setAmbarName] = useState("");
  const [ambarInvoiceNo, setAmbarInvoiceNo] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  useEffect(() => {
    setDeliveryMethod("geliver");
    setAmbarName("");
    setAmbarInvoiceNo("");
    setVehiclePlate("");
    setDeliveryNote("");
    setQuickStatus(order.status);
  }, [order.id]);

  const updateStatus = useMutation({
    mutationFn: async (vars: { status: (typeof ADMIN_ORDER_STATUSES)[number]; delivery?: { method: "geliver" | "own" | "ambar"; ambar_name?: string; ambar_invoice_no?: string; vehicle_plate?: string; delivery_note?: string } }) =>
      updateOrderStatusAdmin({ data: { orderId: order.id, status: vars.status, delivery: vars.delivery } }),
    onSuccess: (res, vars) => {
      const status = vars.status;
      if (!res.ok) { toast.error(res.error); return; }
      if (status === "cancelled") {
        toast.success(res.restocked ? "Sipariş iptal edildi, stoklar iade edildi" : "Sipariş iptal edildi");
      } else {
        toast.success(`Sipariş durumu "${ORDER_STATUS[status]?.label ?? status}" olarak güncellendi`);
      }
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createGeliverLabel = useMutation({
    mutationFn: async () => createGeliverShipmentForOrder({ data: { orderId: order.id } }),
    onSuccess: (res) => {
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${res.carrierName} kargo barkodu oluşturuldu`);
      setForm((f) => ({ ...f, cargo_company: res.carrierName, tracking_number: res.trackingNumber }));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Sipariş detayında seçilen taşıyıcı; boş bırakılırsa mağaza varsayılanı kullanılır.
  const [liveCarrier, setLiveCarrier] = useState<PreferredCarrier>("auto_cheapest");

  // Yönetici kargo ayarlarındaki sağlayıcı (Geliver / Kargonomi / özel webhook)
  // üzerinden barkod oluşturur; başarıda form ve sipariş kaydı güncellenir.
  const createLiveLabel = useMutation({
    mutationFn: async () =>
      createShipmentLabel({ data: { orderId: order.id, preferredCarrier: liveCarrier } }),
    onSuccess: (res) => {
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${res.cargo_company} canlı kargo barkodu oluşturuldu`);
      setForm((f) => ({ ...f, cargo_company: res.cargo_company, tracking_number: res.tracking_number }));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // İki aşamalı akış: önce teklifleri gör, sonra seçilen teklifle barkod al.
  const [offers, setOffers] = useState<GeliverOfferItem[] | null>(null);
  const [offerId, setOfferId] = useState("");

  const listOffers = useMutation({
    mutationFn: async () => fetchGeliverOffers({ data: { orderId: order.id } }),
    onSuccess: (res) => {
      if (!res.ok) { toast.error(res.error); return; }
      setOffers(res.offers);
      setOfferId(res.cheapestOfferId);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const acceptOffer = useMutation({
    mutationFn: async () => acceptGeliverOffer({ data: { orderId: order.id, offerId } }),
    onSuccess: (res) => {
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${res.carrierName} kargo barkodu oluşturuldu`);
      setForm((f) => ({ ...f, cargo_company: res.carrierName, tracking_number: res.trackingNumber }));
      setDeliveryMethod("geliver");
      setOffers(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const whatsappUrl = order.payment_link
    ? paytrWhatsAppUrl({ phone: order.customer_phone ?? "", orderNumber: order.order_number, total: Number(order.total_amount), link: order.payment_link })
    : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-3">
            {order.order_number} <StatusBadge map={ORDER_STATUS} value={order.status} />
          </DialogTitle>
          <p className="text-sm text-muted-foreground">{formatDate(order.created_at)} · {PAYMENT_METHOD[order.payment_method] ?? order.payment_method}</p>
        </DialogHeader>

        {isFullAdmin && (
          <section className="flex flex-wrap items-end gap-3 rounded-lg border p-4" aria-label="Hızlı sipariş durumu güncelleme">
            <div className="w-full min-w-48 space-y-1.5 sm:w-auto">
              <Label>Sipariş Durumu</Label>
              <Select value={quickStatus} onValueChange={setQuickStatus}>
                <SelectTrigger aria-label="Sipariş durumu seçici">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ADMIN_ORDER_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>{ORDER_STATUS[s]?.label ?? s}</SelectItem>
                  ))}
                  {order.status === "processing" && (
                    <SelectItem value="processing" disabled>Hazırlanıyor (eski kayıt)</SelectItem>
                  )}
                  {order.status === "refunded" && (
                    <SelectItem value="refunded" disabled>İade Edildi (mevcut kayıt)</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              onClick={() =>
                updateStatus.mutate({
                  status: quickStatus as (typeof ADMIN_ORDER_STATUSES)[number],
                  delivery:
                    deliveryMethod === "geliver"
                      ? undefined
                      : {
                          method: deliveryMethod,
                          ambar_name: ambarName || undefined,
                          ambar_invoice_no: ambarInvoiceNo || undefined,
                          vehicle_plate: vehiclePlate || undefined,
                          delivery_note: deliveryNote || undefined,
                        },
                })
              }
              disabled={updateStatus.isPending || quickStatus === order.status}
            >
              {updateStatus.isPending && <Loader2 className="animate-spin" />} Durumu Güncelle
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={["cancelled", "delivered", "refunded"].includes(order.status) || updateStatus.isPending}
                >
                  <Ban /> Siparişi İptal Et
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Sipariş iptal edilsin mi?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {order.order_number} numaralı sipariş iptal edilecek; ilk kez iptal ediliyorsa
                    ürün stokları otomatik olarak geri eklenecek. Bu işlem geri alınamaz.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={(e) => {
                      e.preventDefault();
                      updateStatus.mutate("cancelled");
                    }}
                    disabled={updateStatus.isPending}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {updateStatus.isPending ? "İptal ediliyor…" : "Evet, İptal Et"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border p-4 text-sm">
            <p className="mb-2 font-semibold">Müşteri</p>
            <p>{order.customer_name}</p>
            <p className="text-muted-foreground">{order.customer_phone}</p>
            <p className="text-muted-foreground">{order.customer_email}</p>
          </div>
          <div className="rounded-lg border p-4 text-sm">
            <p className="mb-2 font-semibold">Teslimat adresi</p>
            <p className="whitespace-pre-line">{order.shipping_address}</p>
            <p className="text-muted-foreground">{order.city}</p>
            {order.note && <p className="mt-2 text-muted-foreground">Not: {order.note}</p>}
          </div>
        </div>

        <section className="rounded-lg border p-4 text-sm" aria-label="Fatura bilgileri">
          <p className="mb-3 flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4" /> {order.invoice_type === "corporate" ? "Kurumsal Fatura" : "Bireysel Fatura"}</p>
          {order.invoice_type === "corporate" ? <div className="grid gap-3 sm:grid-cols-3">
            <CopyValue label="Firma Unvanı" value={order.company_name} />
            <CopyValue label="Vergi Dairesi" value={order.tax_office} />
            <CopyValue label="VKN / TCKN" value={order.tax_number} />
          </div> : order.tax_number ? <CopyValue label="TCKN" value={order.tax_number} /> : <p className="text-muted-foreground">TCKN belirtilmedi.</p>}
        </section>

        <Table>
          <TableHeader><TableRow><TableHead>Ürün</TableHead><TableHead>Varyant</TableHead><TableHead className="text-right">Adet</TableHead><TableHead className="text-right">Birim</TableHead><TableHead className="text-right">Toplam</TableHead></TableRow></TableHeader>
          <TableBody>
            {items.map((it) => (
              <TableRow key={it.id}>
                <TableCell><div className="flex items-center gap-3">{it.image_url && <img src={it.image_url} alt="" className="h-12 w-10 rounded object-cover" />}{it.title}</div></TableCell>
                <TableCell className="text-muted-foreground">{it.variant_label || "—"}</TableCell>
                <TableCell className="text-right">{it.quantity}</TableCell>
                <TableCell className="text-right">{formatTRY(Number(it.unit_price))}</TableCell>
                <TableCell className="text-right">{formatTRY(Number(it.unit_price) * it.quantity)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Totals order={order} />

        <InvoiceSummaryCard order={order} items={items} />

        {isFullAdmin && order.payment_provider === "paytr_link" && (
          <section className="space-y-4 rounded-lg border border-primary/25 bg-primary/5 p-4" aria-label="PayTR ödeme linki yönetimi">
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5" />
              <div>
                <h3 className="font-semibold">PayTR Ödeme Linki</h3>
                <p className="text-xs text-muted-foreground">PayTR panelinde oluşturduğunuz güvenli linki kaydedip müşteriye iletin.</p>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="PayTR Ödeme Linki"
                type="url"
                placeholder="https://www.paytr.com/link/..."
                value={form.payment_link}
                onChange={(e) => setForm((f) => ({ ...f, payment_link: e.target.value }))}
              />
              <Button type="button" variant="outline" onClick={() => saveLink.mutate()} disabled={saveLink.isPending}>Linki Kaydet</Button>
            </div>
            {order.payment_link ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => resendWhatsApp.mutate()} disabled={resendWhatsApp.isPending}>
                  <MessageCircle /> WhatsApp ile Linki Tekrar Gönder
                </Button>
                {order.customer_phone && (
                  <Button asChild type="button" variant="outline">
                    <a href={`https://wa.me/${normalizeTrPhone(order.customer_phone)}?text=${encodeURIComponent(`Sayın ${order.customer_name || "Müşteri"}, #${order.order_number} numaralı siparişinizin ödeme bağlantısı: ${order.payment_link}`)}`} target="_blank" rel="noreferrer">
                      <ExternalLink /> WhatsApp Web&apos;de Aç
                    </a>
                  </Button>
                )}
                <Button type="button" onClick={() => confirmPaid.mutate()} disabled={confirmPaid.isPending || order.payment_status === "paid"}>
                  <CheckCircle2 /> {order.payment_status === "paid" ? "Ödeme Onaylandı" : "Ödemeyi Onayla (Ödendi Yap)"}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Link kaydedildiğinde WhatsApp gönderimi ve ödeme onayı burada görünür.</p>
            )}
          </section>
        )}

        {order.customer_phone && (
          <section className="rounded-lg border p-4 space-y-3 bg-muted/20" aria-label="WhatsApp hızlı mesaj şablonları">
            <p className="font-semibold flex items-center gap-2"><MessageCircle className="h-4 w-4 text-green-600" /> WhatsApp Hızlı Mesaj Gönderimi</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={`https://wa.me/${normalizeTrPhone(order.customer_phone)}?text=${encodeURIComponent(`Sayın ${order.customer_name || "Müşteri"}, #${order.order_number} numaralı siparişiniz alınmıştır. Teşekkür ederiz!`)}`} target="_blank" rel="noreferrer">
                  Sipariş Onay Mesajı
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`https://wa.me/${normalizeTrPhone(order.customer_phone)}?text=${encodeURIComponent(`Sayın ${order.customer_name || "Müşteri"}, #${order.order_number} numaralı siparişiniz ${form.cargo_company || "kargo"} ile kargoya verilmiştir. Takip No: ${form.tracking_number || "—"}`)}`} target="_blank" rel="noreferrer">
                  Standart Kargo Mesajı
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`https://wa.me/${normalizeTrPhone(order.customer_phone)}?text=${encodeURIComponent(`Sayın ${order.customer_name || "Müşteri"}, #${order.order_number} numaralı siparişiniz kendi dağıtım ekibimiz ile teslimata çıkarılmıştır.${vehiclePlate ? ` Araç Plakası: ${vehiclePlate}.` : ""}${deliveryNote ? ` Not: ${deliveryNote}.` : ""}`)}`} target="_blank" rel="noreferrer">
                  Kendi Dağıtım Ekibi Mesajı
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`https://wa.me/${normalizeTrPhone(order.customer_phone)}?text=${encodeURIComponent(`Sayın ${order.customer_name || "Müşteri"}, #${order.order_number} numaralı siparişiniz ambar nakliyesi (${ambarName || "Ambar"}) ile gönderilmiştir. İrsaliye No: ${ambarInvoiceNo || "—"}`)}`} target="_blank" rel="noreferrer">
                  Ambar Gönderim Mesajı
                </a>
              </Button>
            </div>
          </section>
        )}

        <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Sipariş durumu</Label>
            <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(ORDER_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
            {["cancelled", "refunded"].includes(form.status) && !["cancelled", "refunded"].includes(order.status) && (
              <p className="text-xs text-muted-foreground">Kaydedince ürün stokları otomatik iade edilir.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Ödeme durumu</Label>
            <Select value={form.payment_status} disabled={!isFullAdmin} onValueChange={(v) => setForm((f) => ({ ...f, payment_status: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(PAYMENT_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
            {!isFullAdmin && <p className="text-xs text-muted-foreground">Ödeme durumunu yalnız tam yönetici değiştirebilir.</p>}
          </div>
          <div className="space-y-2">
            <Label>Kargo firması</Label>
            <Select value={form.cargo_company || "none"} onValueChange={(v) => setForm((f) => ({ ...f, cargo_company: v === "none" ? "" : v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Seçilmedi</SelectItem>
                {cargoOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="tracking">Kargo takip numarası</Label>
            <Input id="tracking" value={form.tracking_number} onChange={(e) => setForm((f) => ({ ...f, tracking_number: e.target.value }))} />
            {tracking && <a href={tracking} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-4">Kargo durumunu sorgula</a>}
          </div>
        </div>

        {isFullAdmin && (
          <section className="space-y-4 rounded-lg border p-4" aria-label="Gönderim yöntemi">
            <div className="space-y-2">
              <Label>Gönderim Yöntemi</Label>
              <Select value={deliveryMethod} onValueChange={(v) => setDeliveryMethod(v as "geliver" | "own" | "ambar")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="geliver">Standart Kargo / Geliver</SelectItem>
                  <SelectItem value="own">Kendi Dağıtım Ekibimiz</SelectItem>
                  <SelectItem value="ambar">Ambar ile Gönderim</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {deliveryMethod === "own" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="own-plate">Araç Plakası</Label>
                  <Input id="own-plate" value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} placeholder="Örn. 06 ABC 123" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="own-note">Teslimat / Kurye Notu</Label>
                  <Input id="own-note" value={deliveryNote} onChange={(e) => setDeliveryNote(e.target.value)} />
                </div>
              </>
            )}

            {deliveryMethod === "ambar" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="ambar-name">Ambar Adı</Label>
                  <Input id="ambar-name" value={ambarName} onChange={(e) => setAmbarName(e.target.value)} placeholder="Ambar" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ambar-invoice">Ambar Fiş / İrsaliye No</Label>
                  <Input id="ambar-invoice" value={ambarInvoiceNo} onChange={(e) => setAmbarInvoiceNo(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ambar-plate">Araç Plakası</Label>
                  <Input id="ambar-plate" value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} />
                </div>
              </>
            )}

            {deliveryMethod !== "geliver" && (
              <p className="text-xs text-muted-foreground">
                Seçilen yöntemde sipariş durumu otomatik olarak "Kargoda / Dağıtımda" (shipped) olarak kaydedilir; harici kargo API çağrılmaz.
              </p>
            )}
          </section>
        )}

        {isFullAdmin && !order.barcode_url && (
          <section className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-4" aria-label="Canlı kargo barkodu">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                <div>
                  <h3 className="font-semibold">Canlı Kargo Barkodu</h3>
                  <p className="text-xs text-muted-foreground">
                    Kargo ayarlarında seçili sağlayıcı ile gönderi oluşturup takip numarası ve barkodu kaydeder.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="live-carrier" className="text-xs">Taşıyıcı</Label>
                  <Select
                    value={liveCarrier}
                    onValueChange={(v) => setLiveCarrier(normalizePreferredCarrier(v))}
                  >
                    <SelectTrigger id="live-carrier" className="w-56"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PREFERRED_CARRIERS.map((carrier) => (
                        <SelectItem key={carrier.value} value={carrier.value}>{carrier.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  onClick={() => createLiveLabel.mutate()}
                  disabled={createLiveLabel.isPending || order.status === "cancelled" || order.status === "refunded"}
                >
                  {createLiveLabel.isPending ? <Loader2 className="animate-spin" /> : <Package />}
                  Canlı Kargo Barkodu Oluştur
                </Button>
              </div>
            </div>
          </section>
        )}

        {isFullAdmin && deliveryMethod === "geliver" && !order.barcode_url && (
          <section className="space-y-4 rounded-lg border border-primary/25 bg-primary/5 p-4" aria-label="Geliver kargo teklifleri">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                <div>
                  <h3 className="font-semibold">Geliver Kargo Teklifleri</h3>
                  <p className="text-xs text-muted-foreground">Fiyatları görüntüleyip istediğiniz firmayla barkod oluşturun.</p>
                </div>
              </div>
              <Button
                type="button"
                variant={offers ? "outline" : "default"}
                onClick={() => listOffers.mutate()}
                disabled={listOffers.isPending || order.status === "cancelled" || order.status === "refunded"}
              >
                {listOffers.isPending ? <Loader2 className="animate-spin" /> : <Package />}
                {offers ? "Teklifleri Yenile" : "Kargo Tekliflerini Gör"}
              </Button>
            </div>
            {offers && (
              <>
                <ul className="divide-y rounded-lg border bg-background">
                  {offers.map((o) => (
                    <li key={o.offerId}>
                      <label className="flex cursor-pointer flex-wrap items-center gap-3 p-3 text-sm hover:bg-muted/50 has-checked:bg-muted">
                        <input
                          type="radio"
                          name="geliver-offer"
                          className="h-4 w-4 accent-primary"
                          checked={offerId === o.offerId}
                          onChange={() => setOfferId(o.offerId)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{o.carrierName}</span>
                          {o.serviceName && <span className="ml-2 text-xs text-muted-foreground">{o.serviceName}</span>}
                          {o.estimatedDelivery && <span className="ml-2 text-xs text-muted-foreground">· {o.estimatedDelivery}</span>}
                        </span>
                        {o.isCheapest && (
                          <Badge className="gap-1 bg-primary text-primary-foreground hover:bg-primary">
                            <BadgePercent className="h-3 w-3" /> En Uygun
                          </Badge>
                        )}
                        <span className="font-semibold">{formatTRY(o.price)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  onClick={() => acceptOffer.mutate()}
                  disabled={!offerId || acceptOffer.isPending}
                >
                  {acceptOffer.isPending ? <Loader2 className="animate-spin" /> : <Package />}
                  Seçili Kargo ile Barkod Oluştur
                </Button>
              </>
            )}
            <div className="border-t border-primary/20 pt-3">
              <Button
                type="button"
                variant="ghost"
                className="text-xs"
                onClick={() => createGeliverLabel.mutate()}
                disabled={createGeliverLabel.isPending || order.status === "cancelled" || order.status === "refunded"}
              >
                <Package /> Stratejiye göre otomatik oluştur (eski akış)
              </Button>
            </div>
          </section>
        )}

        {isFullAdmin && order.barcode_url && (
          <section className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-4" aria-label="Kargo barkodu">
            <h3 className="flex items-center gap-2 font-semibold"><Package className="h-5 w-5" /> Kargo Barkodu</h3>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Kargo Firması</dt><dd className="font-medium">{order.cargo_company || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Takip Numarası</dt><dd className="font-mono font-medium">{order.tracking_number || "—"}</dd></div>
            </dl>
            <Button asChild type="button" variant="outline">
              <a href={order.barcode_url} target="_blank" rel="noreferrer"><Printer /> Barkod / Etiket Yazdır (PDF)</a>
            </Button>
          </section>
        )}

        <div className="flex flex-wrap justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => printSlip(order, items)}><Printer /> Sipariş Fişi / İrsaliye Yazdır</Button>
            <Button variant="outline" onClick={() => setLabelOpen(true)}><Tag /> Kargo Etiketi</Button>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Kapat</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>Kaydet</Button>
          </div>
        </div>
        <ShippingLabelDialog
          order={{ ...order, cargo_company: form.cargo_company || null, tracking_number: form.tracking_number.trim() || null }}
          open={labelOpen}
          onClose={() => setLabelOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function InvoiceSummaryCard({ order, items }: { order: Order; items: Item[] }) {
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const productIds = useMemo(
    () => Array.from(new Set(items.map((it) => it.product_id).filter((id): id is string => Boolean(id)))),
    [items],
  );
  const variantIds = useMemo(
    () => Array.from(new Set(items.map((it) => it.variant_id).filter((id): id is string => Boolean(id)))),
    [items],
  );

  const { data: invoiceMeta } = useQuery({
    queryKey: ["admin-order-invoice-meta", order.id, productIds, variantIds],
    enabled: productIds.length > 0 || variantIds.length > 0,
    queryFn: async () => {
      const products = new Map<string, { sku: string | null; vatRate: VatRate }>();
      const variants = new Map<string, string>();
      if (productIds.length > 0) {
        const { data } = await supabase
          .from("products")
          .select("id, sku, specifications")
          .in("id", productIds);
        data?.forEach((p) => {
          products.set(p.id, {
            sku: p.sku ?? null,
            vatRate: vatRateFromSpecifications(p.specifications),
          });
        });
      }
      if (variantIds.length > 0) {
        const { data } = await supabase.from("product_variants").select("id, sku").in("id", variantIds);
        data?.forEach((v) => {
          if (v.sku) variants.set(v.id, v.sku);
        });
      }
      return { products, variants };
    },
  });

  const isCorporate = order.invoice_type === "corporate" || Boolean(order.company_name?.trim());
  const customerTitle = isCorporate
    ? order.company_name?.trim() || "-"
    : order.customer_name?.trim() || "-";
  const taxOffice = isCorporate ? order.tax_office?.trim() || "-" : "-";
  const taxNumber = order.tax_number?.trim() || "-";
  const addressText = [order.shipping_address?.trim(), order.city?.trim()].filter(Boolean).join(", ") || "-";
  const paymentText = PAYMENT_METHOD[order.payment_method] ?? order.payment_method ?? "-";

  const resolveSku = (it: Item) =>
    (it.variant_id ? invoiceMeta?.variants.get(it.variant_id) : undefined) ||
    (it.product_id ? invoiceMeta?.products.get(it.product_id)?.sku : undefined) ||
    "-";

  const invoiceLines = useMemo(
    () =>
      items.map((it) => ({
        title: it.title,
        quantity: it.quantity,
        unit_price: Number(it.unit_price) || 0,
        vat_rate:
          (it.product_id ? invoiceMeta?.products.get(it.product_id)?.vatRate : undefined) ??
          DEFAULT_VAT_RATE,
      })),
    [items, invoiceMeta],
  );

  const totalDiscount =
    (Number(order.campaign_discount) || 0) + (Number(order.discount_amount) || 0);
  const breakdown = useMemo(
    () =>
      calculateInvoiceBreakdown(invoiceLines, totalDiscount, Number(order.shipping_amount) || 0),
    [invoiceLines, totalDiscount, order.shipping_amount],
  );

  const totalAmount = Number(order.total_amount) || 0;

  async function copyField(key: string, label: string, val: string) {
    if (!val || val === "-") return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(key);
      toast.success(`${label} kopyalandı`);
      window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast.error("Kopyalanamadı");
    }
  }

  async function copyAllInvoiceInfo() {
    const lines = [
      `FATURA KESİM ÖZETİ (#${order.order_number})`,
      `Tarih: ${formatDate(order.created_at)}`,
      `Fatura Tipi: ${isCorporate ? "Kurumsal" : "Bireysel Müşteri"}`,
      `${isCorporate ? "Firma Unvanı" : "Ad Soyad"}: ${customerTitle}`,
      ...(isCorporate ? [`Vergi Dairesi: ${taxOffice}`] : []),
      `${isCorporate ? "VKN" : "TCKN"}: ${taxNumber}`,
      `Telefon: ${order.customer_phone?.trim() || "-"}`,
      `E-posta: ${order.customer_email?.trim() || "-"}`,
      `Adres: ${addressText}`,
      `Ödeme Yöntemi: ${paymentText}`,
      "",
      "SİPARİŞ KALEMLERİ:",
      ...items.map((it, index) => {
        const line = breakdown.lines[index]!;
        const discountText =
          line.discount > 0 ? ` | İndirim: ${formatTRY(line.discount)}` : "";
        return `- ${it.title}${it.variant_label ? ` (${it.variant_label})` : ""} | SKU: ${resolveSku(it)} | ${it.quantity} Adet x ${formatTRY(line.unitPrice)} | KDV (%${line.vatRate}): ${formatTRY(line.vatAmount)} | Matrah: ${formatTRY(line.netBase)}${discountText} | Toplam: ${formatTRY(line.netGross)}`;
      }),
      "",
      `Ara Toplam: ${formatTRY(Number(order.subtotal) || 0)}`,
      ...(Number(order.campaign_discount) > 0
        ? [`Kampanya İndirimi: -${formatTRY(Number(order.campaign_discount))}`]
        : []),
      ...(Number(order.discount_amount) > 0
        ? [`Kupon İndirimi: -${formatTRY(Number(order.discount_amount))}`]
        : []),
      `Kargo: ${Number(order.shipping_amount) === 0 ? "Ücretsiz" : formatTRY(Number(order.shipping_amount) || 0)}`,
      "",
      "KDV ÖZETİ:",
      ...breakdown.vatGroups.map(
        (group) =>
          `%${group.vatRate} | Matrah: ${formatTRY(group.netBase)} | KDV: ${formatTRY(group.vatAmount)}`,
      ),
      `Toplam KDV: ${formatTRY(breakdown.totals.vatAmount)}`,
      `GENEL TOPLAM: ${formatTRY(totalAmount)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedAll(true);
      toast.success("Fatura bilgileri panoya kopyalandı");
      window.setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      toast.error("Kopyalanamadı");
    }
  }

  return (
    <section className="space-y-4 rounded-lg border bg-muted/15 p-4 text-sm" aria-label="Fatura Kesim Özeti">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">Fatura Kesim Özeti</h3>
          <Badge variant="outline" className="text-[11px]">
            {isCorporate ? "Kurumsal" : "Bireysel Müşteri"}
          </Badge>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={copyAllInvoiceInfo}>
          {copiedAll ? (
            <>
              <Check className="h-3.5 w-3.5 text-green-600" /> Kopyalandı ✓
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" /> Fatura Bilgilerini Kopyala
            </>
          )}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 rounded-md border bg-background p-3">
          <p className="text-xs font-medium text-muted-foreground">
            {isCorporate ? "Firma Unvanı" : "Ad Soyad"}
          </p>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{customerTitle}</span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 shrink-0"
              aria-label={isCorporate ? "Firma Unvanı kopyala" : "Ad Soyad kopyala"}
              disabled={customerTitle === "-"}
              onClick={() => copyField("title", isCorporate ? "Firma Unvanı" : "Ad Soyad", customerTitle)}
            >
              {copiedField === "title" ? (
                <Check className="h-3.5 w-3.5 text-green-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
          {!isCorporate && (
            <p className="text-xs text-muted-foreground">Bireysel Müşteri</p>
          )}
        </div>

        <div className="space-y-1.5 rounded-md border bg-background p-3">
          <p className="text-xs font-medium text-muted-foreground">
            {isCorporate ? "VKN" : "TCKN"}
          </p>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-medium">{taxNumber}</span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 shrink-0"
              aria-label={isCorporate ? "VKN kopyala" : "TCKN kopyala"}
              disabled={taxNumber === "-"}
              onClick={() => copyField("tax", isCorporate ? "VKN" : "TCKN", taxNumber)}
            >
              {copiedField === "tax" ? (
                <Check className="h-3.5 w-3.5 text-green-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
          {isCorporate && (
            <p className="text-xs text-muted-foreground">Vergi Dairesi: {taxOffice}</p>
          )}
        </div>

        <div className="space-y-1 rounded-md border bg-background p-3">
          <p className="text-xs font-medium text-muted-foreground">Müşteri İletişim &amp; Ödeme</p>
          <p>{order.customer_name?.trim() || "-"}</p>
          <p className="text-xs text-muted-foreground">
            {order.customer_phone?.trim() || "-"} · {order.customer_email?.trim() || "-"}
          </p>
          <p className="text-xs text-muted-foreground">Ödeme: {paymentText}</p>
        </div>

        <div className="space-y-1 rounded-md border bg-background p-3">
          <p className="text-xs font-medium text-muted-foreground">Fatura / Teslimat Adresi</p>
          <p className="whitespace-pre-line text-xs leading-relaxed">{addressText}</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ürün Adı</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Adet</TableHead>
              <TableHead className="text-right">Birim Fiyat</TableHead>
              <TableHead className="text-right">KDV</TableHead>
              <TableHead className="text-right">İndirim</TableHead>
              <TableHead className="text-right">Matrah</TableHead>
              <TableHead className="text-right">KDV Tutarı</TableHead>
              <TableHead className="text-right">Toplam</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-xs text-muted-foreground">
                  -
                </TableCell>
              </TableRow>
            ) : (
              items.map((it, index) => {
                const line = breakdown.lines[index]!;
                return (
                  <TableRow key={it.id}>
                    <TableCell className="font-medium">
                      {it.title}
                      {it.variant_label ? (
                        <span className="ml-1 text-xs text-muted-foreground">({it.variant_label})</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {resolveSku(it)}
                    </TableCell>
                    <TableCell className="text-right">{it.quantity}</TableCell>
                    <TableCell className="text-right">{formatTRY(line.unitPrice)}</TableCell>
                    <TableCell className="text-right">%{line.vatRate}</TableCell>
                    <TableCell className="text-right text-sale">
                      {line.discount > 0 ? `-${formatTRY(line.discount)}` : "-"}
                    </TableCell>
                    <TableCell className="text-right">{formatTRY(line.netBase)}</TableCell>
                    <TableCell className="text-right">{formatTRY(line.vatAmount)}</TableCell>
                    <TableCell className="text-right font-medium">{formatTRY(line.netGross)}</TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="ml-auto w-full max-w-xs space-y-1 rounded-md border bg-background p-3 text-xs">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Ara Toplam</span>
          <span>{formatTRY(Number(order.subtotal) || 0)}</span>
        </div>
        {Number(order.campaign_discount) > 0 && (
          <div className="flex justify-between text-sale">
            <span>Kampanya İndirimi</span>
            <span>-{formatTRY(Number(order.campaign_discount))}</span>
          </div>
        )}
        {Number(order.discount_amount) > 0 && (
          <div className="flex justify-between text-sale">
            <span>Kupon İndirimi</span>
            <span>-{formatTRY(Number(order.discount_amount))}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-muted-foreground">Kargo</span>
          <span>{Number(order.shipping_amount) === 0 ? "Ücretsiz" : formatTRY(Number(order.shipping_amount) || 0)}</span>
        </div>
        {breakdown.vatGroups.map((group) => (
          <Fragment key={group.vatRate}>
            <div className="flex justify-between">
              <span className="text-muted-foreground">%{group.vatRate} Matrah</span>
              <span>{formatTRY(group.netBase)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">%{group.vatRate} KDV</span>
              <span>{formatTRY(group.vatAmount)}</span>
            </div>
          </Fragment>
        ))}
        <div className="flex justify-between border-t pt-1.5">
          <span className="text-muted-foreground">Toplam KDV</span>
          <span>{formatTRY(breakdown.totals.vatAmount)}</span>
        </div>
        <div className="flex justify-between border-t pt-1.5 text-sm font-semibold">
          <span>Genel Toplam</span>
          <span>{formatTRY(totalAmount)}</span>
        </div>
      </div>
    </section>
  );
}

function CopyValue({ label, value }: { label: string; value: string | null }) {
  async function copy() {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); toast.success(`${label} kopyalandı`); }
    catch { toast.error("Kopyalanamadı"); }
  }
  return <div className="flex items-center justify-between gap-2 rounded border bg-muted/30 px-3 py-2">
    <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="truncate font-medium">{value || "—"}</p></div>
    <Button type="button" size="icon" variant="ghost" aria-label={`${label} kopyala`} onClick={copy} disabled={!value}><Copy className="h-4 w-4" /></Button>
  </div>;
}

function Totals({ order }: { order: Order }) {
  return (
    <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
      <div className="flex justify-between"><span>Ara toplam</span><span>{formatTRY(Number(order.subtotal))}</span></div>
      {Number(order.campaign_discount) > 0 && <div className="flex justify-between gap-3 text-sale"><span>Kampanya {order.campaign_name && `(${order.campaign_name})`}</span><span>−{formatTRY(Number(order.campaign_discount))}</span></div>}
      {Number(order.discount_amount) > 0 && <div className="flex justify-between text-sale"><span>Kupon {order.coupon_code && `(${order.coupon_code})`}</span><span>−{formatTRY(Number(order.discount_amount))}</span></div>}
      <div className="flex justify-between"><span>Kargo</span><span>{Number(order.shipping_amount) === 0 ? "Ücretsiz" : formatTRY(Number(order.shipping_amount))}</span></div>
      <div className="flex justify-between border-t pt-1 font-semibold"><span>Toplam</span><span>{formatTRY(Number(order.total_amount))}</span></div>
    </div>
  );
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function printSlip(o: Order, items: Item[]) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) { toast.error("Yazdırma penceresi açılamadı (açılır pencere engelli olabilir)"); return; }
  const rows = items.map((it) => `<tr><td>${esc(it.title)}</td><td>${esc(it.variant_label)}</td><td class="r">${it.quantity}</td><td class="r">${esc(formatTRY(Number(it.unit_price)))}</td><td class="r">${esc(formatTRY(Number(it.unit_price) * it.quantity))}</td></tr>`).join("");
  w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(o.order_number)}</title>
<style>body{font-family:system-ui,sans-serif;color:#111;margin:32px;font-size:13px}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}.r{text-align:right}.grid{display:flex;gap:32px;margin-top:16px}.grid div{flex:1}.tot{margin-left:auto;width:260px;margin-top:12px}.tot p{display:flex;justify-content:space-between;margin:3px 0}</style></head><body>
<h1>Sipariş Fişi / İrsaliye</h1><p>${esc(o.order_number)} · ${esc(formatDate(o.created_at))}</p>
<div class="grid"><div><b>Alıcı</b><br>${esc(o.customer_name)}<br>${esc(o.customer_phone)}<br>${esc(o.customer_email)}</div>
<div><b>Teslimat adresi</b><br>${esc(o.shipping_address)}<br>${esc(o.city)}</div>
<div><b>Fatura</b><br>${o.invoice_type === "corporate" ? `Kurumsal<br>${esc(o.company_name)}<br>${esc(o.tax_office)} · ${esc(o.tax_number)}` : `Bireysel${o.tax_number ? `<br>TCKN: ${esc(o.tax_number)}` : ""}`}</div>
<div><b>Ödeme</b><br>${esc(PAYMENT_METHOD[o.payment_method] ?? o.payment_method)}<br>${o.cargo_company ? `<b>Kargo</b><br>${esc(o.cargo_company)} ${esc(o.tracking_number)}` : ""}</div></div>
<table><thead><tr><th>Ürün</th><th>Varyant</th><th class="r">Adet</th><th class="r">Birim</th><th class="r">Toplam</th></tr></thead><tbody>${rows}</tbody></table>
<div class="tot"><p><span>Ara toplam</span><span>${esc(formatTRY(Number(o.subtotal)))}</span></p>${Number(o.campaign_discount) > 0 ? `<p><span>Kampanya</span><span>−${esc(formatTRY(Number(o.campaign_discount)))}</span></p>` : ""}${Number(o.discount_amount) > 0 ? `<p><span>Kupon</span><span>−${esc(formatTRY(Number(o.discount_amount)))}</span></p>` : ""}<p><span>Kargo</span><span>${esc(formatTRY(Number(o.shipping_amount)))}</span></p><p><b>Toplam</b><b>${esc(formatTRY(Number(o.total_amount)))}</b></p></div>
${o.note ? `<p>Not: ${esc(o.note)}</p>` : ""}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}
