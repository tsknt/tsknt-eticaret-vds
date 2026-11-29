/**
 * Ortak sipariş iptal yardımcıları — admin ve müşteri iptal akışları aynı
 * kuralları kullanır: durum geçiş kontrolü + stok iadesi.
 * (Server-only: supabaseAdmin çağıran fonksiyonlar tarafından import edilir.)
 */

export const CANCELLABLE_STATUSES = ["pending", "confirmed", "processing", "preparing"] as const;

/** Kargoya verilmemiş ve iptal/iade edilmemiş siparişler iptal edilebilir (client UI dahil). */
export function isOrderCancellable(status: string, barcodeUrl?: string | null): boolean {
  return (CANCELLABLE_STATUSES as readonly string[]).includes(status) && !barcodeUrl;
}

export const SHIPPED_ORDER_CANCEL_ERROR =
  "Kargoya verilmiş siparişler iptal edilemez, lütfen iade talebi oluşturun.";

type SupabaseAdmin = Awaited<
  typeof import("@/integrations/supabase/client.server")
>["supabaseAdmin"];

/**
 * İptal/iade edilen siparişin stoklarını geri ekler: varyantlı ürünlerde
 * `product_variants.stock_quantity`, varyantsız ürünlerde `products.stock_quantity`.
 * Ürün/varyant silinmiş kalemler atlanır.
 */
export async function restockOrderItems(
  supabaseAdmin: SupabaseAdmin,
  orderId: string,
): Promise<{ ok: true; restocked: number } | { ok: false; error: string }> {
  const { data: items, error } = await supabaseAdmin
    .from("order_items")
    .select("product_id, variant_id, quantity")
    .eq("order_id", orderId);
  if (error) return { ok: false, error: error.message };

  let restocked = 0;
  for (const item of items ?? []) {
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) continue;

    if (item.variant_id) {
      const { data: variant, error: readError } = await supabaseAdmin
        .from("product_variants")
        .select("id, stock_quantity")
        .eq("id", item.variant_id)
        .maybeSingle();
      if (readError) return { ok: false, error: readError.message };
      if (!variant) continue;
      const { error: updateError } = await supabaseAdmin
        .from("product_variants")
        .update({ stock_quantity: Number(variant.stock_quantity) + quantity })
        .eq("id", variant.id);
      if (updateError) return { ok: false, error: updateError.message };
      restocked += quantity;
    } else if (item.product_id) {
      const { data: product, error: readError } = await supabaseAdmin
        .from("products")
        .select("id, stock_quantity, has_variants")
        .eq("id", item.product_id)
        .maybeSingle();
      if (readError) return { ok: false, error: readError.message };
      if (!product || product.has_variants) continue;
      const { error: updateError } = await supabaseAdmin
        .from("products")
        .update({ stock_quantity: Number(product.stock_quantity) + quantity })
        .eq("id", product.id);
      if (updateError) return { ok: false, error: updateError.message };
      restocked += quantity;
    }
  }
  return { ok: true, restocked };
}
