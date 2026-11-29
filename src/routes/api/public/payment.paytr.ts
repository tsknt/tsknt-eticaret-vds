import { createFileRoute } from "@tanstack/react-router";
import { paytrCallbackHash, safeEqual, toKurus } from "@/lib/payments/signing";
import { missingCredentials } from "@/lib/payments/credentials";

// PayTR server-to-server notification ("Bildirim URL"). Must answer plain "OK".
export const Route = createFileRoute("/api/public/payment/paytr")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getProviderCredentials } = await import("@/lib/payments/credentials.server");
        const creds = await getProviderCredentials("paytr");
        if (missingCredentials("paytr", creds).length) return new Response("not configured", { status: 500 });
        const f = await request.formData();
        const oid = String(f.get("merchant_oid") ?? f.get("callback_id") ?? ""), status = String(f.get("status") ?? ""), total = String(f.get("total_amount") ?? ""), hash = String(f.get("hash") ?? "");
        if (!safeEqual(hash, await paytrCallbackHash(oid, status, total, creds.merchantKey, creds.merchantSalt))) return new Response("bad hash", { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { finalizeOrder } = await import("@/lib/payments/finalize.server");
        const { data: o } = await supabaseAdmin.from("orders").select("id,total_amount,payment_status").eq("payment_token", oid).maybeSingle();
        if (o && o.payment_status === "pending") {
          // total_amount may include installment interest, so it can exceed the order total
          const ok = status === "success" && Number(total) >= toKurus(Number(o.total_amount));
          await finalizeOrder(o.id, ok);
        }
        return new Response("OK", { headers: { "content-type": "text/plain" } });
      },
    },
  },
});
