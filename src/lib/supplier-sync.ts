import { columnSamples, guessMapping, parseNumber, round2, splitCategory } from "./import-export";

/** Storefront field <- supplier XML column name (not index) so feed order changes do not break mappings. */
export type SupplierMapping = {
  sku?: string;
  title?: string;
  price?: string;
  stock?: string;
  category?: string;
  brand?: string;
  image?: string;
  gallery?: string[];
  description?: string;
  specs?: { key: string; value: string }[];
};

export const SUPPLIER_FIELDS = [
  { key: "sku", label: "SKU / Barkod", required: true },
  { key: "title", label: "Ürün Adı", required: true },
  { key: "price", label: "Alış Fiyatı", required: true },
  { key: "stock", label: "Stok", required: false },
  { key: "category", label: "Kategori", required: false },
  { key: "brand", label: "Marka", required: false },
  { key: "image", label: "Ana Görsel", required: false },
  { key: "description", label: "Açıklama", required: false },
] as const;

export type SupplierFieldKey = (typeof SUPPLIER_FIELDS)[number]["key"];

const TR_MAP: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  İ: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  Ç: "c",
  Ğ: "g",
  Ö: "o",
  Ş: "s",
  Ü: "u",
};
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => TR_MAP[c] ?? c)
    .replace(/[^a-z0-9]/g, "");
const leaf = (h: string) => {
  const last = h.split(">").pop() ?? h;
  return norm(last.replace(/^\s*@/, "").replace(/\[(\d+)\]/, (_, n) => (n === "0" ? "" : n)));
};
const isUrl = (u: string) => /^https?:\/\//i.test(u);

/** Sanitizes the jsonb mapping saved on `suppliers.mapping`. */
export function normalizeSupplierMapping(raw: unknown): SupplierMapping {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: SupplierMapping = {};
  for (const field of SUPPLIER_FIELDS) {
    const value = obj[field.key];
    if (typeof value === "string" && value.trim()) out[field.key] = value.trim();
  }
  const gallery = Array.isArray(obj["gallery"])
    ? obj["gallery"]
        .filter((value): value is string => typeof value === "string" && !!value.trim())
        .map((value) => value.trim())
    : [];
  if (gallery.length) out.gallery = [...new Set(gallery)];
  const specs = Array.isArray(obj["specs"])
    ? obj["specs"].flatMap((pair) => {
        if (!pair || typeof pair !== "object") return [];
        const { key, value } = pair as Record<string, unknown>;
        return typeof key === "string" && key.trim() && typeof value === "string" && value.trim()
          ? [{ key: key.trim(), value: value.trim() }]
          : [];
      })
    : [];
  if (specs.length) out.specs = specs;
  return out;
}

/** Auto-detects column names for the common supplier tag layouts, including name/value spec pairs. */
export function suggestSupplierMapping(header: string[], samples?: string[]): SupplierMapping {
  const base = guessMapping(header, samples);
  const pick = (index: number | undefined) => (index != null ? header[index] : undefined);
  const out: SupplierMapping = {};
  for (const field of ["sku", "title", "price", "stock", "category", "description"] as const) {
    const name = pick(base[field]);
    if (name) out[field] = name;
  }
  const image = pick(base.image);
  if (image) out.image = image;
  const gallery = (base.gallery ?? [])
    .map((index) => header[index])
    .filter((name): name is string => !!name);
  if (gallery.length) out.gallery = gallery;

  const brandAliases = ["brand", "marka", "brandname", "markasi", "uretici", "manufacturer"];
  const brandIndex = header.findIndex(
    (h, i) => (!samples || !!samples[i]?.trim()) && brandAliases.includes(leaf(h)),
  );
  if (brandIndex >= 0) out.brand = header[brandIndex]!;

  const keyLeaves = ["name", "adi", "ozellik", "ozellikadi", "key"];
  const valueLeaves = ["value", "deger", "ozellikdegeri", "val"];
  const specs: { key: string; value: string }[] = [];
  header.forEach((h, i) => {
    if (!keyLeaves.includes(leaf(h))) return;
    const prefix = h.split(" > ").slice(0, -1).join(" > ");
    const valueIndex = header.findIndex(
      (candidate, ci) =>
        ci !== i &&
        (!samples || !!samples[ci]?.trim()) &&
        candidate.split(" > ").slice(0, -1).join(" > ") === prefix &&
        valueLeaves.includes(leaf(candidate)),
    );
    if (valueIndex >= 0) specs.push({ key: h, value: header[valueIndex]! });
  });
  if (specs.length) out.specs = specs;
  return out;
}

export type SupplierFeedRow = {
  record: number;
  sku: string;
  title: string;
  cost: number;
  stock: number;
  categoryPath: string[];
  brand: string | null;
  images: string[];
  description: string | null;
  specs: { key: string; value: string }[];
  errors: string[];
};

