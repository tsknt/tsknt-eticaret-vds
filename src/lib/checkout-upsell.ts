import type { CartLine } from "@/lib/cart-math";
import { formatTRY } from "@/lib/format";

/**
 * Kasa Önü İndirimleri (Checkout Upsell)
 *
 * A checkout upsell offer advertises one product just above the order summary and,
 * when added from that box, the product goes into the cart at a special price.
 * Offers live in `store_settings.homepage_config.checkout_upsells` so no schema
 * change is required and the rest of the storefront keeps working untouched.
 */
export type CheckoutUpsellDiscountType = "percent" | "fixed";

export type CheckoutUpsellOffer = {
  id: string;
  active: boolean;
  /** Campaign headline, e.g. "Siparişinize Özel Kasa Önü Fırsatı". */
  title: string;
  subtitle: string;
  productId: string;
  /** Minimum cart subtotal (TL) required for the offer. `0` shows it on every cart. */
  minCartTotal: number;
  discountType: CheckoutUpsellDiscountType;
  discountValue: number;
  /** Maximum quantity the customer may add from the upsell box. */
  maxQty: number;
};

export const DEFAULT_CHECKOUT_UPSELL_TITLE = "Siparişinize Özel Kasa Önü Fırsatı";
export const CHECKOUT_UPSELL_BADGE = "Kasa Önü Fırsatı";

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
  stock_quantity?: number | null;
  has_variants?: boolean | null;
  variants?: readonly CheckoutUpsellVariant[] | null;
};

export type CheckoutUpsellProductsMap =
  | ReadonlyMap<string, CheckoutUpsellProduct>
  | Record<string, CheckoutUpsellProduct | undefined>;

export type CheckoutUpsellPrice = {
  listPrice: number;
  upsellPrice: number;
  savings: number;
  discountLabel: string;
};

export type EligibleCheckoutUpsell = CheckoutUpsellPrice & {
  offer: CheckoutUpsellOffer;
  product: CheckoutUpsellProduct;
  /** Available stock, or `null` when the product data does not report stock. */
  stock: number | null;
  quantity: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

export function normalizeCheckoutUpsells(raw: unknown): CheckoutUpsellOffer[] {
  if (!Array.isArray(raw)) return [];

  const offers: CheckoutUpsellOffer[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;

    const id = typeof obj["id"] === "string" ? obj["id"].trim() : "";
    const productId = typeof obj["productId"] === "string" ? obj["productId"].trim() : "";
    if (!id || !productId) continue;

    const discountType: CheckoutUpsellDiscountType =
      obj["discountType"] === "fixed" ? "fixed" : "percent";
    const rawValue = Number(obj["discountValue"]) || 0;
    const discountValue =
      discountType === "percent"
        ? round2(Math.min(100, Math.max(0, rawValue)))
        : round2(Math.max(0, rawValue));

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
    });
  }

  return offers;
}

/** Applies a percent/fixed offer discount to the product's list price. */
export function calculateCheckoutUpsellPrice(input: {
  basePrice: number;
  discountType: CheckoutUpsellDiscountType;
  discountValue: number;
}): CheckoutUpsellPrice {
  const basePrice = Number(input.basePrice);
  const listPrice = round2(Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0);
  const rawValue = Number(input.discountValue);
  const value = Number.isFinite(rawValue) ? rawValue : 0;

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

function productFromMap(
  productsMap: CheckoutUpsellProductsMap,
  productId: string,
): CheckoutUpsellProduct | undefined {
  return productsMap instanceof Map ? productsMap.get(productId) : productsMap[productId];
}

/**
 * Returns the active offers that can be shown for the current cart:
 * the cart must reach the offer's minimum total, the product must not already be
 * in the cart, and the computed upsell price must be a real discount.
 * `cartSubtotal` is the cart subtotal before campaigns/coupons.
 */
export function resolveEligibleUpsells(
  offers: readonly CheckoutUpsellOffer[],
  cartSubtotal: number,
  cartLines: readonly Pick<CartLine, "productId">[],
  productsMap: CheckoutUpsellProductsMap,
): EligibleCheckoutUpsell[] {
  const subtotal = Number.isFinite(cartSubtotal) ? Math.max(0, cartSubtotal) : 0;
  const inCart = new Set(cartLines.map((line) => line.productId));

  const eligible: EligibleCheckoutUpsell[] = [];
  for (const offer of offers) {
    if (!offer.active || offer.discountValue <= 0) continue;
    if (subtotal < Math.max(0, offer.minCartTotal)) continue;
    if (inCart.has(offer.productId)) continue;

    const product = productFromMap(productsMap, offer.productId);
    if (!product) continue;

    const stock = availableCheckoutUpsellStock(product);
    if (stock !== null && stock < 1) continue;

    const price = calculateCheckoutUpsellPrice({
      basePrice: Number(product.base_price),
      discountType: offer.discountType,
      discountValue: offer.discountValue,
    });
    if (price.listPrice <= 0 || price.upsellPrice >= price.listPrice) continue;

    eligible.push({
      offer,
      product,
      stock,
      quantity: 1,
      ...price,
    });
  }

  return eligible;
}

function pickUpsellVariant(product: CheckoutUpsellProduct): CheckoutUpsellVariant | null {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (!product.has_variants || variants.length === 0) return null;
  return variants.find((variant) => Number(variant.stock_quantity) > 0) ?? variants[0] ?? null;
}

/**
 * Builds the cart line for an eligible offer. The line carries `checkoutUpsell`
 * metadata so the cart can restore the list price when the cart later drops below
 * the offer's minimum total (see `applyCheckoutUpsellPriceGuard`).
 */
export function buildCheckoutUpsellCartLine(item: EligibleCheckoutUpsell): CartLine {
  const { offer, product, listPrice, upsellPrice } = item;
  const variant = pickUpsellVariant(product);

  const variantStock =
    variant && variant.stock_quantity !== null && variant.stock_quantity !== undefined
      ? Number(variant.stock_quantity)
      : null;
  const stock = variantStock !== null && Number.isFinite(variantStock) ? variantStock : item.stock;

  const qtyCap = Math.max(1, Math.floor(offer.maxQty));
  const maxStock =
    stock === null ? qtyCap : Math.max(1, Math.min(Math.floor(stock), qtyCap));

  const variantLabel = variant
    ? [variant.color_name, variant.size].filter(Boolean).join(" / ") || null
    : null;

  return {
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
    badgeLabel: CHECKOUT_UPSELL_BADGE,
    checkoutUpsell: {
      offerId: offer.id,
      listPrice,
      upsellPrice,
      minCartTotal: offer.minCartTotal,
    },
  };
}
