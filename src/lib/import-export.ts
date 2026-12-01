import Papa from "papaparse";
import * as XLSX from "xlsx";
import { parseXmlTree, type XmlNode } from "./xml-tree";

export type { XmlNode } from "./xml-tree";

export const IMPORT_FIELDS = [
  { key: "sku", label: "SKU / Barkod", required: true },
  { key: "title", label: "Ürün adı", required: true },
  { key: "category", label: "Kategori (yol olabilir)", required: false },
  { key: "price", label: "Fiyat (maliyet/satış)", required: true },
  { key: "compare_at_price", label: "Liste Fiyatı", required: false },
  { key: "stock", label: "Stok", required: false },
  { key: "variant_sku", label: "Varyant SKU", required: false },
  { key: "color", label: "Renk", required: false },
  { key: "option", label: "Seçenek", required: false },
  { key: "variant_price", label: "Varyant Fiyatı", required: false },
  { key: "variant_compare_at_price", label: "Varyant Liste Fiyatı", required: false },
  { key: "variant_attributes", label: "Varyant Özellikleri (Ölçü=..;Renk=..)", required: false },
  { key: "variant_active", label: "Varyant Aktif", required: false },
  { key: "variant_image", label: "Varyant Görseli", required: false },
  { key: "image", label: "Ana görsel", required: false },
  { key: "description", label: "Açıklama", required: false },
  { key: "active", label: "Aktif", required: false },
  { key: "brand", label: "Marka", required: false },
  { key: "vat_rate", label: "KDV Oranı (%)", required: false },
  { key: "unit", label: "Birim", required: false },
  { key: "desi", label: "Desi / Ağırlık", required: false },
  { key: "short_description", label: "Kısa Açıklama", required: false },
  { key: "seo_title", label: "SEO Meta Başlık", required: false },
  { key: "seo_description", label: "SEO Meta Açıklama", required: false },
  { key: "tags", label: "Etiketler", required: false },
  { key: "min_order_qty", label: "Minimum Sipariş Adedi", required: false },
  { key: "barcode", label: "GTIN / Barkod", required: false },
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
/** Column index per field; `gallery` holds extra image columns saved to the product gallery in order. */
export type Mapping = Partial<Record<ImportField, number>> & { gallery?: number[] };

const ALIASES: Record<ImportField, string[]> = {
  sku: ["sku", "barcode", "barkod", "stokkodu", "stockcode", "productcode", "urunkodu", "code", "kod", "gtin", "ean", "modelcode"],
  title: ["title", "name", "productname", "urunadi", "ad", "adi", "baslik", "isim", "urun", "label"],
  price: ["price", "fiyat", "satisfiyati", "cost", "maliyet", "alisfiyati", "listprice", "baseprice", "bayifiyati", "price1"],
  compare_at_price: ["compareatprice", "listefiyati", "eskifiyat", "oldprice", "marketprice", "piyasafiyati"],
  stock: ["stock", "stok", "quantity", "qty", "miktar", "adet", "stockquantity", "stokadedi", "amount"],
  category: ["category", "kategori", "categoryname", "kategoriadi", "categorypath", "maincategory", "anakategori"],
  subcategory: ["subcategory", "altkategori", "subcategoryname", "altkategoriadi", "category2", "kategori2"],
  variant_sku: ["variantsku", "variants", "varyantsku"],
  color: ["color", "renk", "renkadi"],
  option: ["option", "size", "secenek", "beden", "boyut", "ebat"],
  variant_price: ["variantprice", "varyantfiyati"],
  variant_compare_at_price: ["variantcompareatprice", "varyantlistefiyati", "varyanteskifiyat", "varyantmarketfiyati"],
  variant_attributes: ["variantattributes", "varyantozellikleri", "varyantozellik", "ozellikler", "attributes"],
  variant_active: ["variantactive", "varyantaktif", "varyantdurum", "varyantisactive"],
  variant_image: ["variantimage", "variantimageurl", "varyantgorsel", "varyantresim", "varyantfoto"],
  image: ["image", "image1", "imageurl", "resim", "resim1", "gorsel", "gorsel1", "picture", "picture1", "foto", "img", "image0"],
  description: ["description", "aciklama", "detail", "detay", "details", "urunaciklama"],
  active: ["active", "aktif", "durum", "status", "isactive"],
  brand: ["brand", "marka", "manufacturer", "ureticifirma"],
  vat_rate: ["vatrate", "kdv", "kdvorani", "tax"],
  unit: ["unit", "birim", "olcu"],
  desi: ["desi", "agirlik", "weight", "kg"],
  short_description: ["shortdescription", "kisaaciklama", "summary", "ozet"],
  seo_title: ["seotitle", "metabaslik", "pagetitle"],
  seo_description: ["seodescription", "metaaciklama", "metadescription"],
  tags: ["tags", "etiketler", "keywords", "tag"],
  min_order_qty: ["minorderqty", "minimumsiparis", "minadet"],
  barcode: ["gtin", "ean", "barcode", "barkod"],
};

const norm = (s: string) =>
  s.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c] ?? c).replace(/[^a-z0-9]/g, "");
