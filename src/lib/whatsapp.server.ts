import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { formatTRY } from "@/lib/format";

export function normalizeTrPhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("90") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) return `90${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("5")) return `90${digits}`;
  return digits;
}

export type WhatsAppConfig = {
  provider: "none" | "evolution" | "waha";
  apiUrl: string;
  apiKey: string;
  instance: string;
};

export async function sendWhatsAppMessage(config: WhatsAppConfig, phone: string, text: string): Promise<boolean> {
  const normalizedPhone = normalizeTrPhone(phone);
  if (!normalizedPhone || config.provider === "none" || !config.apiUrl.trim()) {
    return false;
  }
  const baseUrl = config.apiUrl.replace(/\/$/, "");
  try {
    if (config.provider === "evolution") {
      const url = `${baseUrl}/message/sendText/${encodeURIComponent(config.instance || "default")}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          apikey: config.apiKey.trim(),
        },
        body: JSON.stringify({
          number: normalizedPhone,
          text,
        }),
      });
      return res.ok;
    }
    if (config.provider === "waha") {
      const url = `${baseUrl}/api/sendText`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-Api-Key": config.apiKey.trim(),
        },
        body: JSON.stringify({
          session: config.instance.trim() || "default",
          chatId: `${normalizedPhone}@c.us`,
          text,
        }),
      });
      return res.ok;
    }
    return false;
  } catch (error) {
    console.error("[whatsapp] message dispatch failed:", error instanceof Error ? error.message : String(error));
    return false;
  }
}

export const sendTestWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(10) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Yönetim yetkisi gerekli");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("theme_config").limit(1).maybeSingle();
    const theme = (settings?.theme_config ?? {}) as Record<string, unknown>;
    const provider = (theme["whatsapp_provider"] as string) || "none";
    const apiUrl = (theme["whatsapp_api_url"] as string) || "";
    const apiKey = (theme["whatsapp_api_key"] as string) || "";
    const instance = (theme["whatsapp_instance"] as string) || "default";
    if (provider === "none" || !apiUrl) throw new Error("WhatsApp entegrasyonu yapılandırılmamış");
    const ok = await sendWhatsAppMessage({ provider: provider as any, apiUrl, apiKey, instance }, data.phone, "Mağaza yönetim panelinden gönderilen test WhatsApp mesajıdır.");
    if (!ok) throw new Error("Test mesajı gönderilemedi (sunucu yanıt vermedi)");
    return { ok: true };
  });

export const resendPaymentLinkWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o } = await supabaseAdmin.from("orders").select("*").eq("id", data.orderId).maybeSingle();
    if (!o || !o.payment_url) throw new Error("Bu sipariş için ödeme linki bulunamadı");
    const { data: settings } = await supabaseAdmin.from("store_settings").select("theme_config").limit(1).maybeSingle();
    const theme = (settings?.theme_config ?? {}) as Record<string, unknown>;
    const wpProvider = (theme["whatsapp_provider"] as string) || "none";
    if (wpProvider === "none") throw new Error("WhatsApp entegrasyonu aktif değil");
    const apiUrl = (theme["whatsapp_api_url"] as string) || "";
    const apiKey = (theme["whatsapp_api_key"] as string) || "";
    const instance = (theme["whatsapp_instance"] as string) || "default";
    const template = (theme["whatsapp_payment_template"] as string) || "Sayın {musteri_adi}, #{siparis_no} numaralı siparişiniz oluşturulmuştur. {tutar} tutarındaki ödemenizi aşağıdaki güvenli PayTR bağlantısından tamamlayabilirsiniz: {odeme_linki}";
    const message = template
      .replace("{musteri_adi}", o.customer_name || "Müşteri")
      .replace("{siparis_no}", o.order_number)
      .replace("{tutar}", formatTRY(Number(o.total_amount)))
      .replace("{odeme_linki}", o.payment_url);
    const ok = await sendWhatsAppMessage({ provider: wpProvider as any, apiUrl, apiKey, instance }, o.customer_phone ?? "", message);
    if (!ok) throw new Error("WhatsApp mesajı gönderilemedi");
    return { ok: true };
  });
