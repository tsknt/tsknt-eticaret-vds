import { describe, expect, it } from "vitest";
import { handleGeliverWebhook, mapGeliverStatusToOrderStatus, parseGeliverWebhook } from "@/lib/geliver-webhook";

const validPayload = {
  event: "TRACKING_UPDATED" as const,
  shipmentId: "shp_123",
  trackingNumber: "TRK456",
  carrierCode: "yurtici",
  status: "IN_TRANSIT" as const,
  statusDetail: "Dağıtım merkezine ulaştı",
  updatedAt: "2026-12-02T10:00:00Z",
};

describe("parseGeliverWebhook", () => {
  it("accepts a valid payload", () => {
    const result = parseGeliverWebhook(validPayload);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual(validPayload);
  });

  it("rejects an unknown event", () => {
    const result = parseGeliverWebhook({ ...validPayload, event: "UNKNOWN_EVENT" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("event");
  });

  it("rejects missing tracking number", () => {
    const result = parseGeliverWebhook({ ...validPayload, trackingNumber: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("trackingNumber");
  });

  it("rejects an unknown status", () => {
    const result = parseGeliverWebhook({ ...validPayload, status: "LOST" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("status");
  });

  it("fills a default updatedAt when omitted", () => {
    const { updatedAt, ...rest } = validPayload;
    const result = parseGeliverWebhook(rest);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.updatedAt).toBeDefined();
  });
});

describe("mapGeliverStatusToOrderStatus", () => {
  it("maps DELIVERED event to delivered", () => {
    const result = mapGeliverStatusToOrderStatus({ ...validPayload, event: "DELIVERED", status: "OUT_FOR_DELIVERY" });
    expect(result.action).toBe("updated");
    if (result.action !== "updated") return;
    expect(result.status).toBe("delivered");
  });

  it("maps DELIVERED status to delivered", () => {
    const result = mapGeliverStatusToOrderStatus({ ...validPayload, event: "TRACKING_UPDATED", status: "DELIVERED" });
    expect(result.action).toBe("updated");
    if (result.action !== "updated") return;
    expect(result.status).toBe("delivered");
  });

  it("ignores non-delivered statuses", () => {
    const result = mapGeliverStatusToOrderStatus(validPayload);
    expect(result.action).toBe("ignored");
  });
});

describe("handleGeliverWebhook", () => {
  it("returns updated result for delivered", () => {
    const result = handleGeliverWebhook({ ...validPayload, event: "DELIVERED", status: "DELIVERED" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.result.action).toBe("updated");
  });

  it("returns error for invalid payload", () => {
    const result = handleGeliverWebhook({ trackingNumber: "only" });
    expect(result.ok).toBe(false);
  });
});
