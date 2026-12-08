import { describe, expect, it } from "vitest";
import {
  buildCheckoutUpsellCartLine,
  calculateCheckoutUpsellPrice,
  normalizeCheckoutUpsells,
  resolveEligibleUpsells,
  type CheckoutUpsellOffer,
  type CheckoutUpsellProduct,
} from "@/lib/checkout-upsell";
import { applyCheckoutUpsellPriceGuard, cartSubtotal, type CartLine } from "@/lib/cart-math";

const makeOffer = (overrides: Partial<CheckoutUpsellOffer> = {}): CheckoutUpsellOffer => ({
  id: "ups-1",
  active: true,
  title: "Siparişinize Özel Kasa Önü Fırsatı",
  subtitle: "Sepetinize özel",
  productId: "p-ups",
  minCartTotal: 2500,
  discountType: "percent",
  discountValue: 20,
  maxQty: 1,
  ...overrides,
});

const regularLine = (price: number, quantity = 1): CartLine => ({
  variantId: `v-${price}`,
  productId: `p-${price}`,
  slug: "s",
  title: "Ürün",
  image: null,
  colorName: null,
  size: null,
  price,
  quantity,
  maxStock: 10,
});

const makeProduct = (overrides: Partial<CheckoutUpsellProduct> = {}): CheckoutUpsellProduct => ({
  id: "p-ups",
  title: "Kasa Önü Ürünü",
  slug: "kasa-onu-urunu",
  image: null,
  base_price: 500,
  stock_quantity: 8,
  has_variants: false,
  variants: [],
  ...overrides,
});

describe("checkout upsell config", () => {
  it("normalizes offers and applies safe defaults", () => {
    const result = normalizeCheckoutUpsells([
      { id: "a", productId: "p1", discountValue: 150, discountType: "fixed" },
      { id: "b", productId: "p2", title: "  ", minCartTotal: -5, maxQty: 0 },
      { id: "c", discountValue: 10 },
      "garbage",
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      title: "Siparişinize Özel Kasa Önü Fırsatı",
      minCartTotal: 0,
      maxQty: 1,
      active: true,
      discountType: "fixed",
      discountValue: 150,
    });
    expect(result[1]?.minCartTotal).toBe(0);
    expect(result[1]?.maxQty).toBe(1);
    expect(result[0]).toMatchObject({
      triggerType: "cart_total",
      targetType: "product",
      triggerProductIds: [],
      triggerCategoryIds: [],
      targetCategoryId: "",
      maxDisplayCount: 3,
    });
  });

  it("normalizes trigger/target extensions and clamps the display count", () => {
    const result = normalizeCheckoutUpsells([
      {
        id: "x",
        productId: "p1",
        triggerType: "product",
        triggerProductIds: ["a", "a", "", 5],
        targetType: "category",
        targetCategoryId: "cat-1",
        maxDisplayCount: 99,
      },
      { id: "y", productId: "p2", targetType: "category" },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      triggerProductIds: ["a"],
      targetType: "category",
      targetCategoryId: "cat-1",
      maxDisplayCount: 12,
      discountValue: 0,
    });
  });

  it("ignores non-array payloads", () => {
    expect(normalizeCheckoutUpsells(null)).toEqual([]);
    expect(normalizeCheckoutUpsells({})).toEqual([]);
  });

  it("calculates percent and fixed upsell prices", () => {
    expect(
      calculateCheckoutUpsellPrice({ basePrice: 500, discountType: "percent", discountValue: 20 }),
    ).toMatchObject({ listPrice: 500, upsellPrice: 400, savings: 100 });

    expect(
      calculateCheckoutUpsellPrice({ basePrice: 500, discountType: "fixed", discountValue: 75 }),
    ).toMatchObject({ listPrice: 500, upsellPrice: 425, savings: 75 });

    expect(
      calculateCheckoutUpsellPrice({ basePrice: 50, discountType: "fixed", discountValue: 120 }),
    ).toMatchObject({ listPrice: 50, upsellPrice: 0, savings: 50 });
  });
});

describe("resolveEligibleUpsells", () => {
  const products = new Map([["p-ups", makeProduct()]]);

  it("requires the minimum cart total", () => {
    expect(resolveEligibleUpsells([makeOffer()], 2499, [regularLine(2499)], products)).toEqual(
      [],
    );
    const eligible = resolveEligibleUpsells([makeOffer()], 2500, [regularLine(2500)], products);
    expect(eligible).toHaveLength(1);
    expect(eligible[0]?.upsellPrice).toBe(400);
  });

  it("shows offers with a zero threshold on every cart", () => {
    const eligible = resolveEligibleUpsells(
      [makeOffer({ minCartTotal: 0 })],
      10,
      [regularLine(10)],
      products,
    );
    expect(eligible).toHaveLength(1);
  });

  it("skips inactive offers, missing products and products already in the cart", () => {
    expect(
      resolveEligibleUpsells([makeOffer({ active: false })], 3000, [regularLine(3000)], products),
    ).toEqual([]);
    expect(
      resolveEligibleUpsells([makeOffer()], 3000, [regularLine(3000)], new Map()),
    ).toEqual([]);
    expect(
      resolveEligibleUpsells(
        [makeOffer()],
        3000,
        [regularLine(3000), { ...regularLine(1), productId: "p-ups" }],
        products,
      ),
    ).toEqual([]);
  });

  it("skips products without stock", () => {
    const outOfStock = new Map([["p-ups", makeProduct({ stock_quantity: 0 })]]);
    expect(resolveEligibleUpsells([makeOffer()], 3000, [regularLine(3000)], outOfStock)).toEqual(
      [],
    );
  });
});

