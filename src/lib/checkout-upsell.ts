import type { CartLine } from "@/lib/cart-math";
import { formatTRY } from "@/lib/format";

/**
 * Kasa Önü İndirimleri (Checkout Upsell)
 *
 * A checkout upsell offer advertises one or more products just above the order
 * summary and, when added from that box, the products go into the cart at an
 * optional special price. Offers live in `store_settings.homepage_config.checkout_upsells`
 * so no schema change is required and the rest of the storefront keeps working.
 */
export type CheckoutUpsellDiscountType = "percent" | "fixed";
export type CheckoutUpsellTriggerType = "cart_total" | "product" | "category";
export type CheckoutUpsellTargetType = "product" | "category";

export type CheckoutUpsellOffer = {
  id: string;
  active: boolean;
  /** Campaign headline, e.g. "Siparişinize Özel Kasa Önü Fırsatı". */
  title: string;
  subtitle: string;
  /** Product to suggest when `targetType === "product"`. */
  productId: string;
  /** Minimum cart subtotal (TL) required when `triggerType === "cart_total"`. */
  minCartTotal: number;
  discountType: CheckoutUpsellDiscountType;
  /** `0` means "suggest at the regular price" (no strikethrough, no badge). */
  discountValue: number;
  /** Maximum quantity the customer may add from the upsell box. */
  maxQty: number;
  /** How the offer is triggered. Defaults to the cart total (legacy behaviour). */
  triggerType?: CheckoutUpsellTriggerType;
  /** Trigger when the cart contains any of these products. */
  triggerProductIds?: string[];
  /** Trigger when the cart contains a product from any of these categories. */
  triggerCategoryIds?: string[];
  /** Whether the offer suggests a single product or products from a category. */
  targetType?: CheckoutUpsellTargetType;
  /** Category to suggest products from when `targetType === "category"`. */
  targetCategoryId?: string;
  /** Maximum number of category suggestions shown in the box (default 3). */
  maxDisplayCount?: number;
};

export const DEFAULT_CHECKOUT_UPSELL_TITLE = "Siparişinize Özel Kasa Önü Fırsatı";
export const CHECKOUT_UPSELL_BADGE = "Kasa Önü Fırsatı";
export const DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY = 3;
const MAX_CHECKOUT_UPSELL_DISPLAY = 12;

export type CheckoutUpsellVariant = {
  id: string;
  color_name?: string | null;
  size?: string | null;
  stock_quantity?: number | null;
  price_override?: number | null;
};

export type CheckoutUpsellProduct = {
  id: string;
  title: string;
  slug?: string | null;
  image?: string | null;
  base_price: number;
  category_id?: string | null;
  stock_quantity?: number | null;
  has_variants?: boolean | null;
  variants?: readonly CheckoutUpsellVariant[] | null;
};

export type CheckoutUpsellProductsMap =
  | ReadonlyMap<string, CheckoutUpsellProduct>
  | Record<string, CheckoutUpsellProduct | undefined>;

/** Minimal cart-line shape needed to match offer triggers. */
export type CheckoutUpsellCartLine = {
  productId: string;
  categoryId?: string | null;
};

export type CheckoutUpsellPrice = {
  listPrice: number;
  upsellPrice: number;
  savings: number;
  /** `false` when the offer suggests the product at its regular price. */
  hasDiscount: boolean;
  discountLabel: string;
};

export type EligibleCheckoutUpsell = CheckoutUpsellPrice & {
  /** Unique React key / cart identity for this suggestion (offer + product). */
  key: string;
  offer: CheckoutUpsellOffer;
  product: CheckoutUpsellProduct;
  /** Available stock, or `null` when the product data does not report stock. */
  stock: number | null;
  quantity: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

function stringIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value
    .filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "")
    .map((entry) => entry.trim());
  return [...new Set(ids)];
}

export function normalizeCheckoutUpsells(raw: unknown): CheckoutUpsellOffer[] {
  if (!Array.isArray(raw)) return [];

  const offers: CheckoutUpsellOffer[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;

    const id = typeof obj["id"] === "string" ? obj["id"].trim() : "";
    if (!id) continue;

    const triggerType: CheckoutUpsellTriggerType =
      obj["triggerType"] === "product" || obj["triggerType"] === "category"
        ? obj["triggerType"]
        : "cart_total";
    const targetType: CheckoutUpsellTargetType =
      obj["targetType"] === "category" ? "category" : "product";

    const productId = typeof obj["productId"] === "string" ? obj["productId"].trim() : "";
    const targetCategoryId =
      typeof obj["targetCategoryId"] === "string" ? obj["targetCategoryId"].trim() : "";

    // Category targets do not need a single product; product targets do.
    if (targetType === "category" ? !targetCategoryId : !productId) continue;

    const discountType: CheckoutUpsellDiscountType =
      obj["discountType"] === "fixed" ? "fixed" : "percent";
    const rawValue = Number(obj["discountValue"]) || 0;
    const discountValue =
      discountType === "percent"
        ? round2(Math.min(100, Math.max(0, rawValue)))
        : round2(Math.max(0, rawValue));

    const maxDisplayCount = Math.floor(
      Number(obj["maxDisplayCount"]) || DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY,
    );

    offers.push({
      id,
      active: obj["active"] !== false,
      title:
        typeof obj["title"] === "string" && obj["title"].trim()
          ? obj["title"].trim()
          : DEFAULT_CHECKOUT_UPSELL_TITLE,
      subtitle: typeof obj["subtitle"] === "string" ? obj["subtitle"].trim() : "",
      productId,
      minCartTotal: round2(Math.max(0, Number(obj["minCartTotal"]) || 0)),
      discountType,
      discountValue,
      maxQty: Math.max(1, Math.floor(Number(obj["maxQty"]) || 1)),
      triggerType,
      triggerProductIds: stringIds(obj["triggerProductIds"]),
      triggerCategoryIds: stringIds(obj["triggerCategoryIds"]),
      targetType,
      targetCategoryId,
      maxDisplayCount: Math.min(MAX_CHECKOUT_UPSELL_DISPLAY, Math.max(1, maxDisplayCount)),
    });
  }

  return offers;
}

