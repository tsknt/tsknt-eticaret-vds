import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { restockOrderItems } from "@/lib/order-cancellation";

/** Admin panelinde seçilebilir sipariş durumları (mevcut "processing" kayıtları korunur). */
export const ADMIN_ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number];

export const LOCAL_DELIVERY_METHODS = ["own", "ambar"] as const;

export type LocalDeliveryMethod = (typeof LOCAL_DELIVERY_METHODS)[number];

const deliverySchema = z.object({
  method: z.enum(["geliver", "own", "ambar"]),
  ambar_name: z.string().trim().max(80).optional(),
  ambar_invoice_no: z.string().trim().max(80).optional(),
  vehicle_plate: z.string().trim().max(40).optional(),
  delivery_note: z.string().trim().max(500).optional(),
});

const inputSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(ADMIN_ORDER_STATUSES),
  reason: z.string().trim().max(500).optional(),
  delivery: deliverySchema.optional(),
});

export type UpdateOrderStatusResult =
  | { ok: true; status: AdminOrderStatus; restocked: boolean }
  | { ok: false; error: string };

/**
 * Admin-only: updates an order's status with the service role (RLS güvenli).
 * İlk kez "cancelled" durumuna çekilen siparişlerde stoklar otomatik iade edilir
 * ve varsa iptal nedeni sipariş notuna işlenir.
 */
export const updateOrderStatusAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }): Promise<UpdateOrderStatusResult> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: order, error: readError } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, note, customer_name, customer_email")
      .eq("id", data.orderId)
      .maybeSingle();
    if (readError) throw readError;
    if (!order) return { ok: false, error: "Sipariş bulunamadı" };

    const deliveryMethod = data.delivery?.method ?? "geliver";
    const isLocalDelivery = deliveryMethod === "own" || deliveryMethod === "ambar";
    const targetStatus: AdminOrderStatus = isLocalDelivery ? "shipped" : data.status;

    if (order.status === targetStatus) return { ok: true, status: targetStatus, restocked: false };

    const alreadyFinal = ["cancelled", "refunded"].includes(order.status);
    let restocked = false;
    if (targetStatus === "cancelled" && !alreadyFinal) {
      const restock = await restockOrderItems(supabaseAdmin, order.id);
      if (!restock.ok) {
        return { ok: false, error: `Stoklar iade edilemedi: ${restock.error}` };
      }
      restocked = restock.restocked > 0;
    }

    const reason = data.reason?.trim();
    const note =
      targetStatus === "cancelled" && reason
        ? `${order.note ? `${order.note}\n` : ""}[İptal nedeni] ${reason}`
        : undefined;

    const { error: updateError } = await supabaseAdmin
      .from("orders")
      .update({
        status: targetStatus,
        ...(isLocalDelivery
          ? {
              cargo_company:
                deliveryMethod === "own"
                  ? "Kendi Dağıtım Ekibimiz"
                  : data.delivery?.ambar_name?.trim()
                    ? `Ambar (${data.delivery.ambar_name.trim()})`
                    : "Ambar ile Gönderim",
              tracking_number:
                deliveryMethod === "own"
                  ? data.delivery?.vehicle_plate?.trim() || ""
                  : data.delivery?.ambar_invoice_no?.trim() || "",
              ...(data.delivery?.delivery_note?.trim() ? { note: data.delivery.delivery_note.trim() } : {}),
            }
          : {}),
        ...(note ? { note } : {}),
      })
      .eq("id", order.id);
    if (updateError) throw updateError;

    if ((targetStatus === "cancelled" || targetStatus === "delivered") && order.customer_email) {
      try {
        const { notifyOrderStatus, safeStoreName } = await import("@/lib/order-emails.server");
        await notifyOrderStatus({
          orderNumber: order.order_number,
          customerName: order.customer_name,
          customerEmail: order.customer_email,
          status: targetStatus,
          reason: reason,
          storeName: await safeStoreName(),
        });
      } catch (emailError) {
        console.error(
          "[email] status notification dispatch failed:",
          emailError instanceof Error ? emailError.message : String(emailError),
        );
      }
    }

    return { ok: true, status: targetStatus, restocked };
  });
