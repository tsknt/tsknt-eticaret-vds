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

export type CustomerGroup = {
  id: string;
  name: string;
  discountPercent: number;
  description: string;
};

export type CustomerGroupAssignment = {
  id: string;
  email: string;
  userId?: string | null;
  groupId: string;
};

export type CustomerProductPrice = {
  id: string;
  targetType: "user" | "group";
  targetId: string;
  email?: string;
  productId: string;
  specialPrice: number;
};

export type CorporatePricingConfig = {
  groups: CustomerGroup[];
  assignments: CustomerGroupAssignment[];
  productPrices: CustomerProductPrice[];
};

export const DEFAULT_CORPORATE_PRICING: CorporatePricingConfig = {
  groups: [],
  assignments: [],
  productPrices: [],
};

export function normalizeCorporatePricing(raw: unknown): CorporatePricingConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { groups: [], assignments: [], productPrices: [] };
  }
  const obj = raw as Record<string, unknown>;

  const groups: CustomerGroup[] = Array.isArray(obj["groups"])
    ? obj["groups"]
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
        .map((g) => ({
          id: typeof g["id"] === "string" && g["id"].trim() ? g["id"].trim() : "",
          name: typeof g["name"] === "string" ? g["name"].trim() : "",
          discountPercent: Math.min(100, Math.max(0, Number(g["discountPercent"]) || 0)),
          description: typeof g["description"] === "string" ? g["description"].trim() : "",
        }))
        .filter((g) => g.id && g.name)
    : [];

  const assignments: CustomerGroupAssignment[] = Array.isArray(obj["assignments"])
    ? obj["assignments"]
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
        .map((a) => ({
          id: typeof a["id"] === "string" && a["id"].trim() ? a["id"].trim() : "",
          email: typeof a["email"] === "string" ? a["email"].trim().toLowerCase() : "",
          userId: typeof a["userId"] === "string" ? a["userId"] : null,
          groupId: typeof a["groupId"] === "string" ? a["groupId"].trim() : "",
        }))
        .filter((a) => a.id && (a.email || a.userId) && a.groupId)
    : [];

  const productPrices: CustomerProductPrice[] = Array.isArray(obj["productPrices"])
    ? obj["productPrices"]
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => ({
          id: typeof p["id"] === "string" && p["id"].trim() ? p["id"].trim() : "",
          targetType: (p["targetType"] === "group" ? "group" : "user") as "user" | "group",
          targetId: typeof p["targetId"] === "string" ? p["targetId"].trim() : "",
          email: typeof p["email"] === "string" ? p["email"].trim().toLowerCase() : undefined,
          productId: typeof p["productId"] === "string" ? p["productId"].trim() : "",
          specialPrice: round2(Math.max(0, Number(p["specialPrice"]) || 0)),
        }))
        .filter((p) => p.id && p.productId && p.specialPrice > 0 && (p.targetId || p.email))
    : [];

  return { groups, assignments, productPrices };
}

export type EffectivePriceResult = {
  unitPrice: number;
  listPrice: number;
  isSpecialPrice: boolean;
  badgeLabel: string | null;
  activeTier: { minQty: number; unitPrice: number } | null;
};

/**
 * Resolves the effective unit price for a product:
 * Priority: Fixed special product price > Customer group discount (%) + tiered pricing > List / tiered price.
 */
export function resolveEffectiveUnitPrice(input: {
  basePrice: number;
  tierPrices?: readonly AnyTierPrice[] | null;
  quantity: number;
  customerGroup?: Pick<CustomerGroup, "discountPercent"> | null;
  specialProductPrice?: number | null;
}): EffectivePriceResult {
  const safeBase = Number.isFinite(input.basePrice) && input.basePrice > 0 ? round2(input.basePrice) : 0;
  const { unitPrice: tieredPrice, activeTier } = calculateTieredUnitPrice(
    safeBase,
    input.tierPrices,
    input.quantity,
  );

  if (
    input.specialProductPrice != null &&
    Number.isFinite(input.specialProductPrice) &&
    input.specialProductPrice > 0
  ) {
    const special = round2(input.specialProductPrice);
    return {
      unitPrice: special,
      listPrice: safeBase,
      isSpecialPrice: true,
      badgeLabel: "Kurumunuza Özel",
      activeTier,
    };
  }

  const groupRate = input.customerGroup?.discountPercent ?? 0;
  if (groupRate > 0) {
    const rateFactor = 1 - Math.min(100, Math.max(0, groupRate)) / 100;
    const discountedTiered = round2(tieredPrice * rateFactor);
    const discountedBase = round2(safeBase * rateFactor);
    const bestPrice = Math.min(tieredPrice, discountedBase, discountedTiered);
    const isSpecial = bestPrice < safeBase;
    return {
      unitPrice: bestPrice,
      listPrice: tieredPrice,
      isSpecialPrice: isSpecial,
      badgeLabel: isSpecial ? "Kurumunuza Özel" : null,
      activeTier,
    };
  }

  return {
    unitPrice: tieredPrice,
    listPrice: safeBase,
    isSpecialPrice: false,
    badgeLabel: null,
    activeTier,
  };
}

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
