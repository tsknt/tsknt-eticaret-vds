import { describe, expect, it } from "vitest";
import { calculateInvoiceBreakdown } from "@/lib/invoice-math";
import {
  DEFAULT_PRODUCT_META,
  mergeProductSpecifications,
  normalizeVatRate,
  splitProductSpecifications,
  vatRateFromSpecifications,
} from "@/lib/product-meta";

const line = (unitPrice: number, quantity: number, vatRate: number) => ({
  title: "Ürün",
  quantity,
  unit_price: unitPrice,
  vat_rate: vatRate,
});

describe("calculateInvoiceBreakdown", () => {
  it("splits a single 20% line into base and VAT", () => {
    const result = calculateInvoiceBreakdown([line(120, 1, 20)], 0, 0);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({
      vatRate: 20,
      gross: 120,
      discount: 0,
      netGross: 120,
      netBase: 100,
      vatAmount: 20,
    });
    expect(result.totals).toMatchObject({
      gross: 120,
      netBase: 100,
      vatAmount: 20,
      total: 120,
    });
  });

  it("distributes the total discount and separates shipping VAT", () => {
    const result = calculateInvoiceBreakdown([line(100, 1, 20), line(100, 1, 10)], 10, 60);

    expect(result.lines.map((entry) => entry.discount)).toEqual([5, 5]);
    expect(result.lines[0]).toMatchObject({ vatRate: 20, netBase: 79.17, vatAmount: 15.83 });
    expect(result.lines[1]).toMatchObject({ vatRate: 10, netBase: 86.36, vatAmount: 8.64 });

    expect(result.shipping).toMatchObject({ gross: 60, vatRate: 20, netBase: 50, vatAmount: 10 });
    expect(result.vatGroups.map((group) => group.vatRate)).toEqual([10, 20]);
    expect(result.vatGroups[1]).toMatchObject({ netBase: 129.17, vatAmount: 25.83 });

    expect(result.totals).toMatchObject({
      gross: 200,
      discount: 10,
      netGross: 190,
      netBase: 215.53,
      vatAmount: 34.47,
      shipping: 60,
      total: 250,
    });
  });

  it("reconciles the rounding difference on the last line", () => {
    const result = calculateInvoiceBreakdown(
      [line(10.11, 1, 20), line(10.11, 1, 20), line(10.11, 1, 20)],
      10,
      0,
    );
    const distributed = result.lines.reduce((sum, entry) => sum + entry.discount, 0);
    expect(Math.round(distributed * 100) / 100).toBe(10);
    expect(result.lines.map((entry) => entry.discount)).toEqual([3.33, 3.33, 3.34]);
  });

  it("supports 0% VAT and clamps discounts to the line total", () => {
    const zero = calculateInvoiceBreakdown([line(100, 2, 0)], 0, 0);
    expect(zero.lines[0]).toMatchObject({ vatRate: 0, netBase: 200, vatAmount: 0 });
    expect(zero.vatGroups).toEqual([{ vatRate: 0, netBase: 200, vatAmount: 0, gross: 200 }]);

    const capped = calculateInvoiceBreakdown([line(50, 1, 20)], 100, 0);
    expect(capped.totals.discount).toBe(50);
    expect(capped.lines[0]).toMatchObject({ netGross: 0, netBase: 0, vatAmount: 0 });
  });
});

describe("product vat_rate metadata", () => {
  it("round-trips vat_rate through specifications", () => {
    const specs = mergeProductSpecifications([{ key: "Renk", value: "Mavi" }], {
      ...DEFAULT_PRODUCT_META,
      vatRate: 10,
    });
    expect(specs).toContainEqual({ key: "vat_rate", value: "10" });

    const parsed = splitProductSpecifications(specs);
    expect(parsed.meta.vatRate).toBe(10);
    expect(parsed.specs).toEqual([{ key: "Renk", value: "Mavi" }]);
    expect(vatRateFromSpecifications(specs)).toBe(10);
  });

  it("normalizes unsupported rates to 20 and reads object form", () => {
    expect(normalizeVatRate(20)).toBe(20);
    expect(normalizeVatRate("1")).toBe(1);
    expect(normalizeVatRate(0)).toBe(0);
    expect(normalizeVatRate(8)).toBe(20);
    expect(normalizeVatRate(undefined)).toBe(20);
    expect(vatRateFromSpecifications({ vat_rate: 1 })).toBe(1);
    expect(vatRateFromSpecifications(null)).toBe(20);
  });
});
