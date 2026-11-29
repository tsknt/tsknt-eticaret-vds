import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  buildMetaCapiPurchasePayload,
  generateEventId,
  hashCustomerData,
  sha256Hex,
  trackAddToCart,
  trackBeginCheckout,
  trackPurchase,
  trackViewItem,
} from "@/lib/analytics";

describe("generateEventId", () => {
  it("includes event name and identifier", () => {
    const id = generateEventId("purchase", "ORD123");
    expect(id.startsWith("purchase.ORD123.")).toBe(true);
  });

  it("generates unique ids", () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateEventId("purchase", "ORD123")));
    expect(ids.size).toBe(20);
  });
});

describe("sha256Hex", () => {
  it("returns empty string for empty input", async () => {
    expect(await sha256Hex("")).toBe("");
  });

  it("hashes and lowercases consistently", async () => {
    const a = await sha256Hex("Test@Example.com");
    const b = await sha256Hex("test@example.com");
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("hashCustomerData", () => {
  it("hashes all customer fields", async () => {
    const result = await hashCustomerData({
      email: "test@example.com",
      phone: "+905321234567",
      firstName: "Ali",
      lastName: "Veli",
      city: "İstanbul",
      country: "TR",
    });
    expect(result.em).toMatch(/^[a-f0-9]{64}$/);
    expect(result.ph).toMatch(/^[a-f0-9]{64}$/);
    expect(result.fn).toMatch(/^[a-f0-9]{64}$/);
    expect(result.ln).toMatch(/^[a-f0-9]{64}$/);
    expect(result.ct).toMatch(/^[a-f0-9]{64}$/);
    expect(result.country).toBe("tr");
  });

  it("omits empty hashed fields", async () => {
    const result = await hashCustomerData({ email: "", phone: "+905321234567", firstName: "", lastName: "", city: "" });
    expect(result.em).toBeUndefined();
    expect(result.fn).toBeUndefined();
    expect(result.ln).toBeUndefined();
    expect(result.ct).toBeUndefined();
    expect(result.ph).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("browser event tracking", () => {
  beforeEach(() => {
    (globalThis as unknown as Record<string, unknown>)["window"] = {
      dataLayer: [],
      gtag: vi.fn(),
      fbq: vi.fn(),
    };
  });

  afterEach(() => {
    delete (globalThis as unknown as Record<string, unknown>)["window"];
  });

  it("trackViewItem pushes gtag and fbq", () => {
    trackViewItem({ id: "SKU1", name: "Ürün", price: 100, currency: "TRY" });
    const w = window as unknown as { gtag: ReturnType<typeof vi.fn>; fbq: ReturnType<typeof vi.fn> };
    expect(w.gtag).toHaveBeenCalledWith("event", "view_item", expect.objectContaining({ value: 100, currency: "TRY" }));
    expect(w.fbq).toHaveBeenCalledWith("track", "ViewContent", expect.objectContaining({ content_ids: ["SKU1"], value: 100 }));
  });

  it("trackAddToCart respects quantity", () => {
    trackAddToCart({ id: "SKU1", name: "Ürün", price: 100 }, 3);
    const w = window as unknown as { gtag: ReturnType<typeof vi.fn>; fbq: ReturnType<typeof vi.fn> };
    expect(w.gtag).toHaveBeenCalledWith("event", "add_to_cart", expect.objectContaining({ value: 300 }));
    expect(w.fbq).toHaveBeenCalledWith("track", "AddToCart", expect.objectContaining({ value: 300, num_items: 3 }));
  });

  it("trackBeginCheckout sums quantities", () => {
    trackBeginCheckout([
      { id: "SKU1", name: "A", price: 100, quantity: 2 },
      { id: "SKU2", name: "B", price: 50, quantity: 1 },
    ], 250, "TRY");
    const w = window as unknown as { gtag: ReturnType<typeof vi.fn>; fbq: ReturnType<typeof vi.fn> };
    expect(w.gtag).toHaveBeenCalledWith("event", "begin_checkout", expect.objectContaining({ value: 250 }));
    expect(w.fbq).toHaveBeenCalledWith("track", "InitiateCheckout", expect.objectContaining({ value: 250, num_items: 3 }));
  });

  it("trackPurchase uses provided event_id and returns it", () => {
    const eventId = "purchase.ORD123.abc";
    const returned = trackPurchase({
      transactionId: "ORD123",
      value: 250,
      currency: "TRY",
      items: [{ id: "SKU1", name: "A", price: 250, quantity: 1 }],
    }, eventId);
    const w = window as unknown as { gtag: ReturnType<typeof vi.fn>; fbq: ReturnType<typeof vi.fn> };
    expect(returned).toBe(eventId);
    expect(w.gtag).toHaveBeenCalledWith("event", "purchase", expect.objectContaining({ transaction_id: "ORD123", value: 250 }));
    expect(w.fbq).toHaveBeenCalledWith("track", "Purchase", expect.any(Object), { eventID: eventId });
  });
});

describe("buildMetaCapiPurchasePayload", () => {
  it("builds the correct URL and payload shape", async () => {
    const { url, payload } = await buildMetaCapiPurchasePayload(
      {
        transactionId: "ORD123",
        value: 250,
        currency: "TRY",
        items: [{ id: "SKU1", name: "A", price: 250, quantity: 1 }],
        customer: { email: "test@example.com", phone: "+905321234567", firstName: "Ali", lastName: "Veli", city: "İstanbul", country: "TR" },
      },
      { eventId: "purchase.ORD123.abc", pixelId: "123456789", testEventCode: "TEST123", clientIpAddress: "1.2.3.4", clientUserAgent: "UA" },
    );
    expect(url).toBe("https://graph.facebook.com/v21.0/123456789/events");
    expect(payload.test_event_code).toBe("TEST123");
    expect(payload.data).toHaveLength(1);
    const ev = payload.data[0]!;
    expect(ev.event_name).toBe("Purchase");
    expect(ev.event_id).toBe("purchase.ORD123.abc");
    expect(ev.action_source).toBe("website");
    expect(ev.custom_data.value).toBe(250);
    expect(ev.custom_data.currency).toBe("TRY");
    expect(ev.custom_data.content_ids).toEqual(["SKU1"]);
    expect(ev.custom_data.num_items).toBe(1);
    expect(ev.user_data.client_ip_address).toBe("1.2.3.4");
    expect(ev.user_data.client_user_agent).toBe("UA");
    expect(ev.user_data.em).toMatch(/^[a-f0-9]{64}$/);
    expect(ev.user_data.country).toBe("tr");
  });

  it("works without customer data", async () => {
    const { payload } = await buildMetaCapiPurchasePayload(
      { transactionId: "ORD124", value: 100, currency: "TRY", items: [{ id: "SKU2", name: "B", price: 100, quantity: 1 }] },
      { eventId: "purchase.ORD124.def", pixelId: "123456789" },
    );
    expect(payload.data[0]!.user_data.em).toBeUndefined();
    expect(payload.data[0]!.custom_data.order_id).toBe("ORD124");
  });
});
