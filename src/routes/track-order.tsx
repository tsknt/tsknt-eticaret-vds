import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, PackageSearch, Truck } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { CargoTrackingLink, StatusBadge } from "@/components/account/AccountTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatTRY } from "@/lib/format";

type Tracked = {
  order_number: string; status: string; payment_status: string; cargo_company: string | null; tracking_number: string | null;
  created_at: string; updated_at: string; total_amount: number; city: string | null;
  items: { title: string; variant_label: string | null; quantity: number; image_url: string | null }[];
};
const STEPS = [["pending", "Alındı"], ["processing", "Hazırlanıyor"], ["shipped", "Kargolandı"], ["delivered", "Teslim Edildi"]] as const;
const stepIndex = (s: string) => ({ pending: 0, confirmed: 0, processing: 1, shipped: 2, delivered: 3 } as Record<string, number>)[s] ?? -1;

export const Route = createFileRoute("/track-order")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Sipariş & Kargo Takibi | ${s}` },
      { name: "description", content: "Sipariş numaranız ve e-posta adresinizle siparişinizin durumunu ve kargo takip numarasını sorgulayın." },
      { property: "og:title", content: `Sipariş & Kargo Takibi | ${s}` },
      { property: "og:description", content: "Sipariş numaranız ve e-posta adresinizle siparişinizin durumunu sorgulayın." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    };
  },
  component: TrackOrderPage,
});

function TrackOrderPage() {
  const [no, setNo] = useState(""); const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Tracked | null | "none">(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const { data, error } = await supabase.rpc("track_order", { _order_number: no, _email: email });
    setBusy(false);
    setResult(error || !data ? "none" : (data as unknown as Tracked));
  }
  const idx = result && result !== "none" ? stepIndex(result.status) : -1;

  return (
    <StoreLayout>
      <div className="container-store max-w-3xl py-14">
        <div className="mb-10 text-center">
          <PackageSearch className="mx-auto mb-4 h-12 w-12" strokeWidth={1.2} />
          <h1 className="text-4xl font-semibold">Sipariş Takibi</h1>
          <p className="mt-2 text-muted-foreground">Sipariş numaranızı ve siparişte kullandığınız e-posta adresini girin.</p>
        </div>
        <form onSubmit={submit} className="grid gap-4 rounded-theme border p-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-1.5"><Label htmlFor="no">Sipariş numarası</Label><Input id="no" required value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="SP-…" className="h-12" /></div>
          <div className="space-y-1.5"><Label htmlFor="em">E-posta adresi</Label><Input id="em" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" /></div>
          <Button type="submit" disabled={busy} className="h-12 px-8">{busy ? "Sorgulanıyor…" : "Sorgula"}</Button>
        </form>

        {result === "none" && <p className="mt-8 rounded-theme border border-destructive/30 bg-destructive/10 p-4 text-center text-sm text-destructive">Bu bilgilerle eşleşen bir sipariş bulunamadı. Lütfen numarayı ve e-postayı kontrol edin.</p>}
        {result && result !== "none" && (
          <div className="mt-8 space-y-6 rounded-theme border p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-lg font-semibold">{result.order_number}</p><p className="text-xs text-muted-foreground">{formatDate(result.created_at)}</p></div>
              <StatusBadge status={result.status} />
            </div>
            {idx >= 0 && (
              <ol className="grid grid-cols-4 gap-2">
                {STEPS.map(([k, label], i) => (
                  <li key={k} className="text-center text-xs">
                    <div className={`mb-2 h-1.5 rounded-full ${i <= idx ? "bg-primary" : "bg-muted"}`} />
                    <span className={i <= idx ? "font-semibold" : "text-muted-foreground"}>{i <= idx && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />}{label}</span>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex items-center gap-3 rounded-theme bg-muted p-4 text-sm">
              <Truck className="h-5 w-5 shrink-0" />
              {result.tracking_number
                ? <span className="flex flex-wrap items-center gap-x-2"><strong>{result.cargo_company}</strong> · Takip no: <span className="font-mono">{result.tracking_number}</span>
                  <CargoTrackingLink cargoCompany={result.cargo_company} trackingNumber={result.tracking_number} /></span>
                : <span className="text-muted-foreground">Kargo bilgisi, siparişiniz kargoya verildiğinde burada görünecek.</span>}
            </div>
            <ul className="divide-y">
              {result.items.map((i, n) => (
                <li key={n} className="flex items-center gap-3 py-3 text-sm">
                  {i.image_url && <img src={i.image_url} alt="" className="h-14 w-11 rounded object-cover" />}
                  <span className="flex-1">{i.title}{i.variant_label && <span className="text-muted-foreground"> · {i.variant_label}</span>}</span>
                  <span>× {i.quantity}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t pt-3 font-semibold"><span>Toplam</span><span>{formatTRY(Number(result.total_amount))}</span></div>
          </div>
        )}
      </div>
    </StoreLayout>
  );
}
