export const SHIPPING_FEE = 79.9;

export type CartLine = {
  variantId: string | null;
  productId: string;
  slug: string;
  title: string;
  image: string | null;
  colorName: string | null;
  size: string | null;
  variantLabel?: string | null;
  attributes?: Record<string, string> | null;
  price: number;
  quantity: number;
  maxStock: number;
  categoryId?: string | null;
  brand?: string | null;
};

export const cartSubtotal = (lines: CartLine[]) =>
  lines.reduce((s, l) => s + l.price * l.quantity, 0);
export const cartCount = (lines: CartLine[]) => lines.reduce((s, l) => s + l.quantity, 0);

/** Shipping is free once the subtotal reaches the store's threshold. */
export function shippingFor(subtotal: number, threshold: number, fee: number = SHIPPING_FEE) {
  return subtotal === 0 || subtotal >= threshold ? 0 : fee;
}

/** Add a line, merging same variant and capping at available stock. */
/** Unique cart key: the variant, or the product itself for single (no-variant) items. */
export const lineKey = (l: Pick<CartLine, "variantId" | "productId">) =>
  l.variantId ?? `p:${l.productId}`;

/** Order payload item: variant lines send variant_id, single items send product_id. */
export const orderItem = (l: CartLine) =>
  l.variantId
    ? { variant_id: l.variantId, quantity: l.quantity }
    : { product_id: l.productId, quantity: l.quantity };

export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const k = lineKey(line);
  const found = lines.find((l) => lineKey(l) === k);
  if (!found) return [...lines, { ...line, quantity: Math.min(line.quantity, line.maxStock) }];
  return lines.map((l) =>
    lineKey(l) === k ? { ...l, quantity: Math.min(l.quantity + line.quantity, line.maxStock) } : l,
  );
}

export type CouponRule = {
  discount_type: "percentage" | "fixed";
  discount_value: number;
  min_order_amount: number;
};
/** Mirrors the database rule: percentage of subtotal (max 100%), or a fixed amount capped at the subtotal. */
export function couponDiscount(subtotal: number, c: CouponRule) {
  if (subtotal < c.min_order_amount) return 0;
  if (c.discount_type === "percentage")
    return Math.round(subtotal * Math.min(c.discount_value, 100)) / 100;
  return Math.min(c.discount_value, subtotal);
}
