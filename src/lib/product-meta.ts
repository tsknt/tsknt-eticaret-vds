import type { Spec } from "@/lib/store-data";

export type PriceMode = "manual" | "xml";

export type ProductMeta = {
  seoTitle: string;
  seoDescription: string;
  priceMode: PriceMode;
  supplier: string;
  marginPercent: number;
};

export const DEFAULT_PRODUCT_META: ProductMeta = {
  seoTitle: "",
  seoDescription: "",
  priceMode: "xml",
  supplier: "",
  marginPercent: 0,
};

const PREFIX = "_meta_";
const KEYS = {
  seoTitle: `${PREFIX}seo_title`,
  seoDescription: `${PREFIX}seo_description`,
  priceMode: `${PREFIX}price_mode`,
  supplier: `${PREFIX}supplier`,
  marginPercent: `${PREFIX}margin_percent`,
} as const;

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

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
  ];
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
