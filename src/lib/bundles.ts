import type { CartLine } from "@/lib/cart-math";

export type BundleItem = {
  productId: string;
  quantity: number;
};

export type ProductBundle = {
  id: string;
  title: string;
  description: string;
  active: boolean;
  items: BundleItem[];
  discountType: "percent" | "fixed";
  discountValue: number;
  badgeText: string;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

export function normalizeBundles(raw: unknown): ProductBundle[] {
  if (!Array.isArray(raw)) return [];
  const result: ProductBundle[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj["id"] === "string" && obj["id"].trim() ? obj["id"].trim() : "";
    const title = typeof obj["title"] === "string" ? obj["title"].trim() : "";
    if (!id || !title) continue;

    const rawItems = Array.isArray(obj["items"]) ? obj["items"] : [];
    const byProduct = new Map<string, number>();
    for (const row of rawItems) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const productId = typeof r["productId"] === "string" ? r["productId"].trim() : "";
      const quantity = Math.max(1, Math.floor(Number(r["quantity"]) || 1));
      if (!productId) continue;
      byProduct.set(productId, (byProduct.get(productId) ?? 0) + quantity);
    }

    const items: BundleItem[] = [...byProduct.entries()].map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    const discountType = obj["discountType"] === "fixed" ? "fixed" : "percent";
    const rawVal = Number(obj["discountValue"]) || 0;
    const discountValue =
      discountType === "percent"
        ? round2(Math.min(100, Math.max(0, rawVal)))
        : round2(Math.max(0, rawVal));

    result.push({
      id,
      title,
      description: typeof obj["description"] === "string" ? obj["description"].trim() : "",
      active: obj["active"] !== false,
      items,
      discountType,
      discountValue,
      badgeText:
        typeof obj["badgeText"] === "string" && obj["badgeText"].trim()
          ? obj["badgeText"].trim()
          : "Paket Avantajı",
    });
  }

  return result;
}

export type BundlePriceSummary = {
  listTotal: number;
  bundlePrice: number;
  savings: number;
  isValid: boolean;
};

export function calculateBundlePrice(
  bundle: Pick<ProductBundle, "items" | "discountType" | "discountValue">,
  productsMap:
    | Map<string, { base_price: number }>
    | Record<string, { base_price: number } | undefined>,
): BundlePriceSummary {
  const getProduct = (id: string) =>
    productsMap instanceof Map ? productsMap.get(id) : productsMap[id];

  let listTotal = 0;
  let allFound = bundle.items.length >= 2;

  for (const item of bundle.items) {
    const prod = getProduct(item.productId);
    if (!prod) {
      allFound = false;
      continue;
    }
    listTotal += Number(prod.base_price) * Math.max(1, item.quantity);
  }

  listTotal = round2(listTotal);
  const discountAmount =
    bundle.discountType === "percent"
      ? round2((listTotal * Math.min(100, Math.max(0, bundle.discountValue))) / 100)
      : round2(Math.min(listTotal, Math.max(0, bundle.discountValue)));

  const bundlePrice = round2(Math.max(0, listTotal - discountAmount));
  const savings = round2(Math.max(0, listTotal - bundlePrice));

  return {
    listTotal,
    bundlePrice,
    savings,
    isValid: allFound,
  };
}

export type CartBundleDiscountResult = {
  totalDiscount: number;
  appliedBundles: {
    id: string;
    title: string;
    badgeText: string;
    discount: number;
  }[];
};

/**
 * Computes active bundle discounts for the current cart lines.
 * A bundle applies only when ALL its products are in the cart with at least the required quantities.
 */
export function calculateCartBundleDiscounts(
  bundles: readonly ProductBundle[],
  lines: readonly CartLine[],
): CartBundleDiscountResult {
  if (!bundles.length || !lines.length) {
    return { totalDiscount: 0, appliedBundles: [] };
  }

  const qtyByProduct = new Map<string, number>();
  const unitPriceByProduct = new Map<string, number>();

  for (const line of lines) {
    qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) ?? 0) + line.quantity);
    if (!unitPriceByProduct.has(line.productId)) {
      unitPriceByProduct.set(line.productId, line.price);
    }
  }

  const appliedBundles: CartBundleDiscountResult["appliedBundles"] = [];
  let totalDiscount = 0;

  for (const bundle of bundles) {
    if (!bundle.active || bundle.items.length < 2 || bundle.discountValue <= 0) continue;

    let possibleSets = Infinity;
    let bundleListTotal = 0;

    for (const item of bundle.items) {
      const inCart = qtyByProduct.get(item.productId) ?? 0;
      const req = Math.max(1, item.quantity);
      const sets = Math.floor(inCart / req);
      if (sets < 1) {
        possibleSets = 0;
        break;
      }
      possibleSets = Math.min(possibleSets, sets);
      bundleListTotal += (unitPriceByProduct.get(item.productId) ?? 0) * req;
    }

    if (possibleSets < 1 || !Number.isFinite(possibleSets) || bundleListTotal <= 0) continue;

    const perSetDiscount =
      bundle.discountType === "percent"
        ? round2((bundleListTotal * Math.min(100, bundle.discountValue)) / 100)
        : round2(Math.min(bundleListTotal, bundle.discountValue));

    const discount = round2(perSetDiscount * possibleSets);
    if (discount > 0) {
      totalDiscount = round2(totalDiscount + discount);
      appliedBundles.push({
        id: bundle.id,
        title: bundle.title,
        badgeText: bundle.badgeText,
        discount,
      });
    }
  }

  return { totalDiscount, appliedBundles };
}
