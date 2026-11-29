import { describe, expect, it, vi } from "vitest";
import { normalizeEmailProvider, EMAIL_PRESETS } from "@/lib/email";
import {
  abandonedCartReminderEmail,
  orderAlertAdminEmail,
  orderConfirmationCustomerEmail,
  shipmentNotificationEmail,
} from "@/lib/email-templates";

describe("normalizeEmailProvider", () => {
  it("returns valid providers", () => {
    expect(normalizeEmailProvider("resend")).toBe("resend");
    expect(normalizeEmailProvider("BREVO")).toBe("brevo");
    expect(normalizeEmailProvider("smtp")).toBe("smtp");
  });

  it("defaults to smtp for unknown values", () => {
    expect(normalizeEmailProvider("mailgun")).toBe("smtp");
    expect(normalizeEmailProvider("")).toBe("smtp");
    expect(normalizeEmailProvider(null)).toBe("smtp");
  });
});

describe("EMAIL_PRESETS", () => {
  it("has brevo and ses presets", () => {
    expect(EMAIL_PRESETS.brevo.host).toBe("smtp-relay.brevo.com");
    expect(EMAIL_PRESETS.brevo.port).toBe(587);
    expect(EMAIL_PRESETS.ses.host).toContain("amazonaws.com");
  });
});

describe("email templates", () => {
  const baseOrder = {
    storeName: "Test Store",
    orderNumber: "ORD123",
    customerName: "Ali Veli",
    items: [{ title: "Ürün A", quantity: 2, unit_price: 100 }],
    total: 200,
    shipping: 20,
    subtotal: 180,
    address: "İstanbul",
    paymentMethod: "Kapıda Ödeme",
  };

  it("orderConfirmationCustomerEmail produces html with order details", () => {
    const { subject, html } = orderConfirmationCustomerEmail(baseOrder);
    expect(subject).toContain("ORD123");
    expect(html).toContain("Siparişiniz Alındı");
    expect(html).toContain("Ürün A");
    expect(html).toContain("₺200,00");
  });

  it("orderAlertAdminEmail produces html with customer info", () => {
    const { subject, html } = orderAlertAdminEmail({
      ...baseOrder,
      customerPhone: "+905321234567",
      customerEmail: "admin@example.com",
    });
    expect(subject).toContain("Yeni sipariş");
    expect(html).toContain("admin@example.com");
    expect(html).toContain("+905321234567");
  });

  it("shipmentNotificationEmail includes tracking", () => {
    const { subject, html } = shipmentNotificationEmail({
      storeName: "Test Store",
      orderNumber: "ORD123",
      customerName: "Ali Veli",
      carrierName: "Yurtiçi Kargo",
      trackingNumber: "TRK456",
      trackingUrl: "https://example.com/track",
      barcodeUrl: "https://example.com/label.pdf",
    });
    expect(subject).toContain("kargoya verildi");
    expect(html).toContain("TRK456");
    expect(html).toContain("Kargo Durumunu Takip Et");
    expect(html).toContain("label.pdf");
  });

  it("abandonedCartReminderEmail includes unsubscribe", () => {
    const { subject, html } = abandonedCartReminderEmail({
      storeName: "Test Store",
      customerName: "Ali",
      items: [{ title: "Ürün A", price: 100, quantity: 1, url: "/urun-a" }],
      unsubscribeUrl: "/unsubscribe?token=abc",
      checkoutUrl: "/checkout",
    });
    expect(subject).toContain("Sepetinizde");
    expect(html).toContain("Ürün A");
    expect(html).toContain("/unsubscribe?token=abc");
    expect(html).toContain("Siparişi Tamamla");
  });
});
