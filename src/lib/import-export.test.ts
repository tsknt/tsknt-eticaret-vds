import { describe, expect, it } from "vitest";
import { analyzeXml, columnSamples, xmlGrid, adjustPrice, applyMargin, buildRows, guessMapping, parseCsv, parseNumber, parseXml, roundEnding } from "./import-export";

describe("import-export", () => {
  it("adds profit margin to supplier cost", () => expect(applyMargin(100, 35)).toBe(135));
  it("rounds to .90 ending", () => expect(roundEnding(452.3, "90")).toBeCloseTo(452.9));
  it("applies 15% increase", () => expect(adjustPrice(200, 15, "none")).toBe(230));
  it("applies discount with .99 ending", () => expect(adjustPrice(200, -10, "99")).toBeCloseTo(180.99));
  it("parses Turkish numbers", () => {
    expect(parseNumber("1.234,56")).toBe(1234.56);
    expect(parseNumber("99,90 TL")).toBe(99.9);
    expect(parseNumber("abc")).toBeNull();
  });
  it("reads semicolon CSV and maps columns", () => {
    const g = parseCsv("Barcode;Name;Price;Stock\nA1;Mont;100,00;4\n");
    const m = guessMapping(g[0]!);
    const rows = buildRows(g, m, 35);
    expect(rows[0]).toMatchObject({ sku: "A1", title: "Mont", price: 135, stock: 4, errors: [] });
  });
  it("flags rows without SKU", () => {
    const rows = buildRows([["sku", "name", "price"], ["", "X", "5"]], { sku: 0, title: 1, price: 2 }, 0);
    expect(rows[0]!.errors).toContain("Satır 2: SKU boş");
  });
  it("flattens supplier XML", () => {
    const g = parseXml("<Root><Product><Name>A</Name><Price>10</Price><Barcode>B1</Barcode></Product><Product><Name>B</Name><Price>12</Price><Barcode>B2</Barcode></Product></Root>");
    expect(g[0]).toEqual(["Name", "Price", "Barcode"]);
    expect(g.length).toBe(3);
  });
});

describe("dynamic xml", () => {
  const xml = `<Urunler><Urun id="7"><UrunKodu>869</UrunKodu><Ad>Kolye</Ad><SatisFiyati>249,90</SatisFiyati>
    <Kategori>Takı &gt; Kolye</Kategori><Resimler><Resim>https://a/1.jpg</Resim><Resim>https://a/2.jpg</Resim></Resimler></Urun>
    <Urun id="8"><UrunKodu>870</UrunKodu><Ad>Küpe</Ad><SatisFiyati>99</SatisFiyati><Resimler><Resim>https://a/3.jpg</Resim></Resimler></Urun></Urunler>`;
  it("picks the shallowest repeated node as product, not inner images", () => {
    expect(analyzeXml(xml).defaultPath).toBe("Urunler > Urun");
  });
  it("indexes repeated tags and keeps attributes", () => {
    const a = analyzeXml(xml);
    const g = xmlGrid(a.doc, a.defaultPath);
    expect(g[0]).toEqual(expect.arrayContaining(["@id", "Resimler > Resim[0]", "Resimler > Resim[1]"]));
    expect(g.length).toBe(3);
  });
  it("auto maps and builds gallery + category path", () => {
    const a = analyzeXml(xml);
    const g = xmlGrid(a.doc, a.defaultPath);
    const m = guessMapping(g[0]!);
    const r = buildRows(g, m, 0)[0]!;
    expect(r).toMatchObject({ sku: "869", title: "Kolye", price: 249.9, categoryPath: ["Takı", "Kolye"] });
    expect(r.images).toEqual(["https://a/1.jpg", "https://a/2.jpg"]);
  });
});

describe("ebijuteri-style feed", () => {
  const xml = `<Urunler><Urun><adi>Bileklik</adi><stok_kodu>BB7040</stok_kodu><barcode/><miktar>9</miktar>
    <fiyat><bayi_fiyati>99.9</bayi_fiyati></fiyat><filtreler><filtre><name>Taş</name><value>Zirkon</value></filtre><filtre><name>M</name><value>P</value></filtre></filtreler></Urun>
    <Urun><adi>Kolye</adi><stok_kodu>BB7041</stok_kodu><barcode/><miktar>2</miktar><fiyat><bayi_fiyati>50</bayi_fiyati></fiyat><filtreler><filtre><name>A</name><value>B</value></filtre></filtreler></Urun></Urunler>`;
  it("uses Urun as product node and skips empty barcode and filter names", () => {
    const a = analyzeXml(xml);
    expect(a.defaultPath).toBe("Urunler > Urun");
    const g = xmlGrid(a.doc, a.defaultPath);
    expect(g.length).toBe(3);
    const r = buildRows(g, guessMapping(g[0]!, columnSamples(g)), 0)[0]!;
    expect(r).toMatchObject({ sku: "BB7040", title: "Bileklik", price: 99.9, stock: 9 });
  });
});
