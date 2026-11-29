import { createFileRoute } from "@tanstack/react-router";
import { handleGeliverWebhook } from "@/lib/geliver-webhook";

/** Geliver server-to-server webhook for shipment status updates. */
export const Route = createFileRoute("/api/public/webhooks/geliver")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["GELIVER_WEBHOOK_SECRET"];
        if (!secret) {
          console.error("[geliver-webhook] GELIVER_WEBHOOK_SECRET is not configured");
          return new Response("webhook secret not configured", { status: 401, headers: { "content-type": "text/plain" } });
        }
        const signature = request.headers.get("x-geliver-signature") ?? "";
        if (signature !== secret) {
          return new Response("unauthorized", { status: 401, headers: { "content-type": "text/plain" } });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return new Response("invalid json", { status: 400, headers: { "content-type": "text/plain" } });
        }

        const handled = handleGeliverWebhook(body);
        if (!handled.ok) {
          return new Response(handled.error, { status: 400, headers: { "content-type": "text/plain" } });
        }

        const result = handled.result;
        if (result.action === "ignored") {
          return new Response("ignored", { status: 200, headers: { "content-type": "text/plain" } });
        }
        if (result.action === "error") {
          return new Response(result.error, { status: 400, headers: { "content-type": "text/plain" } });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const trackingNumber = (body as { trackingNumber?: string }).trackingNumber;
        if (!trackingNumber) {
          return new Response("missing trackingNumber", { status: 400, headers: { "content-type": "text/plain" } });
        }

        const { data: order } = await supabaseAdmin
          .from("orders")
          .select("id, status")
          .eq("tracking_number", trackingNumber)
          .maybeSingle();

        if (!order) {
          return new Response("order not found", { status: 404, headers: { "content-type": "text/plain" } });
        }

        if (order.status === result.status) {
          return new Response("no change", { status: 200, headers: { "content-type": "text/plain" } });
        }

        const { error } = await supabaseAdmin
          .from("orders")
          .update({ status: result.status })
          .eq("id", order.id);

        if (error) {
          console.error("[geliver-webhook] order update failed:", error);
          return new Response("update failed", { status: 500, headers: { "content-type": "text/plain" } });
        }

        return new Response("OK", { status: 200, headers: { "content-type": "text/plain" } });
      },
    },
  },
});