/** Builds normalized supplier rows from a flattened XML grid using column-name mapping. */
export function parseSupplierRows(grid: string[][], mapping: SupplierMapping): SupplierFeedRow[] {
  const [header = [], ...rows] = grid;
  const index = new Map<string, number>();
  header.forEach((h, i) => {
    if (!index.has(h)) index.set(h, i);
  });
  const cell = (cells: string[], name: string | undefined) => {
    if (name == null) return "";
    const i = index.get(name);
    return i == null ? "" : (cells[i] ?? "").trim();
  };
  return rows.flatMap((cells, i) => {
    if (cells.every((c) => !c?.trim())) return [];
    const errors: string[] = [];
    const sku = cell(cells, mapping.sku);
    const title = cell(cells, mapping.title);
    const cost = parseNumber(cell(cells, mapping.price));
    const rawStock = cell(cells, mapping.stock);
    const stock = rawStock ? parseNumber(rawStock) : 0;
    if (!sku) errors.push("SKU boş");
    if (!title) errors.push("Ürün adı boş");
    if (cost == null || cost < 0) errors.push("Alış fiyatı geçersiz");
    if (stock == null) errors.push("Stok geçersiz");
    const categoryPath = splitCategory(cell(cells, mapping.category));
    const images = [
      ...new Set(
        [
          cell(cells, mapping.image),
          ...(mapping.gallery ?? []).map((name) => cell(cells, name)),
        ].filter(isUrl),
      ),
    ];
    const specs: { key: string; value: string }[] = [];
    for (const pair of mapping.specs ?? []) {
      const key = cell(cells, pair.key);
      const value = cell(cells, pair.value);
      if (key && value && !specs.some((spec) => spec.key === key)) specs.push({ key, value });
    }
    return [
      {
        record: i + 2,
        sku,
        title,
        cost: cost ?? 0,
        stock: Math.max(0, Math.floor(stock ?? 0)),
        categoryPath,
        brand: cell(cells, mapping.brand) || null,
        images,
        description: cell(cells, mapping.description) || null,
        specs,
        errors,
      },
    ];
  });
}

export type SupplierPricingConfig = {
  default_markup_percent: number;
  default_markup_fixed: number;
  vat_percent: number;
};

export type PricingRuleInput = {
  id?: string;
  name?: string;
  supplier_id: string | null;
  category_id: string | null;
  cost_min: number | null;
  cost_max: number | null;
  markup_percent: number;
  fixed_markup: number;
  priority: number;
  is_active: boolean;
};

export type PriceBreakdown = {
  salePrice: number;
  markupPercent: number;
  fixedMarkup: number;
  vatPercent: number;
  ruleId: string | null;
  ruleName: string | null;
};

const ruleSpecificity = (rule: PricingRuleInput) =>
  (rule.category_id ? 2 : 0) + (rule.supplier_id ? 1 : 0);

/** Lower `priority` wins; on ties the more specific rule (category > supplier > global) wins. */
export function selectPricingRule(
  cost: number,
  supplierId: string,
  categoryIds: (string | null | undefined)[],
  rules: PricingRuleInput[],
): PricingRuleInput | null {
  const categories = new Set(categoryIds.filter((id): id is string => !!id));
  const matches = rules.filter(
    (rule) =>
      rule.is_active &&
      (rule.supplier_id == null || rule.supplier_id === supplierId) &&
      (rule.category_id == null || categories.has(rule.category_id)) &&
      (rule.cost_min == null || cost >= rule.cost_min) &&
      (rule.cost_max == null || cost <= rule.cost_max),
  );
  matches.sort(
    (a, b) =>
      a.priority - b.priority ||
      ruleSpecificity(b) - ruleSpecificity(a) ||
      String(a.id ?? "").localeCompare(String(b.id ?? "")),
  );
  return matches[0] ?? null;
}

/** Sale price = (cost + cost×markup% + fixed markup) × (1 + VAT%). */
export function calculateSalePrice(
  cost: number,
  supplier: SupplierPricingConfig,
  rules: PricingRuleInput[],
  supplierId: string,
  categoryIds: (string | null | undefined)[],
): PriceBreakdown {
  const safeCost = Math.max(0, Number.isFinite(cost) ? cost : 0);
  const rule = selectPricingRule(safeCost, supplierId, categoryIds, rules);
  const markupPercent = rule ? rule.markup_percent : supplier.default_markup_percent;
  const fixedMarkup = rule ? rule.fixed_markup : supplier.default_markup_fixed;
  const vatPercent = supplier.vat_percent;
  const net = safeCost * (1 + markupPercent / 100) + fixedMarkup;
  return {
    salePrice: Math.max(0, round2(net * (1 + vatPercent / 100))),
    markupPercent,
    fixedMarkup,
    vatPercent,
    ruleId: rule?.id ?? null,
    ruleName: rule?.name ?? null,
  };
}

/** Sample values for mapping dropdowns (first non-empty cell per column). */
export function supplierColumnSamples(grid: string[][]): string[] {
  return columnSamples(grid);
}
