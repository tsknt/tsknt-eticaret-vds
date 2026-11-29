import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { isOrderCancellable, restockOrderItems, SHIPPED_ORDER_CANCEL_ERROR } from "@/lib/order-cancellation";

const inputSchema = z.object({
  orderNumber: z.string().trim().min(3).max(50),
  email: z.string().trim().email().max(200),
});

export type TrackedOrderItem = {
  title: string;
  variant_label: string | null;
  quantity: number;
  image_url: string | null;
};

export type TrackedOrder = {
  order_number: string;
  status: string;
  payment_status: string;
  cargo_company: string | null;
  tracking_number: string | null;
  created_at: string;
  total_amount: number;
  items: TrackedOrderItem[];
};

/**
 * Public guest order tracking: matches order number + e-mail exactly (service
 * role reads are safe here because the pair acts as the shared secret) and
 * returns a single summary — never exposes the orders table to anon clients.
 */
export const trackGuestOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data }): Promise<TrackedOrder | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.email.trim().toLocaleLowerCase("tr");

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "id, order_number, status, payment_status, cargo_company, tracking_number, created_at, total_amount, customer_email",
      )
      .ilike("customer_email", email)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;

    const match = (order ?? []).find(
      (o) =>
        o.order_number.trim().toLocaleUpperCase("tr") ===
        data.orderNumber.trim().toLocaleUpperCase("tr"),
    );
    if (!match) return null;

    const { data: items, error: itemsError } = await supabaseAdmin
      .from("order_items")
      .select("title, variant_label, quantity, image_url")
      .eq("order_id", match.id);
    if (itemsError) throw itemsError;

    return {
      order_number: match.order_number,
      status: match.status,
      payment_status: match.payment_status,
      cargo_company: match.cargo_company,
      tracking_number: match.tracking_number,
      created_at: match.created_at,
      total_amount: Number(match.total_amount),
      items: (items ?? []).map((i) => ({
        title: i.title,
        variant_label: i.variant_label,
        quantity: i.quantity,
        image_url: i.image_url,
      })),
    };
  });

const cancelSchema = z.object({
  orderId: z.string().uuid().optional(),
  orderNumber: z.string().trim().min(3).max(50).optional(),
  email: z.string().trim().email().max(200).optional(),
});

export type CancelCustomerOrderResult = { ok: true } | { ok: false; error: string };

/**
 * Müşteri sipariş iptali: giriş yapmış kullanıcı kendi siparişini (user_id
 * eşleşmesi) veya misafir sipariş no + e-posta eşleşmesiyle iptal edebilir.
 * Yalnızca kargoya verilmemiş siparişler iptal edilebilir; iptalde stoklar
 * iade edilir. Service role ile çalışır (RLS'e takılmaz).
 */
export const cancelCustomerOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => cancelSchema.parse(d))
  .handler(async ({ data }): Promise<CancelCustomerOrderResult> => {
    if (!data.orderId && !(data.orderNumber && data.email)) {
      return { ok: false, error: "Sipariş kimliği veya sipariş no + e-posta gerekli" };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, user_id, customer_name, customer_email, barcode_url")
      .eq(data.orderId ? "id" : "order_number", data.orderId ?? data.orderNumber!.trim().toLocaleUpperCase("tr"))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!order) return { ok: false, error: "Sipariş bulunamadı" };

    // Yetki: giriş yapmış kullanıcının siparişi veya misafir no+e-posta eşleşmesi.
    if (data.orderId) {
      const token = getRequest()?.headers.get("authorization")?.replace("Bearer ", "") ?? "";
      let userId: string | null = null;
      if (token.split(".").length === 3) {
        try {
          const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: string };
          userId = payload.sub ?? null;
        } catch {
          userId = null;
        }
      }
      if (!userId || !order.user_id || order.user_id !== userId) {
        return { ok: false, error: "Bu siparişi iptal etme yetkiniz yok" };
      }
    } else {
      const email = data.email!.trim().toLocaleLowerCase("tr");
      if (order.customer_email?.trim().toLocaleLowerCase("tr") !== email) {
        return { ok: false, error: "Sipariş numarası ve e-posta eşleşmedi" };
      }
    }

    if (order.status === "cancelled") return { ok: false, error: "Sipariş zaten iptal edilmiş" };
    if (order.status === "delivered") {
      return { ok: false, error: "Teslim edilmiş siparişler iptal edilemez, iade talebi oluşturun" };
    }
    if (!isOrderCancellable(order.status) || order.barcode_url) {
      return { ok: false, error: SHIPPED_ORDER_CANCEL_ERROR };
    }

    const restock = await restockOrderItems(supabaseAdmin, order.id);
    if (!restock.ok) return { ok: false, error: `Stoklar iade edilemedi: ${restock.error}` };

    const { error: updateError } = await supabaseAdmin
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", order.id);
    if (updateError) throw updateError;

    if (order.customer_email) {
      try {
        const { notifyOrderStatus, safeStoreName } = await import("@/lib/order-emails.server");
        await notifyOrderStatus({
          orderNumber: order.order_number,
          customerName: order.customer_name,
          customerEmail: order.customer_email,
          status: "cancelled",
          storeName: await safeStoreName(),
        });
      } catch (emailError) {
        console.error(
          "[email] cancellation notification dispatch failed:",
          emailError instanceof Error ? emailError.message : String(emailError),
        );
      }
    }

    return { ok: true };
  });
