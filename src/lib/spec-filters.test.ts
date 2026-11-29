import { describe, expect, it } from "vitest";
import type { StoreProduct } from "./store-data";
import {
  buildSpecFacets,
  detectSpecKeys,
  matchesSpecFilters,
  normalizeSpecSelection,
} from "./spec-filters";

function product(patch: Partial<StoreProduct> = {}): StoreProduct {
  return {
    id: "p1",
    title: "Test ürünü",
    slug: "test-urunu",
    description: null,
    base_price: 100,
    compare_at_price: null,
    is_featured: false,
    created_at: "2026-01-01T00:00:00Z",
    category_id: "c1",
    images: [],
    variants: [],
    has_variants: false,
    stock_quantity: 4,
    option_label: "Seçenek",
    specifications: [],
    brand: null,
    gender: null,
    metal: null,
    tags: [],
    ...patch,
  };
}

describe("normalizeSpecSelection", () => {
  it("keeps trimmed string pairs and drops empty or non-string values", () => {
    expect(normalizeSpecSelection({ Materyal: " Altın ", " ": "x", Renk: 3, Beden: "" })).toEqual({
      Materyal: "Altın",
    });
  });

  it("rejects non-object values", () => {
    expect(normalizeSpecSelection("Materyal:Altın")).toBeUndefined();
    expect(normalizeSpecSelection(["Altın"])).toBeUndefined();
    expect(normalizeSpecSelection(null)).toBeUndefined();
  });
});

describe("buildSpecFacets", () => {
  it("groups specs by key and counts products per value", () => {
    const products = [
      product({
        id: "a",
        specifications: [
          { key: "Materyal", value: "Altın" },
          { key: "Renk", value: "Kırmızı" },
        ],
      }),
      product({ id: "b", specifications: [{ key: "Materyal", value: "Altın" }] }),
      product({ id: "c", specifications: [{ key: "Materyal", value: "Gümüş" }] }),
    ];
    const groups = buildSpecFacets(products, []);
    expect(groups.map((group) => group.key)).toEqual(["Materyal", "Renk"]);
    expect(groups[0]?.options).toEqual([
      { value: "Altın", count: 2 },
      { value: "Gümüş", count: 1 },
    ]);
  });

  it("hides keys marked invisible and uses the stored label", () => {
    const products = [
      product({
        specifications: [
          { key: "Materyal", value: "Altın" },
          { key: "Renk", value: "Kırmızı" },
        ],
      }),
    ];
    const groups = buildSpecFacets(products, [
      { spec_key: "Renk", label: "Ürün Rengi", is_visible: false },
      { spec_key: "Materyal", label: "Ana Materyal", is_visible: true },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe("Ana Materyal");
  });

  it("skips blank specs and counts a product once per key", () => {
    const products = [
      product({
        specifications: [
          { key: "Materyal", value: "Altın" },
          { key: "Materyal", value: "Gümüş" },
          { key: "  ", value: "X" },
          { key: "Renk", value: "  " },
        ],
      }),
    ];
    const groups = buildSpecFacets(products, []);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.options).toEqual([{ value: "Altın", count: 1 }]);
  });
});

describe("matchesSpecFilters", () => {
  const item = product({
    specifications: [
      { key: "Materyal", value: "Altın" },
      { key: "Renk", value: "Kırmızı" },
    ],
  });

  it("matches only when every selected key/value pair exists", () => {
    expect(matchesSpecFilters(item, { Materyal: "Altın" })).toBe(true);
    expect(matchesSpecFilters(item, { Materyal: "Altın", Renk: "Kırmızı" })).toBe(true);
    expect(matchesSpecFilters(item, { Materyal: "Gümüş" })).toBe(false);
    expect(matchesSpecFilters(item, { Beden: "M" })).toBe(false);
  });

  it("passes when nothing is selected", () => {
    expect(matchesSpecFilters(item, undefined)).toBe(true);
    expect(matchesSpecFilters(item, {})).toBe(true);
  });
});

describe("detectSpecKeys", () => {
  it("counts products and distinct values per detected key", () => {
    const detected = detectSpecKeys([
      {
        specifications: [
          { key: "Materyal", value: "Altın" },
          { key: "Renk", value: "Kırmızı" },
        ],
      },
      {
        specifications: [
          { key: "Materyal", value: "Gümüş" },
          { key: "Materyal", value: "Altın" },
        ],
      },
      { specifications: null },
    ]);
    expect(detected).toEqual([
      { key: "Materyal", productCount: 2, valueCount: 2 },
      { key: "Renk", productCount: 1, valueCount: 1 },
    ]);
  });
});