/**
 * Applies a percent/fixed offer discount to the product's list price.
 * A `discountValue` of `0` returns the regular price (`hasDiscount: false`).
 */
export function calculateCheckoutUpsellPrice(input: {
  basePrice: number;
  discountType: CheckoutUpsellDiscountType;
  discountValue: number;
}): CheckoutUpsellPrice {
  const basePrice = Number(input.basePrice);
  const listPrice = round2(Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0);
  const rawValue = Number(input.discountValue);
  const value = Number.isFinite(rawValue) ? rawValue : 0;

  if (value <= 0 || listPrice <= 0) {
    return {
      listPrice,
      upsellPrice: listPrice,
      savings: 0,
      hasDiscount: false,
      discountLabel: "",
    };
  }

  const discountAmount =
    input.discountType === "percent"
      ? round2((listPrice * Math.min(100, Math.max(0, value))) / 100)
      : round2(Math.min(listPrice, Math.max(0, value)));

  const upsellPrice = round2(Math.max(0, listPrice - discountAmount));
  const savings = round2(Math.max(0, listPrice - upsellPrice));

  return {
    listPrice,
    upsellPrice,
    savings,
    hasDiscount: upsellPrice < listPrice,
    discountLabel:
      input.discountType === "percent"
        ? `%${Math.min(100, Math.max(0, round2(value)))} indirim`
        : `${formatTRY(savings)} indirim`,
  };
}

/** Available stock across variants, or the product's own stock. `null` means unknown. */
export function availableCheckoutUpsellStock(product: CheckoutUpsellProduct): number | null {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variantStocks = variants
    .map((variant) => Number(variant.stock_quantity))
    .filter((stock) => Number.isFinite(stock) && stock >= 0);

  if (variantStocks.length > 0) return Math.max(0, ...variantStocks);

  if (product.stock_quantity !== null && product.stock_quantity !== undefined) {
    const stock = Number(product.stock_quantity);
    if (Number.isFinite(stock)) return Math.max(0, stock);
  }

  return null;
}

function isProductsMap(
  productsMap: CheckoutUpsellProductsMap,
): productsMap is ReadonlyMap<string, CheckoutUpsellProduct> {
  return typeof (productsMap as ReadonlyMap<string, CheckoutUpsellProduct>).get === "function";
}

function productFromMap(
  productsMap: CheckoutUpsellProductsMap,
  productId: string,
): CheckoutUpsellProduct | undefined {
  return isProductsMap(productsMap)
    ? productsMap.get(productId)
    : (productsMap as Record<string, CheckoutUpsellProduct | undefined>)[productId];
}

function allProductsFromMap(productsMap: CheckoutUpsellProductsMap): CheckoutUpsellProduct[] {
  const list = isProductsMap(productsMap)
    ? [...productsMap.values()]
    : Object.values(productsMap as Record<string, CheckoutUpsellProduct | undefined>).filter(
        (product): product is CheckoutUpsellProduct => Boolean(product),
      );
  const byId = new Map<string, CheckoutUpsellProduct>();
  for (const product of list) byId.set(product.id, product);
  return [...byId.values()];
}

function matchesTrigger(
  offer: CheckoutUpsellOffer,
  cartSubtotal: number,
  cartProductIds: ReadonlySet<string>,
  cartCategoryIds: ReadonlySet<string>,
): boolean {
  const triggerType = offer.triggerType ?? "cart_total";

  if (triggerType === "product") {
    return (offer.triggerProductIds ?? []).some((id) => cartProductIds.has(id));
  }
  if (triggerType === "category") {
    return (offer.triggerCategoryIds ?? []).some((id) => cartCategoryIds.has(id));
  }
  return cartSubtotal >= Math.max(0, offer.minCartTotal);
}

