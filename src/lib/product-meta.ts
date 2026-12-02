import type { Spec } from "@/lib/store-data";

export type PriceMode = "manual" | "xml";

export type PriceTier = {
  minQty: number;
  unitPrice: number | null;
  discountPercent: number;
};

export type ProductMeta = {
  seoTitle: string;
  seoDescription: string;
  priceMode: PriceMode;
  supplier: string;
  marginPercent: number;
  moq: number;
  priceTiers: PriceTier[];
};

export const DEFAULT_PRODUCT_META: ProductMeta = {
  seoTitle: "",
  seoDescription: "",
  priceMode: "xml",
  supplier: "",
  marginPercent: 0,
  moq: 1,
  priceTiers: [],
};

const PREFIX = "_meta_";
const KEYS = {
  seoTitle: `${PREFIX}seo_title`,
  seoDescription: `${PREFIX}seo_description`,
  priceMode: `${PREFIX}price_mode`,
  supplier: `${PREFIX}supplier`,
  marginPercent: `${PREFIX}margin_percent`,
  moq: `${PREFIX}moq`,
  priceTiers: `${PREFIX}price_tiers`,
} as const;

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function isInternalSpecKey(key: string): boolean {
  return key.trim().toLocaleLowerCase("tr").startsWith(PREFIX);
}

const SENSITIVE_KEYS = new Set<string>([KEYS.priceMode, KEYS.supplier, KEYS.marginPercent]);

export function isSensitiveSpecKey(key: string): boolean {
  return SENSITIVE_KEYS.has(key.trim().toLocaleLowerCase("tr"));
}

export function normalizePriceMode(value: unknown): PriceMode {
  return value === "manual" || value === "xml" ? value : DEFAULT_PRODUCT_META.priceMode;
}

export function normalizeMarginPercent(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1000, Math.max(0, n)) : 0;
}

/** MOQ is a whole number between 1 and 100000 with a safe fallback. */
export function normalizeB2BMinQuantity(value: unknown): number {
  if (value === null || value === undefined || value === "") return 1;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return 1;
  return Math.min(100000, Math.max(1, n));
}

/** Reads and validates tiered prices; only tiers with minQty >= 2 and a real value survive. */
export function normalizePriceTiers(value: unknown): PriceTier[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return [];
    try {
      raw = JSON.parse(text);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const byMinQty = new Map<number, PriceTier>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;

    const minQty = Math.floor(Number(row["minQty"]));
    if (!Number.isFinite(minQty) || minQty < 2 || minQty > 100000) continue;

    const unitRaw = row["unitPrice"];
    const unitNumber =
      unitRaw === null || unitRaw === undefined || unitRaw === "" ? Number.NaN : Number(unitRaw);
    const unitPrice =
      Number.isFinite(unitNumber) && unitNumber > 0 ? round2(unitNumber) : null;

    const percentNumber = Number(row["discountPercent"]);
    const discountPercent = Number.isFinite(percentNumber)
      ? round2(Math.min(100, Math.max(0, percentNumber)))
      : 0;

    if (unitPrice === null && discountPercent <= 0) continue;
    byMinQty.set(minQty, { minQty, unitPrice, discountPercent });
  }

  return [...byMinQty.values()].sort((a, b) => a.minQty - b.minQty);
}

export function splitProductSpecifications(raw: unknown): { specs: Spec[]; meta: ProductMeta } {
  const specs: Spec[] = [];
  const values = new Map<string, string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const { key, value } = item as { key?: unknown; value?: unknown };
      if (typeof key !== "string") continue;
      const text = asText(value);
      if (isInternalSpecKey(key)) {
        values.set(key.trim().toLocaleLowerCase("tr"), text);
      } else {
        specs.push({ key, value: text });
      }
    }
  }
  return {
    specs,
    meta: {
      seoTitle: values.get(KEYS.seoTitle) ?? "",
      seoDescription: values.get(KEYS.seoDescription) ?? "",
      priceMode: normalizePriceMode(values.get(KEYS.priceMode)),
      supplier: values.get(KEYS.supplier) ?? "",
      marginPercent: normalizeMarginPercent(values.get(KEYS.marginPercent)),
      moq: normalizeB2BMinQuantity(values.get(KEYS.moq)),
      priceTiers: normalizePriceTiers(values.get(KEYS.priceTiers)),
    },
  };
}

export function mergeProductSpecifications(specs: readonly Spec[], meta: ProductMeta): Spec[] {
  const visible = specs.filter((spec) => !isInternalSpecKey(spec.key));
  return [
    ...visible.map((spec) => ({ key: spec.key, value: spec.value })),
    { key: KEYS.seoTitle, value: meta.seoTitle.trim() },
    { key: KEYS.seoDescription, value: meta.seoDescription.trim() },
    { key: KEYS.priceMode, value: meta.priceMode },
    { key: KEYS.supplier, value: meta.supplier.trim() },
    { key: KEYS.marginPercent, value: String(normalizeMarginPercent(meta.marginPercent)) },
    { key: KEYS.moq, value: String(normalizeB2BMinQuantity(meta.moq)) },
    { key: KEYS.priceTiers, value: JSON.stringify(normalizePriceTiers(meta.priceTiers)) },
  ];
}

/**
 * B2B unit price for a quantity: the highest matching minQty tier wins.
 * A positive fixed unitPrice overrides the percentage discount.
 */
export function resolveB2BUnitPrice(
  baseUnitPrice: number,
  quantity: number,
  tiers: readonly PriceTier[],
): number {
  const base = Number.isFinite(baseUnitPrice) ? baseUnitPrice : 0;
  let best: PriceTier | null = null;
  for (const tier of tiers) {
    if (!Number.isFinite(tier.minQty) || quantity < tier.minQty) continue;
    if (!best || tier.minQty > best.minQty) best = tier;
  }
  if (!best) return base;
  if (best.unitPrice !== null && best.unitPrice > 0) return round2(best.unitPrice);
  const percent = Math.min(100, Math.max(0, best.discountPercent));
  return round2(base * (1 - percent / 100));
}

/** True only for an explicit manual price lock; legacy products without metadata stay on auto flow. */
export function isPriceLocked(raw: unknown): boolean {
  if (!Array.isArray(raw)) return false;
  return raw.some(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as { key?: unknown }).key === KEYS.priceMode &&
      (item as { value?: unknown }).value === "manual",
  );
}

/** Per-product margin override for automatic XML pricing; null means use supplier pricing rules. */
export function productMarginPercent(raw: unknown): number | null {
  if (!Array.isArray(raw)) return null;
  let mode: PriceMode | null = null;
  let margin: number | null = null;
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { key, value } = item as { key?: unknown; value?: unknown };
    if (key === KEYS.priceMode) mode = normalizePriceMode(value);
    if (key === KEYS.marginPercent && value !== "") margin = normalizeMarginPercent(value);
  }
  return mode === "xml" && margin != null ? margin : null;
}

export function calculateAutoPrice(cost: number, marginPercent: number): number {
  const safeCost = Math.max(0, Number.isFinite(cost) ? cost : 0);
  return Math.round(safeCost * (1 + normalizeMarginPercent(marginPercent) / 100) * 100) / 100;
}
