import { createFileRoute } from "@tanstack/react-router";
import { iyzicoAuth } from "@/lib/payments/signing";
import { missingCredentials } from "@/lib/payments/credentials";

// iyzico posts the customer's browser here with a token; the result is verified by asking iyzico directly.
export const Route = createFileRoute("/api/public/payment/iyzico")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const fail = Response.redirect(`${origin}/checkout?payment_error=true`, 303);
        const token = String((await request.formData()).get("token") ?? "");
        if (!token || token.length > 200) return fail;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { finalizeOrder, iyzicoBase } = await import("@/lib/payments/finalize.server");
        const { getProviderCredentials } = await import("@/lib/payments/credentials.server");
        const { data: o } = await supabaseAdmin.from("orders").select("id,order_number,total_amount,payment_status").eq("payment_token", token).maybeSingle();
        if (!o) return fail;
        const creds = await getProviderCredentials("iyzico");
        if (missingCredentials("iyzico", creds).length) return fail;
        const path = "/payment/iyzipos/checkoutform/auth/ecom/detail";
        const body = JSON.stringify({ locale: "tr", token });
        const rnd = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
        const res = await fetch(iyzicoBase(creds.isTestMode) + path, { method: "POST", headers: { "content-type": "application/json", authorization: await iyzicoAuth(creds.merchantId, creds.merchantKey, path, body, rnd), "x-iyzi-rnd": rnd }, body });
        const j = (await res.json().catch(() => ({}))) as { status?: string; paymentStatus?: string; basketId?: string; paidPrice?: number };
        const ok = j.status === "success" && j.paymentStatus === "SUCCESS" && j.basketId === o.id && Number(j.paidPrice) >= Number(o.total_amount) - 0.01;
        if (o.payment_status === "pending") await finalizeOrder(o.id, ok);
        else if (o.payment_status !== "paid") return fail;
        return ok || o.payment_status === "paid" ? Response.redirect(`${origin}/order-success?order_no=${encodeURIComponent(o.order_number)}`, 303) : fail;
      },
    },
  },
});
