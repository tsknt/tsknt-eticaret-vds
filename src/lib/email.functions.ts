import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { sendEmail, sendTemplatedEmail } from "@/lib/email";
import {
  abandonedCartReminderEmail,
  EMAIL_TEMPLATES_CONFIG_KEY,
  EMAIL_TEMPLATE_KEYS,
  normalizeEmailTemplates,
  orderAlertAdminEmail,
  orderConfirmationCustomerEmail,
  renderEmailTemplate,
  sampleTemplateValues,
  shipmentNotificationEmail,
  type EmailTemplateKey,
  type EmailTemplates,
} from "@/lib/email-templates";

const testSchema = z.object({ to: z.string().email() });

export const sendTestEmail = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => testSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("store_name, email_from_name, email_from_address").limit(1).maybeSingle();
    const storeName = settings?.store_name || "Mağaza";
    const fromName = settings?.email_from_name || storeName;
    const result = await sendEmail({
      to: data.to,
      subject: `${fromName} — Test e-postası`,
      html: `<p>Bu bir test e-postasıdır. Sağlayıcı yapılandırmanız çalışıyor.</p><p>Mağaza: ${storeName}</p>`,
      text: "Bu bir test e-postasıdır.",
    });
    return result;
  });

const orderSchema = z.object({ orderId: z.string().uuid() });

export const sendOrderEmails = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => orderSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("store_name, email_from_address").limit(1).maybeSingle();
    const storeName = settings?.store_name || "Mağaza";

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("*, order_items(title, unit_price, quantity)")
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return { ok: false, error: "Sipariş bulunamadı" } as const;

    const items = (order.order_items as { title: string; unit_price: number; quantity: number }[]).map((it) => ({
      title: it.title,
      quantity: it.quantity,
      unit_price: Number(it.unit_price),
    }));

    const { orderTrackingUrl } = await import("@/lib/order-emails.server");
    const customerEmail = order.customer_email;
    if (customerEmail) {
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
        trackOrderUrl: orderTrackingUrl(order.order_number, customerEmail),
      });
      await sendTemplatedEmail("order_confirmation_customer", { to: customerEmail, subject, html });
    }

    if (settings?.email_from_address) {
      const { subject, html } = orderAlertAdminEmail({
        storeName,
        orderNumber: order.order_number,
        customerName: order.customer_name,
        customerPhone: order.customer_phone,
        customerEmail: order.customer_email,
        items,
        total: Number(order.total_amount),
        paymentMethod: order.payment_method,
      });
      await sendTemplatedEmail("order_alert_admin", { to: settings.email_from_address, subject, html });
    }

    return { ok: true } as const;
  });

const shipmentSchema = z.object({ orderId: z.string().uuid() });

export const sendShipmentEmail = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => shipmentSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("store_name").limit(1).maybeSingle();
    const storeName = settings?.store_name || "Mağaza";

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("order_number, customer_email, customer_name, cargo_company, tracking_number, barcode_url")
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order?.customer_email) return { ok: false, error: "Müşteri e-postası yok" } as const;
    if (!order.cargo_company) return { ok: false, error: "Kargo firması atanmamış" } as const;

    const { trackingUrl } = await import("@/lib/shipping");
    const { orderTrackingUrl } = await import("@/lib/order-emails.server");
    const { subject, html } = shipmentNotificationEmail({
      storeName,
      orderNumber: order.order_number,
      customerName: order.customer_name,
      carrierName: order.cargo_company,
      trackingNumber: order.tracking_number,
      trackingUrl: trackingUrl(order.cargo_company, order.tracking_number),
      barcodeUrl: order.barcode_url,
      storeTrackOrderUrl: orderTrackingUrl(order.order_number, order.customer_email),
    });
    return sendTemplatedEmail("shipment_notification", { to: order.customer_email, subject, html });
  });

const abandonedCartSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  items: z.array(z.object({ title: z.string(), price: z.number(), quantity: z.number(), url: z.string(), image: z.string().nullable().optional() })),
  unsubscribeUrl: z.string(),
  checkoutUrl: z.string().optional(),
});

export const sendAbandonedCartEmail = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => abandonedCartSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("store_name, marketing_from_address").limit(1).maybeSingle();
    const storeName = settings?.store_name || "Mağaza";

    const { subject, html } = abandonedCartReminderEmail({
      storeName,
      customerName: data.name,
      items: data.items,
      unsubscribeUrl: data.unsubscribeUrl,
      checkoutUrl: data.checkoutUrl,
    });
    return sendTemplatedEmail("abandoned_cart_reminder", { to: data.email, subject, html });
  });

/** Lists recent email logs for the admin dashboard. */
export const listEmailLogs = createServerFn({ method: "POST" })
  .inputValidator(() => true)
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("email_logs")
      .select("id, template, to_address, subject, status, provider, error_message, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data ?? [];
  });

const templateKeySchema = z.string().refine(
  (value): value is EmailTemplateKey => (EMAIL_TEMPLATE_KEYS as readonly string[]).includes(value),
  "Geçersiz e-posta şablonu",
);

async function loadSettings(admin: typeof import("@/integrations/supabase/client.server").supabaseAdmin) {
  const { data: settings, error } = await admin
    .from("store_settings")
    .select("id, store_name, homepage_config")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!settings) throw new Error("Mağaza ayarları bulunamadı");
  return settings;
}

/** Admin-only: returns the four lifecycle templates merged with their defaults. */
export const getEmailTemplatesAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => true)
  .handler(async ({ context }): Promise<EmailTemplates> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await loadSettings(supabaseAdmin);
    return normalizeEmailTemplates(settings.homepage_config);
  });

const saveTemplateSchema = z.object({
  key: templateKeySchema,
  enabled: z.boolean(),
  subject: z.string().max(300),
  html: z.string().max(200000),
});

/** Admin-only: stores one customized lifecycle template in the settings JSON blob. */
export const saveEmailTemplateAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveTemplateSchema.parse(d))
  .handler(async ({ data, context }): Promise<EmailTemplates> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await loadSettings(supabaseAdmin);
    const templates = normalizeEmailTemplates(settings.homepage_config);
    const next: EmailTemplates = {
      ...templates,
      [data.key]: { enabled: data.enabled, subject: data.subject, html: data.html },
    };
    const config =
      settings.homepage_config && typeof settings.homepage_config === "object" && !Array.isArray(settings.homepage_config)
        ? (settings.homepage_config as Record<string, unknown>)
        : {};
    const { error } = await supabaseAdmin
      .from("store_settings")
      .update({
        homepage_config: { ...config, [EMAIL_TEMPLATES_CONFIG_KEY]: next } as unknown as NonNullable<Json>,
      })
      .eq("id", settings.id);
    if (error) throw error;
    return next;
  });

const testTemplateSchema = z.object({
  key: templateKeySchema,
  to: z.string().email(),
});

/** Admin-only: renders the selected template with sample order data and mails it. */
export const sendTestTemplateEmailAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => testTemplateSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await loadSettings(supabaseAdmin);
    const templates = normalizeEmailTemplates(settings.homepage_config);
    const rendered = renderEmailTemplate(
      templates[data.key],
      sampleTemplateValues(settings.store_name || "Mağaza"),
    );
    return sendTemplatedEmail(data.key, {
      to: data.to,
      subject: rendered.subject,
      html: rendered.html,
    });
  });
