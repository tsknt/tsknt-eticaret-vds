import { describe, expect, it } from "vitest";
import type { StoreProduct } from "./store-data";
import { filterStoreProducts, isProductInStock } from "./shop-filters";

function product(patch: Partial<StoreProduct> = {}): StoreProduct {
  return {
    id: "p1", title: "Test ürünü", slug: "test-urunu", description: null,
    base_price: 100, compare_at_price: null, is_featured: false,
    created_at: "2026-01-01T00:00:00Z", category_id: "c1", images: [],
    variants: [], has_variants: false, stock_quantity: 4, option_label: "Seçenek",
    specifications: [], brand: null, gender: null, metal: null, tags: [], ...patch,
  };
}

describe("shop filters", () => {
  it("availability separates in-stock and out-of-stock products", () => {
    const available = product({ id: "available", stock_quantity: 1 });
    const unavailable = product({ id: "unavailable", stock_quantity: 0 });
    expect(filterStoreProducts([available, unavailable], { availability: "in" }).map((p) => p.id)).toEqual(["available"]);
    expect(filterStoreProducts([available, unavailable], { availability: "out" }).map((p) => p.id)).toEqual(["unavailable"]);
  });

  it("variant stock is used for variant products", () => {
    const variantProduct = product({ has_variants: true, stock_quantity: 99, variants: [
      { id: "v1", color_name: null, color_hex: null, size: "M", stock_quantity: 0, price_override: null, attributes: { "Ölçü": "M" }, compare_at_price: null, is_active: true, image_url: null },
    ] });
    expect(isProductInStock(variantProduct)).toBe(false);
  });

  it("size only matches a variant that can be bought", () => {
    const variantProduct = product({ variants: [
      { id: "v1", color_name: null, color_hex: null, size: "M", stock_quantity: 0, price_override: null, attributes: { "Ölçü": "M" }, compare_at_price: null, is_active: true, image_url: null },
      { id: "v2", color_name: null, color_hex: null, size: "L", stock_quantity: 2, price_override: null, attributes: { "Ölçü": "L" }, compare_at_price: null, is_active: true, image_url: null },
    ] });
    expect(filterStoreProducts([variantProduct], { size: "M" })).toHaveLength(0);
    expect(filterStoreProducts([variantProduct], { size: "L" })).toHaveLength(1);
  });

  it("sale tag requires a genuinely higher comparison price", () => {
    const sale = product({ id: "sale", base_price: 80, compare_at_price: 100 });
    const regular = product({ id: "regular", base_price: 100, compare_at_price: 100 });
    expect(filterStoreProducts([sale, regular], { tag: "sale" }).map((p) => p.id)).toEqual(["sale"]);
  });

  it("featured tag selects only featured products", () => {
    const featured = product({ id: "featured", is_featured: true });
    const regular = product({ id: "regular" });
    expect(filterStoreProducts([featured, regular], { tag: "featured" }).map((p) => p.id)).toEqual(["featured"]);
  });

  it("dynamic spec filters require matching key/value pairs", () => {
    const match = product({ id: "match", specifications: [{ key: "Materyal", value: "Altın" }, { key: "Renk", value: "Kırmızı" }] });
    const other = product({ id: "other", specifications: [{ key: "Materyal", value: "Gümüş" }] });
    expect(filterStoreProducts([match, other], { spec: { Materyal: "Altın" } }).map((p) => p.id)).toEqual(["match"]);
    expect(filterStoreProducts([match, other], { spec: { Materyal: "Altın", Renk: "Kırmızı" } })).toHaveLength(1);
    expect(filterStoreProducts([match, other], { spec: { Materyal: "Gümüş", Renk: "Kırmızı" } })).toHaveLength(0);
  });

  it("manual brand, gender, metal and tags filter exact product values", () => {
    const match = product({ id: "match", brand: "Aurarts", gender: "Kadın", metal: "Altın", tags: ["Klasik", "Lüks"] });
    const other = product({ id: "other", brand: "Acme", gender: "Erkek", metal: "Gümüş", tags: ["Modern"] });
    expect(filterStoreProducts([match, other], { brand: "Aurarts", gender: "Kadın", metal: "Altın", tag: "Klasik" }).map((p) => p.id)).toEqual(["match"]);
  });
});
