import { whatsappPhone } from "@/lib/payment-link";

export const WHATSAPP_POSITIONS = ["left", "right"] as const;
export type WhatsAppPosition = (typeof WHATSAPP_POSITIONS)[number];
export const DEFAULT_WHATSAPP_GREETING = "Merhaba, yardımcı olabilir misiniz?";

/** Accepts 05xx, 5xx, 90 5xx or +90 5xx and returns the wa.me digits (905XXXXXXXXX), or null. */
export const normalizeStoreWhatsappPhone = (value: string): string | null => whatsappPhone(value);

export function whatsappLink(phone: string, text?: string): string {
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${phone}${query}`;
}

/** Message prefilled on the product page: greeting, product name, SKU (when present) and product link. */
export function buildProductWhatsAppMessage(input: { greeting: string; title: string; sku: string | null | undefined; url: string }): string {
  const lines = [input.greeting.trim() || DEFAULT_WHATSAPP_GREETING, `Ürün: ${input.title}`];
  if (input.sku?.trim()) lines.push(`SKU: ${input.sku.trim()}`);
  lines.push(`Ürün linki: ${input.url}`);
  return lines.join("\n");
}

export function normalizeWhatsAppPosition(value: unknown): WhatsAppPosition {
  return value === "left" ? "left" : "right";
}