/** "Images > Image[1]" -> "image1"; "@id" -> "id". Last path segment only. */
const leaf = (h: string) => { const last = h.split(">").pop() ?? h; return norm(last.replace(/^\s*@/, "").replace(/\[(\d+)\]/, (_, n) => (n === "0" ? "" : n))); };
const isImageCol = (h: string) => /^(image|images|resim|gorsel|picture|foto|img|photo)\d*$|url$/.test(leaf(h)) && /image|resim|gorsel|picture|foto|img|photo/.test(norm(h));

/** Pick a column for each field by matching common supplier tag names (exact leaf first, then whole path). */
export function guessMapping(header: string[], samples?: string[]): Mapping {
  // Columns inside repeated groups (filtre[2] > name) or with no data never auto-map to scalar fields.
  const usable = header.map((h, i) => !/\[\d+\]\s*>/.test(h) && (!samples || !!samples[i]?.trim()));
  const n = header.map((h, i) => (usable[i] ? leaf(h) : "\u0000"));
  const full = header.map((h, i) => (usable[i] ? norm(h) : "\u0000"));
  const out: Mapping = {};
  for (const f of IMPORT_FIELDS) {
    let idx = -1;
    for (const a of ALIASES[f.key]) { idx = n.indexOf(a); if (idx >= 0) break; }
    if (idx < 0 && f.key !== "subcategory") for (const a of ALIASES[f.key]) { idx = full.findIndex((h) => h.endsWith(a)); if (idx >= 0) break; }
    if (idx >= 0 && !Object.values(out).includes(idx)) out[f.key] = idx;
  }
  const gallery = header.map((h, i) => (isImageCol(h) && i !== out.image ? i : -1)).filter((i) => i >= 0);
  if (gallery.length) out.gallery = gallery;
  return out;
}

/** First non-empty value per column, for "Örnek" hints in the mapping dropdowns. */
export function columnSamples(grid: string[][]): string[] {
  const [head = [], ...rows] = grid;
  return head.map((_, i) => rows.find((r) => r[i]?.trim())?.[i]?.trim() ?? "");
}

export function parseCsv(text: string): string[][] {
  const r = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  const err = r.errors.find((e) => e.code !== "UndetectableDelimiter");
  if (err) throw new Error(`CSV okunamadı (satır ${(err.row ?? 0) + 1}): ${err.message}`);
  return r.data.map((row) => row.map((c) => String(c ?? "").trim()));
}

export async function parseXlsx(arrayBuffer: ArrayBuffer): Promise<string[][]> {
  const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error("Excel dosyasında çalışma sayfası bulunamadı");
  const worksheet = workbook.Sheets[firstSheetName];
  const json = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1, raw: false, defval: "" });
  return json.map((row) => row.map((cell) => String(cell ?? "").trim())).filter((row) => row.some(Boolean));
}

