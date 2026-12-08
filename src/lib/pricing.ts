import type { PriceTier } from "@/lib/product-meta";

export type TierPriceRow = {
  min_qty: number;
  unit_price: number;
};

export type AnyTierPrice = TierPriceRow | PriceTier;

export type TieredPriceResult = {
  unitPrice: number;
  activeTier: { minQty: number; unitPrice: number } | null;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

function normalizeTierRow(basePrice: number, row: AnyTierPrice): { minQty: number; unitPrice: number } | null {
  const minQty = Math.floor(
    "min_qty" in row ? Number(row.min_qty) : Number(row.minQty),
  );
  if (!Number.isFinite(minQty) || minQty < 1) return null;

  if ("unit_price" in row) {
    const u = Number(row.unit_price);
    if (!Number.isFinite(u) || u <= 0) return null;
    return { minQty, unitPrice: round2(u) };
  }

  if (row.unitPrice !== null && Number.isFinite(row.unitPrice) && row.unitPrice > 0) {
    return { minQty, unitPrice: round2(row.unitPrice) };
  }
  if (Number.isFinite(row.discountPercent) && row.discountPercent > 0) {
    const discounted = basePrice * (1 - Math.min(100, row.discountPercent) / 100);
    return { minQty, unitPrice: round2(Math.max(0.01, discounted)) };
  }
  return null;
}

/**
 * Calculates the effective unit price for a given quantity using tiered pricing.
 * Picks the highest tier whose min_qty <= quantity.
 */
export function calculateTieredUnitPrice(
  basePrice: number,
  tierPrices: readonly AnyTierPrice[] | null | undefined,
  quantity: number,
): TieredPriceResult {
  const safeBase = Number.isFinite(basePrice) && basePrice > 0 ? round2(basePrice) : 0;
  const safeQty = Math.max(1, Math.floor(Number.isFinite(quantity) ? quantity : 1));

  if (!tierPrices || tierPrices.length === 0) {
    return { unitPrice: safeBase, activeTier: null };
  }

  const normalized = tierPrices
    .map((row) => normalizeTierRow(safeBase, row))
    .filter((row): row is { minQty: number; unitPrice: number } => row !== null)
    .sort((a, b) => a.minQty - b.minQty);

  let activeTier: { minQty: number; unitPrice: number } | null = null;
  for (const tier of normalized) {
    if (safeQty >= tier.minQty) {
      activeTier = tier;
    }
  }

  return {
    unitPrice: activeTier ? activeTier.unitPrice : safeBase,
    activeTier,
  };
}