describe("checkout upsell cart lines", () => {
  it("builds a cart line at the discounted price with guard metadata", () => {
    const [item] = resolveEligibleUpsells(
      [makeOffer()],
      3000,
      [regularLine(3000)],
      new Map([["p-ups", makeProduct()]]),
    );
    expect(item).toBeDefined();

    const line = buildCheckoutUpsellCartLine(item!);
    expect(line.price).toBe(400);
    expect(line.basePrice).toBe(500);
    expect(line.quantity).toBe(1);
    expect(line.maxStock).toBe(1);
    expect(line.checkoutUpsell).toMatchObject({
      offerId: "ups-1",
      listPrice: 500,
      upsellPrice: 400,
      minCartTotal: 2500,
    });
  });

  it("reverts the discount when the qualifying cart drops below the threshold", () => {
    const [item] = resolveEligibleUpsells(
      [makeOffer()],
      3000,
      [regularLine(3000)],
      new Map([["p-ups", makeProduct()]]),
    );
    const upsell = buildCheckoutUpsellCartLine(item!);

    const valid = applyCheckoutUpsellPriceGuard([regularLine(3000), upsell]);
    expect(valid[1]?.price).toBe(400);

    const belowThreshold = applyCheckoutUpsellPriceGuard([regularLine(2000), upsell]);
    expect(belowThreshold[1]?.price).toBe(500);
    expect(cartSubtotal(belowThreshold)).toBe(2500);
  });

  it("leaves carts without upsell lines untouched (same reference)", () => {
    const lines = [regularLine(100)];
    expect(applyCheckoutUpsellPriceGuard(lines)).toBe(lines);
  });

  it("picks an in-stock variant when the product has variants", () => {
    const variantProduct = makeProduct({
      has_variants: true,
      stock_quantity: 0,
      variants: [
        { id: "v-out", color_name: "Siyah", size: "M", stock_quantity: 0 },
        { id: "v-in", color_name: "Beyaz", size: "L", stock_quantity: 3 },
      ],
    });
    const [item] = resolveEligibleUpsells(
      [makeOffer({ maxQty: 2 })],
      3000,
      [regularLine(3000)],
      new Map([["p-ups", variantProduct]]),
    );
    const line = buildCheckoutUpsellCartLine(item!);
    expect(line.variantId).toBe("v-in");
    expect(line.maxStock).toBe(2);
  });
});

describe("checkout upsell triggers and targets", () => {
  it("matches product triggers from cart lines", () => {
    const offer = makeOffer({
      triggerType: "product",
      triggerProductIds: ["p-trigger"],
      minCartTotal: 0,
    });
    const products = new Map([["p-ups", makeProduct()]]);

    expect(resolveEligibleUpsells([offer], 500, [regularLine(500)], products)).toEqual([]);
    const eligible = resolveEligibleUpsells(
      [offer],
      500,
      [{ ...regularLine(500), productId: "p-trigger" }],
      products,
    );
    expect(eligible).toHaveLength(1);
  });

  it("matches category triggers from cart lines or the products map", () => {
    const offer = makeOffer({
      triggerType: "category",
      triggerCategoryIds: ["cat-a"],
      minCartTotal: 0,
    });
    const products = new Map([
      ["p-ups", makeProduct()],
      ["p-line", makeProduct({ id: "p-line", category_id: "cat-a" })],
    ]);

    const direct = resolveEligibleUpsells(
      [offer],
      500,
      [{ ...regularLine(500), categoryId: "cat-a" }],
      products,
    );
    expect(direct).toHaveLength(1);

    const fallback = resolveEligibleUpsells(
      [offer],
      500,
      [{ ...regularLine(500), productId: "p-line" }],
      products,
    );
    expect(fallback).toHaveLength(1);
  });

  it("serves regular-price suggestions when discountValue is 0", () => {
    const [item] = resolveEligibleUpsells(
      [makeOffer({ discountValue: 0 })],
      3000,
      [regularLine(3000)],
      new Map([["p-ups", makeProduct()]]),
    );
    expect(item?.hasDiscount).toBe(false);
    expect(item?.upsellPrice).toBe(500);
    expect(item?.discountLabel).toBe("");

    const line = buildCheckoutUpsellCartLine(item!);
    expect(line.price).toBe(500);
    expect(line.checkoutUpsell).toBeUndefined();
    expect(line.badgeLabel).toBeUndefined();
  });

  it("suggests in-stock category products, excluding the cart and capping the count", () => {
    const products = new Map([
      ["a", makeProduct({ id: "a", title: "A", base_price: 300, category_id: "cat-target" })],
      ["b", makeProduct({ id: "b", title: "B", base_price: 100, category_id: "cat-target" })],
      ["c", makeProduct({ id: "c", title: "C", base_price: 200, category_id: "cat-target" })],
      [
        "d",
        makeProduct({
          id: "d",
          title: "D",
          base_price: 50,
          category_id: "cat-target",
          stock_quantity: 0,
        }),
      ],
    ]);
    const offer = makeOffer({
      productId: "",
      targetType: "category",
      targetCategoryId: "cat-target",
      maxDisplayCount: 2,
      minCartTotal: 0,
      discountValue: 10,
    });

    const eligible = resolveEligibleUpsells(
      [offer],
      1000,
      [{ ...regularLine(1000), productId: "c" }],
      products,
    );
    expect(eligible.map((entry) => entry.product.id)).toEqual(["b", "a"]);
    expect(eligible[0]?.key).toBe("ups-1:b");
  });
});
