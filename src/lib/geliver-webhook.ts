import { z } from "zod";

export type GeliverWebhookEventType = "SHIPMENT_CREATED" | "TRACKING_UPDATED" | "DELIVERED";

export type GeliverTrackingStatus =
  | "PENDING"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "RETURNED"
  | "EXCEPTION";

export type GeliverWebhookPayload = {
  event: GeliverWebhookEventType;
  shipmentId: string;
  trackingNumber: string;
  carrierCode: string;
  status: GeliverTrackingStatus;
  statusDetail?: string | null | undefined;
  updatedAt: string;
};

export type GeliverWebhookResult =
  | { action: "updated"; status: "delivered"; orderId?: string }
  | { action: "ignored"; reason: string }
  | { action: "error"; error: string };

const webhookSchema = z.object({
  event: z.enum(["SHIPMENT_CREATED", "TRACKING_UPDATED", "DELIVERED"]),
  shipmentId: z.string().min(1),
  trackingNumber: z.string().min(1),
  carrierCode: z.string().min(1),
  status: z.enum([
    "PENDING",
    "PICKED_UP",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "RETURNED",
    "EXCEPTION",
  ]),
  statusDetail: z.string().nullable().optional(),
  updatedAt: z.string().optional().default(() => new Date().toISOString()),
});

/** Parses and validates a Geliver webhook JSON body. */
export function parseGeliverWebhook(body: unknown): { ok: true; payload: GeliverWebhookPayload } | { ok: false; error: string } {
  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ") };
  }
  return { ok: true, payload: parsed.data };
}

/** Maps a Geliver tracking status or event to an internal order status. */
export function mapGeliverStatusToOrderStatus(payload: GeliverWebhookPayload): GeliverWebhookResult {
  if (payload.event === "DELIVERED" || payload.status === "DELIVERED") {
    return { action: "updated", status: "delivered" };
  }
  return { action: "ignored", reason: `Durum '${payload.status}' için otomatik güncelleme yapılmaz` };
}

/** Convenience helper that parses and maps in one step. */
export function handleGeliverWebhook(body: unknown): { ok: false; error: string } | { ok: true; result: GeliverWebhookResult } {
  const parsed = parseGeliverWebhook(body);
  if (!parsed.ok) return parsed;
  return { ok: true, result: mapGeliverStatusToOrderStatus(parsed.payload) };
}
