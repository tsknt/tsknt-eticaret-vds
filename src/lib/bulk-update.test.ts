import { describe, expect, it } from "vitest";
import { parseBulkUpdate } from "./bulk-update";

describe("bulk CSV updates", () => {
  it("maps Turkish headers and parses numbers", () => {
    const rows = parseBulkUpdate([
      ["SKU", "Satış Fiyatı", "Stok", "Alış Fiyatı"],
      ["A1", "1.234,56", "4", "900"],
      ["", "10", "", ""],
    ]);
    expect(rows[0]).toMatchObject({ record: 2, sku: "A1", price: 1234.56, stock: 4, cost: 900, errors: [] });
    expect(rows[1]?.errors).toContain("SKU boş");
  });

  it("flags rows without any value to update and negative values", () => {
    const rows = parseBulkUpdate([
      ["sku", "price", "stock"],
      ["A1", "", ""],
      ["A2", "-5", "-1"],
    ]);
    expect(rows[0]?.errors).toContain("Güncellenecek değer yok");
    expect(rows[1]?.errors).toEqual(expect.arrayContaining(["Satış fiyatı negatif", "Stok negatif"]));
  });

  it("rejects files without a SKU column", () => {
    expect(() => parseBulkUpdate([["name", "price"], ["X", "5"]])).toThrow("SKU sütunu bulunamadı");
  });
});
