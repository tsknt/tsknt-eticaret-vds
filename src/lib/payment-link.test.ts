import { describe, expect, it } from "vitest";
import { normalizePaymentLink, paytrWhatsAppUrl, whatsappPhone } from "./payment-link";

describe("PayTR payment link rules", () => {
  it("accepts only HTTPS links on PayTR's domain", () => {
    expect(normalizePaymentLink(" https://www.paytr.com/link/ABC123 ")).toBe("https://www.paytr.com/link/ABC123");
    expect(() => normalizePaymentLink("http://www.paytr.com/link/ABC123")).toThrow("https://www.paytr.com/");
    expect(() => normalizePaymentLink("https://example.com/paytr")).toThrow("https://www.paytr.com/");
    expect(normalizePaymentLink(" ")).toBeNull();
  });

  it("formats a Turkish mobile number for WhatsApp", () => {
    expect(whatsappPhone("0532 123 45 67")).toBe("905321234567");
    expect(whatsappPhone("+90 532 123 45 67")).toBe("905321234567");
    expect(whatsappPhone("123")).toBeNull();
  });

  it("opens a ready message containing order number, total and payment link", () => {
    const url = paytrWhatsAppUrl({ phone: "0532 123 45 67", orderNumber: "SP-261120-ABC123", total: 1299.9, link: "https://www.paytr.com/link/ABC123" });
    expect(url).toContain("https://wa.me/905321234567?text=");
    const message = decodeURIComponent(url!.split("?text=")[1]!);
    expect(message).toContain("SP-261120-ABC123");
    expect(message).toContain("1.299,90");
    expect(message).toContain("https://www.paytr.com/link/ABC123");
  });
});