function buildEligibleItem(
  offer: CheckoutUpsellOffer,
  product: CheckoutUpsellProduct,
): EligibleCheckoutUpsell | null {
  const stock = availableCheckoutUpsellStock(product);
  if (stock !== null && stock < 1) return null;

  const price = calculateCheckoutUpsellPrice({
    basePrice: Number(product.base_price),
    discountType: offer.discountType,
    discountValue: offer.discountValue,
  });
  if (price.listPrice <= 0) return null;
  if (price.hasDiscount && price.upsellPrice >= price.listPrice) return null;

  return {
    key: `${offer.id}:${product.id}`,
    offer,
    product,
    stock,
    quantity: 1,
    ...price,
  };
}

/**
 * Returns the offers that can be shown for the current cart:
 * the offer trigger must match (cart total, cart products or cart categories),
 * products already in the cart are skipped, and category targets return up to
 * `maxDisplayCount` in-stock products. Offers with `discountValue === 0` are
 * returned as regular-price suggestions; the others carry a guarded special price.
 */
export function resolveEligibleUpsells(
  offers: readonly CheckoutUpsellOffer[],
  cartSubtotal: number,
  cartLines: readonly CheckoutUpsellCartLine[],
  productsMap: CheckoutUpsellProductsMap,
): EligibleCheckoutUpsell[] {
  const subtotal = Number.isFinite(cartSubtotal) ? Math.max(0, cartSubtotal) : 0;
  const inCart = new Set(cartLines.map((line) => line.productId));

  const cartCategoryIds = new Set<string>();
  for (const line of cartLines) {
    const categoryId =
      line.categoryId ?? productFromMap(productsMap, line.productId)?.category_id ?? null;
    if (categoryId) cartCategoryIds.add(categoryId);
  }

  const eligible: EligibleCheckoutUpsell[] = [];

  for (const offer of offers) {
    if (!offer.active) continue;
    if (!matchesTrigger(offer, subtotal, inCart, cartCategoryIds)) continue;

    if ((offer.targetType ?? "product") === "category") {
      const categoryId = offer.targetCategoryId?.trim();
      if (!categoryId) continue;

      const limit = Math.max(
        1,
        Math.floor(offer.maxDisplayCount ?? DEFAULT_CHECKOUT_UPSELL_MAX_DISPLAY),
      );
      const candidates = allProductsFromMap(productsMap)
        .filter((product) => product.category_id === categoryId)
        .filter((product) => !inCart.has(product.id))
        .sort(
          (a, b) =>
            Number(a.base_price) - Number(b.base_price) || a.title.localeCompare(b.title, "tr"),
        );

      let shown = 0;
      for (const product of candidates) {
        if (shown >= limit) break;
        const item = buildEligibleItem(offer, product);
        if (!item) continue;
        eligible.push(item);
        shown += 1;
      }
      continue;
    }

    if (!offer.productId || inCart.has(offer.productId)) continue;
    const product = productFromMap(productsMap, offer.productId);
    if (!product) continue;

    const item = buildEligibleItem(offer, product);
    if (item) eligible.push(item);
  }

  return eligible;
}

function pickUpsellVariant(product: CheckoutUpsellProduct): CheckoutUpsellVariant | null {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (!product.has_variants || variants.length === 0) return null;
  return variants.find((variant) => Number(variant.stock_quantity) > 0) ?? variants[0] ?? null;
}

/**
 * Builds the cart line for an eligible offer. Discounted lines carry
 * `checkoutUpsell` metadata so the cart can restore the list price when the cart
 * later drops below the offer's threshold (see `applyCheckoutUpsellPriceGuard`).
 * Regular-price suggestions are added as plain lines.
 */
export function buildCheckoutUpsellCartLine(item: EligibleCheckoutUpsell): CartLine {
  const { offer, product, listPrice, upsellPrice, hasDiscount } = item;
  const variant = pickUpsellVariant(product);

  const variantStock =
    variant && variant.stock_quantity !== null && variant.stock_quantity !== undefined
      ? Number(variant.stock_quantity)
      : null;
  const stock = variantStock !== null && Number.isFinite(variantStock) ? variantStock : item.stock;

  const qtyCap = Math.max(1, Math.floor(offer.maxQty));
  const maxStock = stock === null ? qtyCap : Math.max(1, Math.min(Math.floor(stock), qtyCap));

  const variantLabel = variant
    ? [variant.color_name, variant.size].filter(Boolean).join(" / ") || null
    : null;

  const line: CartLine = {
    variantId: variant?.id ?? null,
    productId: product.id,
    slug: product.slug ?? "",
    title: product.title,
    image: product.image ?? null,
    colorName: variant?.color_name ?? null,
    size: variant?.size ?? null,
    variantLabel,
    price: upsellPrice,
    quantity: 1,
    maxStock,
    moq: 1,
    basePrice: listPrice,
    categoryId: product.category_id ?? null,
  };

  if (hasDiscount && upsellPrice < listPrice) {
    line.badgeLabel = CHECKOUT_UPSELL_BADGE;
    line.checkoutUpsell = {
      offerId: offer.id,
      listPrice,
      upsellPrice,
      minCartTotal: offer.minCartTotal,
    };
  }

  return line;
}
