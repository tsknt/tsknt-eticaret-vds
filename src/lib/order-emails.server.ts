import type { EmailSendResult } from "@/lib/email";
import {
  formatTRY,
  itemsTable,
  normalizeEmailTemplates,
  renderEmailTemplate,
  sampleTemplateValues,
  type EmailTemplateKey,
  type EmailTemplateValues,
} from "@/lib/email-templates";

export type LifecycleSendResult = EmailSendResult | { ok: true; skipped: true };

const FAILED = (error: string): EmailSendResult => ({ ok: false, error });

const LIFECYCLE_TEMPLATE_KEYS: Record<string, EmailTemplateKey> = {
  order_confirmation_customer: "order_confirmed",
  shipment_notification: "order_shipped",
  order_cancelled_customer: "order_cancelled",
  order_delivered_customer: "order_delivered",
};

/** Absolute origin for links inside emails (env-driven, safe on Cloudflare Workers). */
function storeOrigin(): string {
  const value = process.env["PUBLIC_SITE_URL"] || process.env["SITE_URL"] || "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : "";
  } catch {
    return "";
  }
}

/** One-click order tracking link: /siparis-takip?order=...&email=... */
export function orderTrackingUrl(orderNumber: string, email: string): string {
  const path = `/siparis-takip?order=${encodeURIComponent(orderNumber)}&email=${encodeURIComponent(email)}`;
  const origin = storeOrigin();
  return origin ? `${origin}${path}` : path;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapEmail(title: string, body: string, storeName: string): string {
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; padding: 0; background: #f5f5f5; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; }
    .wrapper { max-width: 600px; margin: 24px auto; background: #fff; border-radius: 8px; overflow: hidden; border: 1px solid #e5e5e5; }
    .header { background: #111; color: #fff; padding: 24px; text-align: center; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 600; }
    .content { padding: 28px; }
    .content h2 { margin-top: 0; font-size: 18px; }
    .content p { line-height: 1.6; margin: 12px 0; }
    .button { display: inline-block; padding: 12px 24px; background: #111; color: #fff; text-decoration: none; border-radius: 4px; margin: 12px 0; }
    .footer { padding: 20px 28px; background: #fafafa; font-size: 12px; color: #666; text-align: center; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>${escapeHtml(storeName)}</h1></div>
    <div class="content"><h2>${escapeHtml(title)}</h2>${body}</div>
    <div class="footer">Bu e-posta ${escapeHtml(storeName)} tarafından gönderilmiştir.</div>
  </div>
</body>
</html>`;
}

export type OrderStatusNotification = {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  status: "cancelled" | "delivered";
  reason?: string | null;
  storeName: string;
};

/** Builds the subject and HTML body for order status change notifications. */
export function orderStatusEmail(input: OrderStatusNotification): { subject: string; html: string } {
  const trackUrl = orderTrackingUrl(input.orderNumber, input.customerEmail);
  const greeting = `<p>Merhaba ${escapeHtml(input.customerName || "değerli müşterimiz")},</p>`;
  const link = `<a class="button" href="${escapeHtml(trackUrl)}">Siparişimi Görüntüle</a>`;

  if (input.status === "cancelled") {
    const reason = input.reason?.trim()
      ? `<p><strong>İptal nedeni:</strong> ${escapeHtml(input.reason.trim())}</p>`
      : "";
    return {
      subject: `Siparişiniz iptal edildi — #${input.orderNumber}`,
      html: wrapEmail(
        "Siparişiniz İptal Edildi",
        `${greeting}<p><strong>#${escapeHtml(input.orderNumber)}</strong> numaralı siparişiniz iptal edildi.</p>${reason}<p>Ödemeniz iade edilmişse bankanıza yansıması birkaç iş günü sürebilir. Siparişinizin durumunu aşağıdan görüntüleyebilirsiniz.</p>${link}`,
        input.storeName,
      ),
    };
  }

  return {
    subject: `Siparişiniz teslim edildi — #${input.orderNumber}`,
    html: wrapEmail(
      "Siparişiniz Teslim Edildi",
      `${greeting}<p><strong>#${escapeHtml(input.orderNumber)}</strong> numaralı siparişiniz teslim edildi. Bizi tercih ettiğiniz için teşekkür ederiz!</p><p>Geri bildiriminiz bizim için çok değerli. Sipariş detaylarınızı aşağıdan görüntüleyebilirsiniz.</p>${link}`,
      input.storeName,
    ),
  };
}

/**
 * Non-blocking, fail-safe lifecycle notification. Missing email config or any
 * transport error is logged on the server but never breaks checkout, shipment
 * creation or order status changes.
 */
export async function notifyLifecycleEmail(
  label: string,
  send: () => Promise<LifecycleSendResult>,
): Promise<void> {
  try {
    const result = await send();
    if (!result.ok) {
      console.error(`[email] ${label} failed:`, result.error);
    }
  } catch (error) {
    console.error(
      `[email] ${label} failed:`,
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** Reads the store name without throwing; used by lifecycle notification callers. */
export async function safeStoreName(): Promise<string> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("store_settings")
      .select("store_name")
      .limit(1)
      .maybeSingle();
    return data?.store_name?.trim() || "Mağaza";
  } catch (error) {
    console.error(
      "[email] store name lookup failed:",
      error instanceof Error ? error.message : String(error),
    );
    return "Mağaza";
  }
}

/** Guarded templated send: applies the admin-editable template before dispatching. */
export async function sendLifecycleTemplate(
  label: string,
  template: string,
  payload: Parameters<typeof import("@/lib/email").sendTemplatedEmail>[1],
  values?: Partial<EmailTemplateValues>,
): Promise<LifecycleSendResult> {
  try {
    const { sendTemplatedEmail } = await import("@/lib/email");
    const key = LIFECYCLE_TEMPLATE_KEYS[template];
    if (!key) return await sendTemplatedEmail(template, payload);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin
      .from("store_settings")
      .select("store_name, homepage_config")
      .limit(1)
      .maybeSingle();

    const templates = normalizeEmailTemplates(settings?.homepage_config);
    const chosen = templates[key];
    if (!chosen.enabled) return { ok: true, skipped: true };

    const rendered = renderEmailTemplate(chosen, {
      ...sampleTemplateValues(settings?.store_name || "Mağaza"),
      ...values,
    });
    return await sendTemplatedEmail(template, {
      to: payload.to,
      subject: rendered.subject,
      html: rendered.html,
      text: payload.text,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[email] ${label} failed:`, message);
    return FAILED(message);
  }
}

/** Sends the internal admin order alert (no customer copy). */
export async function notifyOrderAlertAdmin(orderId: string): Promise<void> {
  await notifyLifecycleEmail("order_alert_admin", async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin
      .from("store_settings")
      .select("store_name, email_from_address")
      .limit(1)
      .maybeSingle();
    if (!settings?.email_from_address) return FAILED("Yönetici e-postası tanımlı değil");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "id, order_number, customer_name, customer_email, customer_phone, total_amount, payment_method, order_items(title, unit_price, quantity)",
      )
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return FAILED("Sipariş bulunamadı");

    const { orderAlertAdminEmail } = await import("@/lib/email-templates");
    const items = ((order.order_items ?? []) as { title: string; unit_price: number; quantity: number }[]).map((it) => ({
      title: it.title,
      quantity: it.quantity,
      unit_price: Number(it.unit_price),
    }));
    const { subject, html } = orderAlertAdminEmail({
      storeName: settings.store_name || "Mağaza",
      orderNumber: order.order_number,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      customerEmail: order.customer_email,
      items,
      total: Number(order.total_amount),
      paymentMethod: order.payment_method,
    });
    return sendLifecycleTemplate("order_alert_admin", "order_alert_admin", {
      to: settings.email_from_address,
      subject,
      html,
    });
  });
}

/**
 * Sends the order confirmation e-mail for a newly placed order. The whole
 * operation is fire-and-forget: failures are logged but never surface to the
 * checkout flow. Includes the one-click order tracking link.
 */
export async function notifyOrderPlaced(input: { orderId: string }): Promise<void> {
  await notifyLifecycleEmail("order_confirmation_customer", async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "id, order_number, customer_name, customer_email, total_amount, shipping_amount, subtotal, payment_method, shipping_address, city, order_items(title, unit_price, quantity)",
      )
      .eq("id", input.orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order?.customer_email) return FAILED("Müşteri e-postası yok");

    const { orderConfirmationCustomerEmail } = await import("@/lib/email-templates");
    const storeName = await safeStoreName();
    const items = ((order.order_items ?? []) as { title: string; unit_price: number; quantity: number }[]).map((it) => ({
      title: it.title,
      quantity: it.quantity,
      unit_price: Number(it.unit_price),
    }));
    const { subject, html } = orderConfirmationCustomerEmail({
      storeName,
      orderNumber: order.order_number,
      customerName: order.customer_name,
      items,
      total: Number(order.total_amount),
      shipping: Number(order.shipping_amount),
      subtotal: Number(order.subtotal),
      address: [order.shipping_address, order.city].filter(Boolean).join("\n"),
      paymentMethod: order.payment_method,
      trackOrderUrl: orderTrackingUrl(order.order_number, order.customer_email),
    });
    const tracking = orderTrackingUrl(order.order_number, order.customer_email);
    const values: Partial<EmailTemplateValues> = {
      customer_name: escapeHtml(order.customer_name),
      order_number: escapeHtml(order.order_number),
      order_total: formatTRY(Number(order.total_amount)),
      items_table: itemsTable(items),
      subtotal: formatTRY(Number(order.subtotal)),
      shipping: formatTRY(Number(order.shipping_amount)),
      payment_method: escapeHtml(order.payment_method),
      address: escapeHtml([order.shipping_address, order.city].filter(Boolean).join("\n")).replace(/\n/g, "<br>"),
      tracking_url: escapeHtml(tracking),
      store_track_order_url: escapeHtml(tracking),
      store_name: escapeHtml(storeName),
    };
    return sendLifecycleTemplate("order_confirmation_customer", "order_confirmation_customer", {
      to: order.customer_email,
      subject,
      html,
    }, values);
  });
}

/** Sends the "kargoya verildi" notification after a Geliver label is created. */
export async function notifyShipment(orderId: string): Promise<void> {
  await notifyLifecycleEmail("shipment_notification", async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("order_number, customer_name, customer_email, cargo_company, tracking_number, barcode_url, note")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order?.customer_email) return FAILED("Müşteri e-postası yok");
    if (!order.cargo_company) return FAILED("Kargo firması atanmamış");

    const { trackingUrl } = await import("@/lib/shipping");
    const { shipmentNotificationEmail } = await import("@/lib/email-templates");
    const storeName = await safeStoreName();
    const { subject, html } = shipmentNotificationEmail({
      storeName,
      orderNumber: order.order_number,
      customerName: order.customer_name,
      carrierName: order.cargo_company,
      trackingNumber: order.tracking_number,
      trackingUrl: trackingUrl(order.cargo_company, order.tracking_number),
      barcodeUrl: order.barcode_url,
      storeTrackOrderUrl: orderTrackingUrl(order.order_number, order.customer_email),
      deliveryNote: order.note,
    });
    const values: Partial<EmailTemplateValues> = {
      customer_name: escapeHtml(order.customer_name),
      order_number: escapeHtml(order.order_number),
      cargo_company: escapeHtml(order.cargo_company),
      tracking_number: escapeHtml(order.tracking_number ?? ""),
      tracking_url: escapeHtml(trackingUrl(order.cargo_company, order.tracking_number) ?? ""),
      store_track_order_url: escapeHtml(orderTrackingUrl(order.order_number, order.customer_email)),
      barcode_url: escapeHtml(order.barcode_url ?? ""),
      store_name: escapeHtml(storeName),
    };
    return sendLifecycleTemplate("shipment_notification", "shipment_notification", {
      to: order.customer_email,
      subject,
      html,
    }, values);
  });
}

/**
 * Sends a cancellation or delivery notification to the customer. Missing
 * config / transport errors are swallowed with a server log so status changes
 * and cancellations always complete successfully.
 */
export async function notifyOrderStatus(input: OrderStatusNotification): Promise<void> {
  if (!input.customerEmail?.trim()) return;
  const template = input.status === "cancelled" ? "order_cancelled_customer" : "order_delivered_customer";
  const { subject, html } = orderStatusEmail(input);
  const values: Partial<EmailTemplateValues> = {
    customer_name: escapeHtml(input.customerName || "değerli müşterimiz"),
    order_number: escapeHtml(input.orderNumber),
    store_name: escapeHtml(input.storeName),
    store_track_order_url: escapeHtml(orderTrackingUrl(input.orderNumber, input.customerEmail)),
    cancel_reason: escapeHtml(input.reason ?? ""),
  };
  await notifyLifecycleEmail(template, () =>
    sendLifecycleTemplate(template, template, { to: input.customerEmail, subject, html }, values),
  );
}
