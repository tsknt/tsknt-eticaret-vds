import { formatTRY } from "@/lib/format";

export const DEFAULT_PAYTR_LINK_DESCRIPTION = "Siparişiniz oluşturulduktan sonra güvenli PayTR ödeme linkiniz WhatsApp/E-posta ile iletilecektir.";

/** Only accept an HTTPS link on PayTR's own domain before showing it to a customer. */
export function normalizePaymentLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Geçerli bir PayTR ödeme linki girin");
  }
  const host = url.hostname.toLocaleLowerCase("en");
  if (url.protocol !== "https:" || (host !== "paytr.com" && !host.endsWith(".paytr.com"))) {
    throw new Error("Ödeme linki https://www.paytr.com/... biçiminde olmalı");
  }
  return url.toString();
}

/** Convert a Turkish customer phone number to the international digits wa.me expects. */
export function whatsappPhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = `9${digits}`;
  if (digits.length === 10 && digits.startsWith("5")) digits = `90${digits}`;
  return /^90\d{10}$/.test(digits) ? digits : null;
}

export function paytrWhatsAppUrl(input: { phone: string; orderNumber: string; total: number; link: string }): string | null {
  const phone = whatsappPhone(input.phone);
  const link = normalizePaymentLink(input.link);
  if (!phone || !link) return null;
  const message = `Merhaba, ${input.orderNumber} numaralı siparişiniz için ${formatTRY(input.total)} tutarındaki ödemenizi güvenli PayTR bağlantısından tamamlayabilirsiniz:\n${link}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
