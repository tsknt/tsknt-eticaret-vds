import { type PriceTier } from "@/lib/product-meta";
import { calculateTieredUnitPrice, resolveEffectiveUnitPrice } from "@/lib/pricing";

export const SHIPPING_FEE = 79.9;

/** Discounted checkout-upsell price attached to the cart line added from the upsell box. */
export type CheckoutUpsellCartMeta = {
  offerId: string;
  listPrice: number;
  upsellPrice: number;
  minCartTotal: number;
};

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
  /** Catalogue price before B2B tiering; legacy localStorage rows fall back to `price`. */
  basePrice?: number;
  /** Minimum order quantity for this product. */
  moq?: number;
  /** Quantity based wholesale prices. */
  priceTiers?: PriceTier[];
  /** Corporate / special pricing metadata */
  isSpecialPrice?: boolean;
  badgeLabel?: string | null;
  customerDiscountPercent?: number;
  specialProductPrice?: number | null;
  /** Set when the line was added from a checkout upsell box. */
  checkoutUpsell?: CheckoutUpsellCartMeta;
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

/** Keeps a line quantity inside its MOQ and stock limits. */
export function clampLineQuantity(line: CartLine, quantity: number): number {
  const moq = Math.max(1, Math.floor(line.moq ?? 1));
  const max = Math.max(0, Math.floor(line.maxStock));
  const next = Math.floor(quantity);
  return Math.min(max, Math.max(moq, Number.isFinite(next) ? next : moq));
}

/** Updates quantity and re-applies the B2B tier / corporate price for the new quantity. */
export function setQty(line: CartLine, quantity: number): CartLine {
  const nextQuantity = clampLineQuantity(line, quantity);
  const basePrice = line.basePrice ?? line.price;
  const hasCorporate =
    (line.specialProductPrice != null && line.specialProductPrice > 0) ||
    (line.customerDiscountPercent != null && line.customerDiscountPercent > 0);

  if (hasCorporate) {
    const resolved = resolveEffectiveUnitPrice({
      basePrice,
      tierPrices: line.priceTiers,
      quantity: nextQuantity,
      customerGroup:
        line.customerDiscountPercent && line.customerDiscountPercent > 0
          ? { discountPercent: line.customerDiscountPercent }
          : null,
      specialProductPrice: line.specialProductPrice ?? null,
    });
    return {
      ...line,
      quantity: nextQuantity,
      price: resolved.unitPrice,
      isSpecialPrice: resolved.isSpecialPrice,
      badgeLabel: resolved.badgeLabel,
    };
  }

  const price =
    line.priceTiers && line.priceTiers.length
      ? calculateTieredUnitPrice(basePrice, line.priceTiers, nextQuantity).unitPrice
      : line.price;
  return { ...line, quantity: nextQuantity, price };
}

export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const k = lineKey(line);
  const found = lines.find((l) => lineKey(l) === k);
  if (!found) return [...lines, setQty(line, line.quantity)];
  return lines.map((l) =>
    lineKey(l) === k
      ? setQty(
          {
            ...l,
            basePrice: l.basePrice ?? line.basePrice,
            moq: line.moq ?? l.moq,
            priceTiers: line.priceTiers ?? l.priceTiers,
            isSpecialPrice: line.isSpecialPrice ?? l.isSpecialPrice,
            badgeLabel: line.badgeLabel ?? l.badgeLabel,
            customerDiscountPercent: line.customerDiscountPercent ?? l.customerDiscountPercent,
            specialProductPrice: line.specialProductPrice ?? l.specialProductPrice,
          },
          l.quantity + line.quantity,
        )
      : l,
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

/**
 * Protects the checkout upsell price: an upsell line keeps its special price only
 * while the rest of the cart (the items that qualified for the offer) is still at
 * or above the offer's minimum cart total. If the customer drops below the
 * threshold the line falls back to its list price; it is re-applied when the cart
 * climbs back over the threshold.
 */
export function applyCheckoutUpsellPriceGuard(lines: CartLine[]): CartLine[] {
  if (!lines.some((line) => line.checkoutUpsell)) return lines;

  const regularSubtotal = lines.reduce(
    (sum, line) => (line.checkoutUpsell ? sum : sum + line.price * line.quantity),
    0,
  );

  let changed = false;
  const next = lines.map((line) => {
    const meta = line.checkoutUpsell;
    if (!meta) return line;
    const targetPrice = regularSubtotal >= meta.minCartTotal ? meta.upsellPrice : meta.listPrice;
    if (Math.abs(line.price - targetPrice) < 0.005) return line;
    changed = true;
    return { ...line, price: targetPrice };
  });

  return changed ? next : lines;
}

