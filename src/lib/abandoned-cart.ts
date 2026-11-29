import { formatTRY } from "./format";
import { whatsappPhone } from "./payment-link";

export type AbandonedCartItem = {
  product_id: string;
  variant_id: string | null;
  title: string;
  variant_label: string | null;
  image_url: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
};

export function parseAbandonedCartItems(value: unknown): AbandonedCartItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    if (typeof item["title"] !== "string" || typeof item["product_id"] !== "string") return [];
    return [{
      product_id: item["product_id"],
      variant_id: typeof item["variant_id"] === "string" ? item["variant_id"] : null,
      title: item["title"],
      variant_label: typeof item["variant_label"] === "string" ? item["variant_label"] : null,
      image_url: typeof item["image_url"] === "string" ? item["image_url"] : null,
      unit_price: Number(item["unit_price"] ?? 0),
      quantity: Math.max(1, Number(item["quantity"] ?? 1)),
      line_total: Number(item["line_total"] ?? 0),
    }];
  });
}

export function abandonedCartWhatsAppUrl(input: { phone: string | null; name: string | null; items: AbandonedCartItem[]; total: number; checkoutUrl: string }): string | null {
  const phone = whatsappPhone(input.phone ?? "");
  if (!phone) return null;
  const greeting = input.name?.trim() ? `Merhaba ${input.name.trim()},` : "Merhaba,";
  const products = input.items.slice(0, 3).map((item) => `${item.title} (${item.quantity} adet)`).join(", ");
  const suffix = input.items.length > 3 ? ` ve ${input.items.length - 3} diğer ürün` : "";
  const message = `${greeting} sepetinizde ${products}${suffix} kaldı. Sepet toplamınız ${formatTRY(input.total)}. Alışverişinizi kaldığınız yerden tamamlayabilirsiniz:\n${input.checkoutUrl}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

const SESSION_KEY = "checkout_cart_session";

export function getCheckoutSessionId(): string {
  const existing = localStorage.getItem(SESSION_KEY);
  if (existing && /^[A-Za-z0-9-]{32,80}$/.test(existing)) return existing;
  const id = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  localStorage.setItem(SESSION_KEY, id);
  return id;
}

export function resetCheckoutSessionId(): void {
  localStorage.removeItem(SESSION_KEY);
}
