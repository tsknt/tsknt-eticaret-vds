import { describe, expect, it } from "vitest";
import { abandonedCartWhatsAppUrl, parseAbandonedCartItems } from "./abandoned-cart";

const items = parseAbandonedCartItems([{ product_id: "p1", variant_id: null, title: "Kolye", quantity: 2, unit_price: 500, line_total: 1000 }]);

describe("abandoned cart reminders", () => {
  it("parses only valid product snapshots", () => {
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe("Kolye");
    expect(parseAbandonedCartItems("not-an-array")).toEqual([]);
  });

  it("opens a WhatsApp reminder with the cart total and checkout link", () => {
    const url = abandonedCartWhatsAppUrl({ phone: "0532 123 45 67", name: "Burhanettin", items, total: 1000, checkoutUrl: "https://example.com/checkout" });
    expect(url).toContain("https://wa.me/905321234567?text=");
    expect(decodeURIComponent(url ?? "")).toContain("Kolye (2 adet)");
    expect(decodeURIComponent(url ?? "")).toContain("https://example.com/checkout");
  });

  it("does not create a reminder without a valid mobile number", () => {
    expect(abandonedCartWhatsAppUrl({ phone: "123", name: null, items, total: 1000, checkoutUrl: "https://example.com/checkout" })).toBeNull();
  });
});
