import {
  attributeCombinations,
  attributesToLegacy,
  type AttributeGroup,
  type VariantAttributes,
} from "./variant-attributes";

export const CRITICAL_STOCK = 5;

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };

/** URL-friendly slug that maps Turkish letters to ASCII (Dış Giyim -> dis-giyim). */
export function slugify(input: string): string {
  return input
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => TR_MAP[ch] ?? ch)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Discount % from list price to sale price, rounded; null when there is no real discount. */
export function discountPercent(price: number, compareAt: number | null | undefined): number | null {
  if (!compareAt || compareAt <= price || price < 0) return null;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export type VariantDraft = {
  id?: string;
  color_name: string;
  color_hex: string;
  size: string;
  stock_quantity: number;
  sku: string;
  price_override: string;
  attributes: VariantAttributes;
  compare_at_price: string;
  is_active: boolean;
  image_url: string;
};

/** Every colour × size combination as new variant rows. */
export function buildVariantMatrix(
  colors: { name: string; hex: string }[],
  sizes: string[],
  baseSku: string,
): VariantDraft[] {
  const cs = colors.length ? colors : [{ name: "", hex: "#000000" }];
  const ss = sizes.length ? sizes : [""];
  return cs.flatMap((c) =>
    ss.map((s) => ({
      color_name: c.name,
      color_hex: c.hex,
      size: s,
      stock_quantity: 0,
      price_override: "",
      sku: [baseSku, slugify(c.name).slice(0, 3).toUpperCase(), s.toUpperCase()].filter(Boolean).join("-"),
      attributes: {} as VariantAttributes,
      compare_at_price: "",
      is_active: true,
      image_url: "",
    })),
  );
}

function variantSku(baseSku: string, attributes: VariantAttributes): string {
  const parts = [baseSku];
  for (const value of Object.values(attributes)) {
    const part = slugify(value).slice(0, 3).toUpperCase();
    if (part) parts.push(part);
  }
  return parts.filter(Boolean).join("-");
}

/** Cartesian product of any number of attribute groups, ready for the admin matrix table. */
export function buildAttributeMatrix(groups: AttributeGroup[], baseSku: string): VariantDraft[] {
  return attributeCombinations(groups).map((attributes) => {
    const legacy = attributesToLegacy(attributes);
    return {
      color_name: legacy.color_name,
      color_hex: "",
      size: legacy.size,
      stock_quantity: 0,
      price_override: "",
      sku: variantSku(baseSku, attributes),
      attributes,
      compare_at_price: "",
      is_active: true,
      image_url: "",
    };
  });
}