export function toXlsxBlob(header: string[], rows: (string | number | null)[][]): Blob {
  const worksheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Ürünler");
  const wbout = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  return new Blob([wbout], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export type XmlPathStat = { path: string; count: number; depth: number };
export const XML_PATH_SEP = " > ";
const SEP = XML_PATH_SEP;

/** Scans the whole tree and lists every element path that repeats (2+ times) and has children or attributes. */
export function analyzeXml(text: string): { doc: XmlNode; nodes: XmlPathStat[]; defaultPath: string } {
  const doc = parseXmlTree(text);
  const stats = new Map<string, XmlPathStat>();
  const walk = (el: XmlNode, path: string, depth: number) => {
    for (const c of el.children) {
      const p = path + SEP + c.tag;
      if (c.children.length || c.attrs.length) {
        const s = stats.get(p) ?? { path: p, count: 0, depth: depth + 1 };
        s.count++; stats.set(p, s);
      }
      walk(c, p, depth + 1);
    }
  };
  walk(doc, doc.tag, 0);
  const nodes = [...stats.values()].filter((s) => s.count >= 2).sort((a, b) => a.depth - b.depth || b.count - a.count);
  if (!nodes.length) {
    const one = [...stats.values()].sort((a, b) => a.depth - b.depth)[0];
    if (!one) throw new Error("XML içinde ürün kaydı bulunamadı");
    return { doc, nodes: [one], defaultPath: one.path };
  }
  return { doc, nodes, defaultPath: nodes[0]!.path };
}

/** One row per element at `path`; columns are relative sub-paths and attributes, repeated tags get [0], [1]… */
export function xmlGrid(root: XmlNode, path: string): string[][] {
  const items: XmlNode[] = [];
  const parts = path.split(SEP);
  const find = (el: XmlNode, i: number) => {
    if (i === parts.length - 1) { items.push(el); return; }
    for (const c of el.children) if (c.tag === parts[i + 1]) find(c, i + 1);
  };
  if (root.tag === parts[0]) find(root, 0);
  const maxSib = new Map<string, number>();
  const flat = items.map((it) => {
    const out: [string, number[], string][] = [];
    const walk = (el: XmlNode, rel: string, ords: number[]) => {
      for (const a of el.attrs) out.push([rel ? `${rel}${SEP}@${a.name}` : `@${a.name}`, ords, a.value.trim()]);
      const seen = new Map<string, number>();
      for (const c of el.children) {
        const k = seen.get(c.tag) ?? 0; seen.set(c.tag, k + 1);
        const p = rel ? rel + SEP + c.tag : c.tag;
        maxSib.set(p, Math.max(maxSib.get(p) ?? 0, k + 1));
        if (c.children.length) walk(c, p, [...ords, k]);
        else { out.push([p, [...ords, k], c.text]); if (c.attrs.length) walk(c, p, [...ords, k]); }
      }
    };
    walk(it, "", []);
    return out;
  });
  const keyOf = (rel: string, ords: number[]) => {
    const segs = rel.split(SEP); let o = 0, acc = "";
    return segs.map((s) => {
      if (s.startsWith("@")) return s;
      acc = acc ? acc + SEP + s : s;
      const idx = ords[o++] ?? 0;
      return (maxSib.get(acc) ?? 1) > 1 ? `${s}[${idx}]` : s;
    }).join(SEP);
  };
  const cols: string[] = [];
  const records = flat.map((f) => {
    const rec: Record<string, string> = {};
    for (const [rel, ords, v] of f) { const k = keyOf(rel, ords); if (!(k in rec)) rec[k] = v; if (!cols.includes(k)) cols.push(k); }
    return rec;
  });
  return [cols, ...records.map((r) => cols.map((c) => r[c] ?? ""))];
}

/** Flatten a supplier XML feed using the shallowest repeated element as the product node. */
export function parseXml(text: string): string[][] {
  const a = analyzeXml(text);
  return xmlGrid(a.doc, a.defaultPath);
}

/** "Giyim > Kadın > Elbise" -> ["Giyim","Kadın","Elbise"]. */
export function splitCategory(...parts: string[]): string[] {
  return parts.flatMap((p) => p.split(/\s*(?:>|»|\|)\s*/)).map((s) => s.trim()).filter(Boolean);
}

/** Accepts 1234.56, 1.234,56, 1234,56 and "₺ 99,90". */
export function parseNumber(raw: string): number | null {
  let s = String(raw ?? "").replace(/[^\d.,-]/g, "");
  if (!s) return null;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > ld) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function applyMargin(cost: number, marginPct: number, fixedAdd: number = 0, vatPct: number = 0): number {
  let p = cost * (1 + marginPct / 100) + fixedAdd;
  if (vatPct > 0) {
    p = p * (1 + vatPct / 100);
  }
  return round2(p);
}

export type Ending = "none" | "90" | "99" | "00";
export function roundEnding(price: number, ending: Ending): number {
  if (ending === "none") return round2(price);
  if (ending === "00") return Math.ceil(round2(price));
  return Math.floor(price) + Number(ending) / 100;
}

export function adjustPrice(price: number, pct: number, ending: Ending): number {
  return Math.max(0, roundEnding(price * (1 + pct / 100), ending));
}

export type ImportRow = {
  record: number; sku: string; title: string; rawPrice: number; price: number; stock: number;
  category: string; categoryPath: string[]; image: string; images: string[]; description: string;
  compareAtPrice: number | null; variantSku: string; color: string; option: string; variantPrice: number | null;
  variantCompareAtPrice: number | null; variantAttributes: Record<string, string>; variantActive: boolean; variantImage: string;
  active: boolean; brand: string; vatRate: number; unit: string; desi: number; shortDescription: string;
  seoTitle: string; seoDescription: string; tags: string[]; minOrderQty: number; barcode: string;
  errors: string[];
};

export function buildRows(grid: string[][], mapping: Mapping, marginPct: number, fixedAdd: number = 0, vatPct: number = 0): ImportRow[] {
  const [, ...rows] = grid;
  const get = (cells: string[], f: ImportField) => (mapping[f] == null ? "" : (cells[mapping[f]!] ?? "").trim());
  const isUrl = (u: string) => /^https?:\/\//i.test(u);
  return rows.flatMap((cells, i) => {
    if (cells.every((c) => !c?.trim())) return [];
    const errors: string[] = [];
    const sku = get(cells, "sku"), title = get(cells, "title");
    const rawPrice = parseNumber(get(cells, "price"));
    const rawStock = get(cells, "stock") ? parseNumber(get(cells, "stock")) : 0;
    const compareAtPrice = get(cells, "compare_at_price") ? parseNumber(get(cells, "compare_at_price")) : null;
    const variantPrice = get(cells, "variant_price") ? parseNumber(get(cells, "variant_price")) : null;
    const variantCompareAtPrice = get(cells, "variant_compare_at_price") ? parseNumber(get(cells, "variant_compare_at_price")) : null;
    const variantAttributes: Record<string, string> = {};
    const attrText = get(cells, "variant_attributes");
    if (attrText) {
      for (const part of attrText.split(/[;|]+/)) {
        const eq = part.indexOf("=");
        if (eq <= 0) continue;
        const key = part.slice(0, eq).trim();
        const value = part.slice(eq + 1).trim();
        if (key && value) variantAttributes[key] = value;
      }
    }
    if (!Object.keys(variantAttributes).length) {
      const color = get(cells, "color"), optionValue = get(cells, "option");
      if (color) variantAttributes["Renk"] = color;
      if (optionValue) variantAttributes["Seçenek"] = optionValue;
    }
    const variantActiveRaw = get(cells, "variant_active").toLowerCase();
    const variantActive = variantActiveRaw === "" || ["evet", "1", "true", "yes", "aktif"].includes(variantActiveRaw);
    const variantImage = get(cells, "variant_image");
    const vatRate = get(cells, "vat_rate") ? parseNumber(get(cells, "vat_rate")) ?? 0 : (vatPct || 0);
    const desi = get(cells, "desi") ? parseNumber(get(cells, "desi")) ?? 0 : 0;
    const minOrderQty = get(cells, "min_order_qty") ? parseNumber(get(cells, "min_order_qty")) ?? 1 : 1;

    if (!sku) errors.push(`Satır ${i + 2}: SKU boş`);
    if (!title) errors.push(`Satır ${i + 2}: Ürün adı boş`);
    if (rawPrice == null || rawPrice < 0) errors.push(`Satır ${i + 2}: Fiyat geçersiz`);
    if (rawStock == null) errors.push(`Satır ${i + 2}: Stok geçersiz`);

    const activeRaw = get(cells, "active").toLowerCase();
    const active = activeRaw === "" || ["evet", "1", "true", "yes", "aktif"].includes(activeRaw);
    const tagsStr = get(cells, "tags");
    const tags = tagsStr ? tagsStr.split(/[,;|]/).map((t) => t.trim()).filter(Boolean) : [];

    return [{
      record: i + 2, sku, title,
      rawPrice: rawPrice == null ? 0 : round2(rawPrice),
      price: rawPrice == null ? 0 : applyMargin(rawPrice, marginPct, fixedAdd, vatRate),
      stock: Math.max(0, Math.floor(rawStock ?? 0)),
      compareAtPrice,
      variantSku: get(cells, "variant_sku"),
      color: get(cells, "color"),
      option: get(cells, "option"),
      variantPrice,
      variantCompareAtPrice,
      variantAttributes,
      variantActive,
      variantImage,
      active,
      brand: get(cells, "brand"),
      vatRate,
      unit: get(cells, "unit") || "Adet",
      desi,
      shortDescription: get(cells, "short_description"),
      seoTitle: get(cells, "seo_title"),
      seoDescription: get(cells, "seo_description"),
      tags,
      minOrderQty,
      barcode: get(cells, "barcode") || sku,
      ...(() => {
        const categoryPath = splitCategory(get(cells, "category"), get(cells, "subcategory"));
        const images = [...new Set([get(cells, "image"), ...(mapping.gallery ?? []).map((g) => (cells[g] ?? "").trim())].filter(isUrl))];
        return { category: categoryPath.join(" > "), categoryPath, image: images[0] ?? "", images };
      })(),
      description: get(cells, "description"), errors,
    }];
  });
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Excel (TR) friendly: BOM + semicolon delimiter + comma decimals. */
export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  const fmt = (v: string | number | null) => (typeof v === "number" ? String(v).replace(".", ",") : v);
  return "\uFEFF" + [header, ...rows].map((r) => r.map((v) => csvCell(fmt(v))).join(";")).join("\r\n");
}

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function toXml(products: Record<string, unknown>[]): string {
  const node = (k: string, v: unknown): string => {
    if (Array.isArray(v)) return `<${k}>${v.map((x) => node(k.replace(/s$/, ""), x)).join("")}</${k}>`;
    if (v && typeof v === "object") return `<${k}>${Object.entries(v).map(([a, b]) => node(a, b)).join("")}</${k}>`;
    return `<${k}>${xmlEsc(v == null ? "" : String(v))}</${k}>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Products>\n${products.map((p) => node("Product", p)).join("\n")}\n</Products>\n`;
}
