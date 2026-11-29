import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { CheckCircle2 } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { trackPurchase } from "@/lib/analytics";
import { sendMetaCapiPurchaseByOrderNumber } from "@/lib/analytics.functions";

export const Route = createFileRoute("/order-success")({
  validateSearch: (s: Record<string, unknown>): { order_no?: string } => (typeof s["order_no"] === "string" ? { order_no: s["order_no"].slice(0, 40) } : {}),
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Ödemeniz Alındı | ${s}` },
      { name: "description", content: "Kartla ödemeniz tamamlandı, siparişiniz hazırlanıyor." },
      { property: "og:title", content: `Ödemeniz Alındı | ${s}` },
      { property: "og:description", content: "Kartla ödemeniz tamamlandı, siparişiniz hazırlanıyor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    };
  },
  component: OrderSuccess,
});

function OrderSuccess() {
  const { order_no } = Route.useSearch();
  const { clear } = useCart();
  useEffect(() => {
    if (order_no) clear();
  }, [order_no]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!order_no) return;
    sendMetaCapiPurchaseByOrderNumber({ data: { orderNumber: order_no } })
      .then((res) => {
        if (!res.ok) {
          console.error("[analytics] CAPI purchase failed:", res.error);
          return;
        }
        trackPurchase({
          transactionId: order_no,
          value: res.value,
          currency: res.currency,
          items: res.items,
        }, res.eventId);
      })
      .catch((err: Error) => console.error("[analytics] purchase report failed:", err.message));
  }, [order_no]);
  return (
    <StoreLayout>
      <div className="container-store flex flex-col items-center py-28 text-center">
        <CheckCircle2 className="h-16 w-16 text-success" strokeWidth={1.2} />
        <h1 className="mt-6 text-3xl font-semibold">Ödemeniz alındı, teşekkürler!</h1>
        {order_no && <p className="mt-3 text-muted-foreground">Sipariş numaranız <b className="text-foreground">{order_no}</b></p>}
        <p className="mt-2 text-sm text-muted-foreground">Sipariş durumunu e-posta adresinizle Sipariş Takibi sayfasından izleyebilirsiniz.</p>
        <div className="mt-8 flex gap-3">
          <Button asChild className="h-12 rounded-none px-8 uppercase tracking-wider"><Link to="/shop">Alışverişe devam et</Link></Button>
          <Button asChild variant="outline" className="h-12 rounded-none px-8 uppercase tracking-wider"><Link to="/track-order">Sipariş Takibi</Link></Button>
        </div>
      </div>
    </StoreLayout>
  );
}
