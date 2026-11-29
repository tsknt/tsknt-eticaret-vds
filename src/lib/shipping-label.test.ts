import { describe, expect, it } from "vitest";
import { barcodeValueFor, buildShippingLabel } from "./shipping-label";
import { CARGO_CARRIERS, CARGO_COMPANY_NAMES, findCarrierByName, trackingUrl } from "./shipping";
import { buildProductWhatsAppMessage, normalizeStoreWhatsappPhone, whatsappLink } from "./whatsapp";

const order = {
  order_number: "SP-1001", cargo_company: "Yurtiçi Kargo", tracking_number: "YK123456",
  customer_name: "Ayşe Yılmaz", customer_phone: "05321234567", shipping_address: "Cadde 1", city: "Kadıköy / İstanbul",
  note: " Kapıda ver ", payment_method: "cod", total_amount: 899.9,
};
const store = { store_name: "Acme", contact_phone: "02123334455", sender_address: "Depo Sok. 4, Ümraniye" };

describe("shipping label", () => {
  it("builds sender and recipient blocks and COD amount", () => {
    const l = buildShippingLabel(order, store);
    expect(l.sender).toEqual({ name: "Acme", phone: "02123334455", address: "Depo Sok. 4, Ümraniye", city: "" });
    expect(l.recipient.name).toBe("Ayşe Yılmaz");
    expect(l.note).toBe("Kapıda ver");
    expect(l.isCashOnDelivery).toBe(true);
    expect(l.codAmount).toBe(899.9);
  });

  it("encodes the tracking number, falling back to the order number", () => {
    expect(buildShippingLabel(order, store).barcodeValue).toBe("YK123456");
    expect(buildShippingLabel({ ...order, tracking_number: null }, store).barcodeValue).toBe("SP-1001");
  });

  it("has no COD amount for prepaid orders and a placeholder carrier when unset", () => {
    const l = buildShippingLabel({ ...order, payment_method: "card", cargo_company: null, tracking_number: "  " }, store);
    expect(l.codAmount).toBeNull();
    expect(l.carrier).toBe("Kargo firması seçilmedi");
    expect(l.barcodeValue).toBe("SP-1001");
  });

  it("strips non-ASCII and caps barcode length", () => {
    expect(barcodeValueFor("ABC-çğ-123", "X")).toBe("ABC--123");
    expect(barcodeValueFor("A".repeat(80), "X")).toHaveLength(40);
    expect(barcodeValueFor("çğş", "X")).toBe("0");
  });
});

describe("cargo tracking", () => {
  it("lists the six requested carriers", () => {
    expect(CARGO_CARRIERS.map((c) => c.name)).toEqual(["Yurtiçi Kargo", "Aras Kargo", "MNG/DHL", "Sürat Kargo", "PTT Kargo", "HepsiJET"]);
    expect(CARGO_COMPANY_NAMES).toContain("Trendyol Express");
  });

  it("builds a tracking link for known carriers and legacy names", () => {
    expect(trackingUrl("Yurtiçi Kargo", "YK 1/2")).toBe("https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=YK%201%2F2");
    expect(findCarrierByName("MNG Kargo")?.code).toBe("mng_dhl");
    expect(trackingUrl("Trendyol Express", "123")).toBeNull();
    expect(trackingUrl("Aras Kargo", "")).toBeNull();
    expect(trackingUrl(null, "123")).toBeNull();
  });
});

describe("whatsapp", () => {
  it("normalizes Turkish numbers to wa.me digits", () => {
    expect(normalizeStoreWhatsappPhone("0532 123 45 67")).toBe("905321234567");
    expect(normalizeStoreWhatsappPhone("+90 532 123 45 67")).toBe("905321234567");
    expect(normalizeStoreWhatsappPhone("5321234567")).toBe("905321234567");
    expect(normalizeStoreWhatsappPhone("12345")).toBeNull();
  });

  it("builds the product message with name, SKU and link", () => {
    const text = buildProductWhatsAppMessage({
      greeting: "Merhaba!", title: "Keten Gömlek", sku: "KG-01", url: "https://shop.example/product/keten-gomlek",
    });
    expect(text).toBe("Merhaba!\nÜrün: Keten Gömlek\nSKU: KG-01\nÜrün linki: https://shop.example/product/keten-gomlek");
    expect(buildProductWhatsAppMessage({ greeting: " ", title: "X", sku: "", url: "u" })).toContain("Merhaba, yardımcı");
  });

  it("encodes the prefilled text in the wa.me link", () => {
    expect(whatsappLink("905321234567", "a b")).toBe("https://wa.me/905321234567?text=a%20b");
    expect(whatsappLink("905321234567")).toBe("https://wa.me/905321234567");
  });
});
