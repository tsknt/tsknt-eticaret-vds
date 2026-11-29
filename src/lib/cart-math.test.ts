import { describe, it, expect } from "vitest";
import { addLine, shippingFor, cartSubtotal, couponDiscount, orderItem, type CartLine } from "./cart-math";

const line = (q: number): CartLine => ({ variantId: "v1", productId: "p", slug: "s", title: "T", image: null, colorName: null, size: null, price: 100, quantity: q, maxStock: 5 });

describe("cart rules", () => {
  it("free shipping at or above threshold, 79.90 below", () => {
    expect(shippingFor(750, 750)).toBe(0);
    expect(shippingFor(749.99, 750)).toBe(79.9);
  });
  it("same variant merges and never exceeds stock", () => {
    const l = addLine(addLine([], line(3)), line(4));
    expect(l).toHaveLength(1);
    expect(l[0]?.quantity).toBe(5);
    expect(cartSubtotal(l)).toBe(500);
  });
});

describe("coupon & shipping fee rules", () => {
  it("uses the store's shipping fee below the threshold", () => {
    expect(shippingFor(500, 750, 49.9)).toBe(49.9);
    expect(shippingFor(750, 750, 49.9)).toBe(0);
  });
  it("percentage coupon takes a share of the subtotal", () => {
    expect(couponDiscount(1000, { discount_type: "percentage", discount_value: 20, min_order_amount: 500 })).toBe(200);
  });
  it("coupon gives nothing below the minimum basket", () => {
    expect(couponDiscount(499, { discount_type: "percentage", discount_value: 20, min_order_amount: 500 })).toBe(0);
  });
  it("fixed coupon never exceeds the subtotal", () => {
    expect(couponDiscount(80, { discount_type: "fixed", discount_value: 100, min_order_amount: 0 })).toBe(80);
  });
});

describe("single (no-variant) products in the cart", () => {
  const single: CartLine = { variantId: null, productId: "p1", slug: "s", title: "Saat", image: null, colorName: null, size: null, price: 100, quantity: 1, maxStock: 3 };
  it("merges repeat adds of the same single product and caps at its stock", () => {
    const r = addLine(addLine([], single), { ...single, quantity: 5 });
    expect(r).toHaveLength(1);
    expect(r[0]?.quantity).toBe(3);
  });
  it("sends product_id instead of variant_id when ordering", () => {
    expect(orderItem(single)).toEqual({ product_id: "p1", quantity: 1 });
  });
});
