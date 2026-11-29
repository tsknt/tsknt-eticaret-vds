// Server-only: marks a pending order paid or failed. Failed => cancelled, which returns stock via the orders_status_stock trigger.
export async function finalizeOrder(orderId: string, ok: boolean) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const patch = ok ? { payment_status: "paid", status: "confirmed" } : { payment_status: "failed", status: "cancelled" };
  const { data, error } = await supabaseAdmin.from("orders").update(patch).eq("id", orderId).eq("payment_status", "pending").select("order_number").maybeSingle();
  if (error) throw error;
  return data;
}
export const iyzicoBase = (test: boolean) => (test ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com");
