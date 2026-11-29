import { parseNumber } from "./import-export";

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
const leaf = (h: string) => norm(h.split(">").pop() ?? h);

export const BULK_CSV_HEADERS = ["SKU", "Satış Fiyatı", "Stok", "Alış Fiyatı"];

export type BulkUpdateRow = {
  record: number;
  sku: string;
  price: number | null;
  stock: number | null;
  cost: number | null;
  errors: string[];
};

/** Parses an Excel/CSV bulk update file; headers are matched by Turkish/English aliases. */
export function parseBulkUpdate(grid: string[][]): BulkUpdateRow[] {
  const [header = [], ...rows] = grid;
  const find = (aliases: string[]) => header.findIndex((h) => aliases.includes(leaf(h)));
  const skuCol = find(["sku", "barkod", "barcode", "stokkodu", "stockcode", "urunkodu"]);
  const priceCol = find(["satisfiyati", "fiyat", "price", "satis", "salefiyati", "baseprice"]);
  const stockCol = find(["stok", "stock", "miktar", "quantity", "adet", "stockquantity"]);
  const costCol = find(["alisfiyati", "maliyet", "cost", "alis", "costprice"]);
  if (skuCol < 0) throw new Error("CSV'de SKU sütunu bulunamadı (başlık: SKU)");
  if (priceCol < 0 && stockCol < 0 && costCol < 0)
    throw new Error("Fiyat, stok veya alış fiyatı sütunu bulunamadı");
  const value = (cells: string[], index: number) =>
    index < 0 ? null : (cells[index] ?? "").trim() ? parseNumber(cells[index]!) : null;
  return rows.flatMap((cells, i) => {
    if (cells.every((c) => !c?.trim())) return [];
    const sku = (cells[skuCol] ?? "").trim();
    const price = value(cells, priceCol);
    const stock = value(cells, stockCol);
    const cost = value(cells, costCol);
    const errors: string[] = [];
    if (!sku) errors.push("SKU boş");
    if (price != null && price < 0) errors.push("Satış fiyatı negatif");
    if (stock != null && stock < 0) errors.push("Stok negatif");
    if (cost != null && cost < 0) errors.push("Alış fiyatı negatif");
    if (price == null && stock == null && cost == null) errors.push("Güncellenecek değer yok");
    return [
      { record: i + 2, sku, price, stock: stock == null ? null : Math.floor(stock), cost, errors },
    ];
  });
}
