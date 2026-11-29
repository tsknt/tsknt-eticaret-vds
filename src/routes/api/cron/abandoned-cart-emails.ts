import { createFileRoute } from "@tanstack/react-router";
import { parseAbandonedCartItems } from "@/lib/abandoned-cart";
import { sendAbandonedCartEmail } from "@/lib/email.functions";

/** Cron endpoint: sends abandoned-cart reminder emails to recent abandoned carts.
 * Call with POST and Authorization: Bearer $LOVABLE_CRON_SECRET
 */
export const Route = createFileRoute("/api/cron/abandoned-cart-emails")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const authError = await authenticateCronRequest(request);
        if (authError) return authError;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: settings } = await supabaseAdmin.from("store_settings").select("marketing_from_address").limit(1).maybeSingle();
        if (!settings?.marketing_from_address) {
          return new Response("marketing_from_address not configured", { status: 400, headers: { "content-type": "text/plain" } });
        }

        const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: carts, error } = await supabaseAdmin
          .from("abandoned_carts")
          .select("id, customer_email, customer_name, cart_items, cart_total, session_id")
          .eq("status", "abandoned")
          .lt("created_at", cutoff)
          .order("created_at", { ascending: false })
          .limit(100);
        if (error) throw error;

        const origin = new URL(request.url).origin;
        let sent = 0;
        let failed = 0;

        for (const cart of carts ?? []) {
          if (!cart.customer_email) continue;
          const items = parseAbandonedCartItems(cart.cart_items).slice(0, 5).map((it) => ({
            title: it.title,
            price: it.unit_price,
            quantity: it.quantity,
            url: `${origin}/product/${it.product_id}`,
            image: it.image_url,
          }));
          if (!items.length) continue;

          const result = await sendAbandonedCartEmail({
            data: {
              email: cart.customer_email,
              name: cart.customer_name ?? undefined,
              items,
              unsubscribeUrl: `${origin}/unsubscribe?session=${cart.session_id}`,
              checkoutUrl: `${origin}/checkout`,
            },
          });

          if (result.ok) {
            sent++;
            await supabaseAdmin.from("abandoned_carts").update({ status: "recovered" }).eq("id", cart.id);
          } else {
            failed++;
          }
        }

        return new Response(`sent:${sent} failed:${failed}`, { status: 200, headers: { "content-type": "text/plain" } });
      },
    },
  },
});
