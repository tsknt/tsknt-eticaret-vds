import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, PackageSearch, Truck } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { CargoTrackingLink, StatusBadge } from "@/components/account/AccountTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cancelCustomerOrder, trackGuestOrder, type TrackedOrder } from "@/lib/order-tracking.functions";
import { isOrderCancellable } from "@/lib/order-cancellation";
import { formatDate, formatTRY } from "@/lib/format";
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
import { toast } from "sonner";

const STEPS = [
  ["pending", "Alındı"],
  ["processing", "Hazırlanıyor"],
  ["shipped", "Kargolandı"],
  ["delivered", "Teslim Edildi"],
] as const;
const stepIndex = (s: string) =>
  ({ pending: 0, confirmed: 0, processing: 1, shipped: 2, delivered: 3 }) as Record<string, number>[s] ??
  -1;

type Search = { order?: string; email?: string };

export const Route = createFileRoute("/siparis-takip")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
      meta: [
        { title: `Sipariş Takip | ${s}` },
        {
          name: "description",
          content:
            "Sipariş numaranız ve e-posta adresinizle sipariş durumunuzu ve kargo takip bilgilerinizi sorgulayın.",
        },
        { property: "og:title", content: `Sipariş Takip | ${s}` },
        {
          property: "og:description",
          content: "Sipariş numaranız ve e-posta adresinizle siparişinizin durumunu sorgulayın.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["order"] === "string" && s["order"] ? { order: s["order"].slice(0, 50) } : {}),
    ...(typeof s["email"] === "string" && s["email"] ? { email: s["email"].slice(0, 200) } : {}),
  }),
  component: GuestTrackingPage,
});

function GuestCancelButton({
  orderNumber,
  email,
  onCancelled,
}: {
  orderNumber: string;
  email: string;
  onCancelled: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      const res = await cancelCustomerOrder({ data: { orderNumber, email } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${orderNumber} numaralı siparişiniz iptal edildi`);
      onCancelled();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sipariş iptal edilemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="text-destructive hover:text-destructive">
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

function GuestTrackingPage() {
  const { order, email } = Route.useSearch();
  const [no, setNo] = useState(order ?? "");
  const [mail, setMail] = useState(email ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TrackedOrder | null | "none">(null);

  async function run(orderNumber: string, mailAddress: string) {
    setBusy(true);
    try {
      const data = await trackGuestOrder({
        data: { orderNumber, email: mailAddress },
      });
      setResult(data ?? "none");
    } catch {
      setResult("none");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void run(no, mail);
  }

  // ?order=...&email=... ile gelen bağlantılar otomatik sorgulanır.
  useEffect(() => {
    if (order && email) void run(order, email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, email]);

  const idx = result && result !== "none" ? stepIndex(result.status) : -1;

  return (
    <StoreLayout>
      <div className="container-store max-w-3xl py-14">
        <div className="mb-10 text-center">
          <PackageSearch className="mx-auto mb-4 h-12 w-12" strokeWidth={1.2} />
          <h1 className="text-4xl font-semibold">Sipariş Takip</h1>
          <p className="mt-2 text-muted-foreground">
            Sipariş numaranızı ve siparişte kullandığınız e-posta adresini girin.
          </p>
        </div>
        <form
          onSubmit={submit}
          className="grid gap-4 rounded-theme border p-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="no">Sipariş numarası</Label>
            <Input
              id="no"
              required
              value={no}
              onChange={(e) => setNo(e.target.value.toUpperCase())}
              placeholder="SP-…"
              className="h-12"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em">E-posta adresi</Label>
            <Input
              id="em"
              type="email"
              required
              value={mail}
              onChange={(e) => setMail(e.target.value)}
              className="h-12"
            />
          </div>
          <Button type="submit" disabled={busy} className="h-12 px-8">
            {busy && <Loader2 className="animate-spin" />} Sorgula
          </Button>
        </form>

        {result === "none" && (
          <p className="mt-8 rounded-theme border border-destructive/30 bg-destructive/10 p-4 text-center text-sm text-destructive">
            Bu bilgilerle eşleşen bir sipariş bulunamadı. Lütfen numarayı ve e-postayı kontrol
            edin.
          </p>
        )}
        {result && result !== "none" && (
          <div className="mt-8 space-y-6 rounded-theme border p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{result.order_number}</p>
                <p className="text-xs text-muted-foreground">{formatDate(result.created_at)}</p>
              </div>
              <StatusBadge status={result.status} />
            </div>
            {idx >= 0 && (
              <ol className="grid grid-cols-4 gap-2">
                {STEPS.map(([k, label], i) => (
                  <li key={k} className="text-center text-xs">
                    <div
                      className={`mb-2 h-1.5 rounded-full ${i <= idx ? "bg-primary" : "bg-muted"}`}
                    />
                    <span className={i <= idx ? "font-semibold" : "text-muted-foreground"}>
                      {i <= idx && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />}
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex items-center gap-3 rounded-theme bg-muted p-4 text-sm">
              <Truck className="h-5 w-5 shrink-0" />
              {result.tracking_number ? (
                <span className="flex flex-wrap items-center gap-x-2">
                  <strong>{result.cargo_company}</strong> · Takip no:{" "}
                  <span className="font-mono">{result.tracking_number}</span>
                  <CargoTrackingLink
                    cargoCompany={result.cargo_company}
                    trackingNumber={result.tracking_number}
                  />
                </span>
              ) : (
                <span className="text-muted-foreground">
                  Kargo bilgisi, siparişiniz kargoya verildiğinde burada görünecek.
                </span>
              )}
            </div>
            <ul className="divide-y">
              {result.items.map((i, n) => (
                <li key={n} className="flex items-center gap-3 py-3 text-sm">
                  {i.image_url && (
                    <img src={i.image_url} alt="" className="h-14 w-11 rounded object-cover" />
                  )}
                  <span className="flex-1">
                    {i.title}
                    {i.variant_label && (
                      <span className="text-muted-foreground"> · {i.variant_label}</span>
                    )}
                  </span>
                  <span>× {i.quantity}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t pt-3 font-semibold">
              <span>Toplam</span>
              <span>{formatTRY(Number(result.total_amount))}</span>
            </div>
            {isOrderCancellable(result.status) && (
              <div className="border-t pt-4 text-center">
                <GuestCancelButton
                  orderNumber={result.order_number}
                  email={mail}
                  onCancelled={() => setResult({ ...result, status: "cancelled" })}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  Yalnızca kargoya verilmemiş siparişler iptal edilebilir.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </StoreLayout>
  );
}
