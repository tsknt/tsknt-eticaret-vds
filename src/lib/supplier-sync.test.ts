import { describe, expect, it } from "vitest";
import {
  calculateSalePrice,
  normalizeSupplierMapping,
  parseSupplierRows,
  selectPricingRule,
  suggestSupplierMapping,
  type PricingRuleInput,
} from "./supplier-sync";

const header = [
  "UrunKodu", "Ad", "BayiFiyati", "Stok", "Kategori", "Marka",
  "Resimler > Resim[0]", "Resimler > Resim[1]",
  "filtreler > filtre[0] > name", "filtreler > filtre[0] > value",
];

const grid = [
  header,
  ["869", "Kolye", "249,90", "9", "Takı > Kolye", "Aurarts", "https://a/1.jpg", "https://a/2.jpg", "Taş", "Zirkon"],
  ["870", "Küpe", "99", "", "Takı > Küpe", "", "https://a/3.jpg", "", "Renk", "Altın"],
  ["", "Bozuk", "10", "1", "", "", "", "", "", ""],
];

describe("supplier mapping", () => {
  it("normalizes saved json mappings", () => {
    expect(normalizeSupplierMapping({
      sku: " Kod ", title: "", price: 5, gallery: [" A ", "A", 3], specs: [{ key: " Taş ", value: " Zirkon " }, { key: "" }],
    })).toEqual({ sku: "Kod", gallery: ["A"], specs: [{ key: "Taş", value: "Zirkon" }] });
    expect(normalizeSupplierMapping("nope")).toEqual({});
  });

  it("suggests column names for common supplier tags", () => {
    const mapping = suggestSupplierMapping(header, header.map((_, i) => grid[1]?.[i] ?? ""));
    expect(mapping).toMatchObject({
      sku: "UrunKodu", title: "Ad", price: "BayiFiyati", stock: "Stok",
      category: "Kategori", brand: "Marka", image: "Resimler > Resim[0]",
      gallery: ["Resimler > Resim[1]"],
      specs: [{ key: "filtreler > filtre[0] > name", value: "filtreler > filtre[0] > value" }],
    });
  });

  it("builds normalized rows with category path, images and specs", () => {
    const rows = parseSupplierRows(grid, suggestSupplierMapping(header));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      record: 2, sku: "869", title: "Kolye", cost: 249.9, stock: 9,
      categoryPath: ["Takı", "Kolye"], brand: "Aurarts",
      images: ["https://a/1.jpg", "https://a/2.jpg"],
      specs: [{ key: "Taş", value: "Zirkon" }], errors: [],
    });
    expect(rows[1]?.stock).toBe(0);
    expect(rows[2]?.errors).toContain("SKU boş");
  });
});

const rule = (patch: Partial<PricingRuleInput>): PricingRuleInput => ({
  id: "r1", name: "Kural", supplier_id: null, category_id: null,
  cost_min: null, cost_max: null, markup_percent: 0, fixed_markup: 0,
  priority: 100, is_active: true, ...patch,
});

describe("pricing engine", () => {
  const supplier = { default_markup_percent: 30, default_markup_fixed: 10, vat_percent: 20 };

  it("uses supplier defaults when no rule matches", () => {
    expect(calculateSalePrice(100, supplier, [], "s1", [])).toMatchObject({
      salePrice: 168, markupPercent: 30, fixedMarkup: 10, vatPercent: 20, ruleId: null,
    });
  });

  it("prefers lower priority and applies VAT after markup", () => {
    const rules = [
      rule({ id: "global", markup_percent: 50, priority: 100 }),
      rule({ id: "supplier", supplier_id: "s1", markup_percent: 10, fixed_markup: 5, priority: 50 }),
    ];
    expect(calculateSalePrice(100, supplier, rules, "s1", [])).toMatchObject({
      salePrice: 138, ruleId: "supplier", ruleName: "Kural",
    });
    expect(calculateSalePrice(100, supplier, rules, "s2", [])).toMatchObject({ salePrice: 180, ruleId: "global" });
  });

  it("breaks priority ties with the more specific rule", () => {
    const rules = [
      rule({ id: "supplier", supplier_id: "s1", markup_percent: 10 }),
      rule({ id: "category", supplier_id: "s1", category_id: "c1", markup_percent: 20 }),
    ];
    expect(selectPricingRule(100, "s1", ["c1", "parent"], rules)?.id).toBe("category");
    expect(selectPricingRule(100, "s1", ["other"], rules)?.id).toBe("supplier");
  });

  it("matches inclusive cost ranges and ignores inactive rules", () => {
    const rules = [
      rule({ id: "range", cost_min: 100, cost_max: 200, markup_percent: 40 }),
      rule({ id: "off", markup_percent: 99, is_active: false, priority: 1 }),
    ];
    expect(selectPricingRule(100, "s1", [], rules)?.id).toBe("range");
    expect(selectPricingRule(200, "s1", [], rules)?.id).toBe("range");
    expect(selectPricingRule(99.99, "s1", [], rules)).toBeNull();
  });
});
