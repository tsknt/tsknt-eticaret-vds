import type { Spec, StoreProduct } from "./store-data";
import { isInternalSpecKey } from "./product-meta";

export type SpecFilterSetting = { spec_key: string; label: string; is_visible: boolean };
export type SpecFacetOption = { value: string; count: number };
export type SpecFacetGroup = { key: string; label: string; options: SpecFacetOption[] };
export type DetectedSpec = { key: string; productCount: number; valueCount: number };

const MAX_SPEC_LENGTH = 120;

function readSpec(raw: unknown): Spec | null {
  if (!raw || typeof raw !== "object") return null;
  const { key, value } = raw as Partial<Spec>;
  if (typeof key !== "string" || typeof value !== "string") return null;
  const trimmedKey = key.trim();
  if (isInternalSpecKey(trimmedKey)) return null;
  const trimmedValue = value.trim();
  if (!trimmedKey || !trimmedValue || trimmedKey.length > MAX_SPEC_LENGTH) return null;
  return { key: trimmedKey, value: trimmedValue };
}

/** Validates the `spec` search param into a trimmed key/value map; drops empty or non-string entries. */
export function normalizeSpecSelection(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries: [string, string][] = [];
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    if (typeof rawValue !== "string") continue;
    const key = rawKey.trim().slice(0, MAX_SPEC_LENGTH);
    const specValue = rawValue.trim().slice(0, MAX_SPEC_LENGTH);
    if (!key || !specValue) continue;
    entries.push([key, specValue]);
  }
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** Facets for the storefront: auto-detected spec keys of the given products, minus hidden/empty ones. */
export function buildSpecFacets(
  products: StoreProduct[],
  settings: SpecFilterSetting[],
): SpecFacetGroup[] {
  const visibility = new Map(settings.map((setting) => [setting.spec_key, setting]));
  const groups = new Map<string, Map<string, number>>();
  for (const product of products) {
    const seen = new Set<string>();
    for (const raw of product.specifications) {
      const spec = readSpec(raw);
      if (!spec || seen.has(spec.key)) continue;
      seen.add(spec.key);
      if (visibility.get(spec.key)?.is_visible === false) continue;
      const options = groups.get(spec.key) ?? new Map<string, number>();
      options.set(spec.value, (options.get(spec.value) ?? 0) + 1);
      groups.set(spec.key, options);
    }
  }
  return [...groups.entries()]
    .map(([key, options]) => ({
      key,
      label: visibility.get(key)?.label.trim() || key,
      options: [...options.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "tr")),
    }))
    .filter((group) => group.options.length > 0)
    .sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/** Every selected key must exist on the product with the exact selected value. */
export function matchesSpecFilters(
  product: StoreProduct,
  selected: Record<string, string> | undefined,
): boolean {
  if (!selected) return true;
  return Object.entries(selected).every(([key, value]) =>
    product.specifications.some((raw) => {
      const spec = readSpec(raw);
      return spec?.key === key && spec.value === value;
    }),
  );
}

/** Admin helper: auto-detected spec keys with product and distinct value counts. */
export function detectSpecKeys(products: { specifications: unknown }[]): DetectedSpec[] {
  const map = new Map<string, { productCount: number; values: Set<string> }>();
  for (const product of products) {
    if (!Array.isArray(product.specifications)) continue;
    const seen = new Set<string>();
    for (const raw of product.specifications) {
      const spec = readSpec(raw);
      if (!spec) continue;
      const entry = map.get(spec.key) ?? { productCount: 0, values: new Set<string>() };
      entry.values.add(spec.value);
      if (!seen.has(spec.key)) {
        entry.productCount += 1;
        seen.add(spec.key);
      }
      map.set(spec.key, entry);
    }
  }
  return [...map.entries()]
    .map(([key, entry]) => ({
      key,
      productCount: entry.productCount,
      valueCount: entry.values.size,
    }))
    .sort((a, b) => a.key.localeCompare(b.key, "tr"));
}

/**
 * Kategori bazlı özellik adı önerileri: aynı kategorideki diğer ürünlerde daha
 * önce kullanılmış spec anahtarlarını kullanım sıklığına göre döndürür, böylece
 * admin aynı özelliği ("Malzeme") her üründe tutarlı adla girer.
 */
export function suggestedSpecKeysForCategory(
  products: Array<{ category_id: string | null; specifications: unknown }>,
  categoryId: string | null,
  excludeKeys: readonly string[] = [],
): { key: string; count: number }[] {
  const exclude = new Set(excludeKeys.map((k) => k.trim().toLocaleLowerCase("tr")));
  const counts = new Map<string, number>();
  for (const product of products) {
    if (categoryId && product.category_id !== categoryId) continue;
    if (!Array.isArray(product.specifications)) continue;
    const seen = new Set<string>();
    for (const raw of product.specifications) {
      const spec = readSpec(raw);
      if (!spec || seen.has(spec.key)) continue;
      seen.add(spec.key);
      if (exclude.has(spec.key.toLocaleLowerCase("tr"))) continue;
      counts.set(spec.key, (counts.get(spec.key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "tr"));
}
