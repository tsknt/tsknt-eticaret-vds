import { describe, expect, it } from "vitest";
import {
  categoryScope,
  createHomepageSection,
  defaultHomepageSections,
  moveHomepageSection,
  normalizeHomepageSections,
} from "./homepage-sections";

describe("homepage section builder", () => {
  it("keeps the current storefront order when no builder configuration exists", () => {
    expect(defaultHomepageSections().map((section) => section.type)).toEqual([
      "hero_slider",
      "trust_badges",
      "category_grid",
      "product_carousel",
      "wide_banner",
      "brand_strip",
      "deal_of_day",
      "blog",
    ]);
  });

  it("allows repeated section types with independent category and product settings", () => {
    const sections = normalizeHomepageSections([
      { id: "a", type: "product_carousel", title: "Kadın", categoryId: "cat-a", productCount: 4 },
      { id: "b", type: "product_carousel", title: "Erkek", categoryId: "cat-b", productCount: 8 },
    ]);
    expect(
      sections.map((section) => [section.title, section.categoryId, section.productCount]),
    ).toEqual([
      ["Kadın", "cat-a", 4],
      ["Erkek", "cat-b", 8],
    ]);
  });

  it("moves a block up and down without changing its settings", () => {
    const sections = ["hero_slider", "blog", "trust_badges"].map((type, index) =>
      createHomepageSection(type as "hero_slider" | "blog" | "trust_badges", String(index)),
    );
    expect(moveHomepageSection(sections, "1", -1).map((section) => section.id)).toEqual([
      "1",
      "0",
      "2",
    ]);
    expect(moveHomepageSection(sections, "1", 1).map((section) => section.id)).toEqual([
      "0",
      "2",
      "1",
    ]);
    expect(moveHomepageSection(sections, "0", -1)).toBe(sections);
  });

  it("honours an intentionally empty homepage and clamps invalid product counts", () => {
    expect(normalizeHomepageSections([])).toEqual([]);
    expect(
      normalizeHomepageSections([{ type: "product_carousel", productCount: 100 }])[0]?.productCount,
    ).toBe(24);
    expect(normalizeHomepageSections([{ type: "unknown" }])).toEqual([]);
  });

  it("includes the selected category and every descendant in a targeted product rail", () => {
    const scope = categoryScope("women", [
      { id: "women", parent_id: null },
      { id: "rings", parent_id: "women" },
      { id: "gold-rings", parent_id: "rings" },
      { id: "men", parent_id: null },
    ]);
    expect([...(scope ?? [])].sort()).toEqual(["gold-rings", "rings", "women"]);
    expect(categoryScope(null, [])).toBeNull();
  });
});
