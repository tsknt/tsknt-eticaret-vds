import { describe, it, expect } from "vitest";
import { slugify, discountPercent, buildVariantMatrix, CRITICAL_STOCK } from "./catalog";

describe("catalog rules", () => {
  it("slug handles Turkish letters", () => {
    expect(slugify("Dış Giyim")).toBe("dis-giyim");
    expect(slugify("Hakiki Deri Omuz Çantası")).toBe("hakiki-deri-omuz-cantasi");
    expect(slugify("İPEK Şal & Gömlek")).toBe("ipek-sal-gomlek");
  });
  it("discount percent from list price", () => {
    expect(discountPercent(750, 1000)).toBe(25);
    expect(discountPercent(1000, 1000)).toBeNull();
    expect(discountPercent(1000, null)).toBeNull();
  });
  it("quick variant builder makes colour × size rows", () => {
    const rows = buildVariantMatrix([{ name: "Siyah", hex: "#000" }, { name: "Bej", hex: "#ddd" }], ["S", "M", "L"], "KD-1");
    expect(rows).toHaveLength(6);
    expect(rows[0]?.sku).toBe("KD-1-SIY-S");
  });
  it("critical stock is 5 or less", () => {
    expect(CRITICAL_STOCK).toBe(5);
  });
});
