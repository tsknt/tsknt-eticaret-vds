import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { buildMetaCapiPurchasePayload, generateEventId, type AnalyticsPurchase } from "@/lib/analytics";

const orderNumberSchema = z.object({ orderNumber: z.string().min(1) });

const purchaseSchema = z.object({
  transactionId: z.string().min(1),
  value: z.number().nonnegative(),
  currency: z.string().min(1).default("TRY"),
  tax: z.number().nonnegative().optional(),
  shipping: z.number().nonnegative().optional(),
  items: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    category: z.string().nullable().optional(),
    price: z.number().nonnegative(),
    currency: z.string().optional(),
    quantity: z.number().int().positive(),
  })),
  customer: z.object({
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    country: z.string().optional().default("TR"),
  }).nullable().optional(),
  eventId: z.string().min(1),
});

/** Server-side Meta Conversions API Purchase event. */
export const sendMetaCapiPurchase = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => purchaseSchema.parse(d))
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings, error } = await supabaseAdmin
      .from("store_settings")
      .select("meta_pixel_id, meta_capi_access_token, meta_test_event_code")
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    const pixelId = settings?.meta_pixel_id?.trim();
    const accessToken = settings?.meta_capi_access_token?.trim();
    if (!pixelId || !accessToken) return { ok: false, error: "Meta CAPI not configured" };

    const purchase: AnalyticsPurchase = {
      transactionId: data.transactionId,
      value: data.value,
      currency: data.currency,
      tax: data.tax,
      shipping: data.shipping,
      items: data.items,
      customer: data.customer,
    };

    const req = getRequest();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
    const userAgent = req.headers.get("user-agent") ?? undefined;
    const cookieHeader = req.headers.get("cookie") ?? "";
    const fbc = cookieHeader.match(/_fbc=([^;]+)/)?.[1];
    const fbp = cookieHeader.match(/_fbp=([^;]+)/)?.[1];
    const origin = new URL(req.url).origin;

    const { url, payload } = await buildMetaCapiPurchasePayload(purchase, {
      eventId: data.eventId,
      pixelId,
      testEventCode: settings?.meta_test_event_code,
      clientIpAddress: ip,
      clientUserAgent: userAgent,
      eventSourceUrl: `${origin}/order-success?order_no=${encodeURIComponent(data.transactionId)}`,
      fbc,
      fbp,
    });

    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[meta-capi] request failed:", res.status, text);
      return { ok: false, error: `Meta CAPI request failed (${res.status})` };
    }
    return { ok: true };
  });

/** Looks up a placed order by order number and sends a Meta CAPI Purchase event server-side.
 * Returns the event_id and purchase data so the browser can fire the matching Pixel event. */
export const sendMetaCapiPurchaseByOrderNumber = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => orderNumberSchema.parse(d))
  .handler(async ({ data }): Promise<
    | { ok: true; eventId: string; value: number; currency: string; items: AnalyticsPurchase["items"] }
    | { ok: false; error: string }
  > => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings, error: settingsError } = await supabaseAdmin
      .from("store_settings")
      .select("meta_pixel_id, meta_capi_access_token, meta_test_event_code")
      .limit(1)
      .maybeSingle();
    if (settingsError) throw settingsError;
    const pixelId = settings?.meta_pixel_id?.trim();
    const accessToken = settings?.meta_capi_access_token?.trim();
    if (!pixelId || !accessToken) return { ok: false, error: "Meta CAPI not configured" };

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("order_number, total_amount, shipping_amount, customer_email, customer_phone, customer_name, city, order_items(id, title, unit_price, quantity)")
      .eq("order_number", data.orderNumber)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return { ok: false, error: "Order not found" };

    const items: AnalyticsPurchase["items"] = (order.order_items as { title: string; unit_price: number; quantity: number }[]).map((it) => ({
      id: it.title,
      name: it.title,
      price: Number(it.unit_price),
      quantity: it.quantity,
    }));

    const names = order.customer_name?.trim().split(/\s+/) ?? [];
    const firstName = names.slice(0, -1).join(" ") || names[0] || null;
    const lastName = names.length > 1 ? names[names.length - 1]! : null;

    const purchase: AnalyticsPurchase = {
      transactionId: order.order_number,
      value: Number(order.total_amount),
      currency: "TRY",
      shipping: Number(order.shipping_amount),
      items,
      customer: {
        email: order.customer_email,
        phone: order.customer_phone,
        firstName,
        lastName,
        city: order.city,
        country: "TR",
      },
    };

    const eventId = generateEventId("purchase", order.order_number);

    const req = getRequest();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
    const userAgent = req.headers.get("user-agent") ?? undefined;
    const cookieHeader = req.headers.get("cookie") ?? "";
    const fbc = cookieHeader.match(/_fbc=([^;]+)/)?.[1];
    const fbp = cookieHeader.match(/_fbp=([^;]+)/)?.[1];
    const origin = new URL(req.url).origin;

    const { url, payload } = await buildMetaCapiPurchasePayload(purchase, {
      eventId,
      pixelId,
      testEventCode: settings?.meta_test_event_code,
      clientIpAddress: ip,
      clientUserAgent: userAgent,
      eventSourceUrl: `${origin}/order-success?order_no=${encodeURIComponent(order.order_number)}`,
      fbc,
      fbp,
    });

    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[meta-capi] request failed:", res.status, text);
      return { ok: false, error: `Meta CAPI request failed (${res.status})` };
    }
    return { ok: true, eventId, value: purchase.value, currency: purchase.currency, items };
  });
