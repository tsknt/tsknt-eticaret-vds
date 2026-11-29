import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

export type PaymentSessionResult =
  | { provider: "iyzico"; token: string; checkoutFormContent: string | null; paymentPageUrl: string }
  | { provider: "paytr"; token: string; iframeUrl: string }
  | { provider: "paytr_link"; paymentUrl: string };

/** Starts a 3D Secure session for a freshly placed card order. Amount and buyer come from the database, never the browser. */
export const createPaymentSession = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<PaymentSessionResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { finalizeOrder } = await import("@/lib/payments/finalize.server");
    const { data: o } = await supabaseAdmin.from("orders").select("*, order_items(title,unit_price,quantity)").eq("id", data.orderId).maybeSingle();
    if (!o || o.payment_method !== "card" || o.payment_status !== "pending") throw new Error("Bu sipariş için ödeme başlatılamaz");
    if (Date.now() - new Date(o.created_at).getTime() > 30 * 60_000) throw new Error("Ödeme süresi doldu");
    const { data: s } = await supabaseAdmin.from("store_settings").select("payment_provider, theme_config").limit(1).maybeSingle();
    const req = getRequest();
    const origin = new URL(req.url).origin;
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
    try {
      const provider = s?.payment_provider === "iyzico" && o.payment_provider === "iyzico" ? "iyzico" : s?.payment_provider === "paytr" && o.payment_provider === "paytr" ? "paytr" : null;
      if (provider === "iyzico") {
        const { createIyzicoCheckoutForm } = await import("@/lib/payment-gateway.server");
        return await createIyzicoCheckoutForm(o.id, origin, ip);
      }
      if (provider === "paytr") {
        const theme = (s?.theme_config ?? {}) as Record<string, unknown>;
        const apiMode = theme["paytr_api_mode"] as string;
        if (apiMode === "link_api") {
          const { createPaytrLink } = await import("@/lib/payment-gateway.server");
          return await createPaytrLink(o.id, origin);
        } else {
          const { createPaytrIframeToken } = await import("@/lib/payment-gateway.server");
          return await createPaytrIframeToken(o.id, origin, ip);
        }
      }
      throw new Error("Kartla ödeme şu anda kapalı");
    } catch (e) {
      await finalizeOrder(o.id, false); // release stock so the customer can retry
      throw e;
    }
  });
