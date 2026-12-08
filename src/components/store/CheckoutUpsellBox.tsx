import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gift, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { useStoreSettings } from "@/lib/store-data";
import {
  buildCheckoutUpsellCartLine,
  normalizeCheckoutUpsells,
  resolveEligibleUpsells,
  type CheckoutUpsellProduct,
} from "@/lib/checkout-upsell";
import { formatTRY } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type RawUpsellVariantRow = {
  id: string;
  color_name: string | null;
  size: string | null;
  stock_quantity: number | null;
  price_override: number | null;
};

type RawUpsellProductRow = {
  id: string;
  title: string;
  slug: string | null;
  base_price: number | string | null;
  category_id: string | null;
  stock_quantity: number | null;
  has_variants: boolean | null;
  product_images: { image_url: string; sort_order: number | null }[] | null;
  product_variants: RawUpsellVariantRow[] | null;
};

const UPSELL_PRODUCT_SELECT =
  "id,title,slug,base_price,category_id,stock_quantity,has_variants,product_images(image_url,sort_order),product_variants(id,color_name,size,stock_quantity,price_override)";

type CheckoutUpsellBoxProps = {
  /** Cart subtotal used to decide which offers are visible (before campaigns/coupons). */
  cartSubtotal: number;
  /** Where the box is rendered — only affects layout tweaks. */
  variant?: "drawer" | "checkout";
  className?: string;
};

/**
 * Compact "Kasa Önü Fırsatı" box shown at the bottom of the cart drawer and right
 * above the checkout order summary. Adds the suggested product(s) to the cart at
 * their special price when the offer has a discount, or at the regular price otherwise.
 */
export function CheckoutUpsellBox({
  cartSubtotal,
  variant = "drawer",
  className,
}: CheckoutUpsellBoxProps) {
  const { lines, add } = useCart();
  const { data: settings } = useStoreSettings();

  const offers = useMemo(
    () =>
      normalizeCheckoutUpsells(
        (settings?.homepage_config as Record<string, unknown> | null | undefined)?.[
          "checkout_upsells"
        ],
      ),
    [settings?.homepage_config],
  );

  // Products needed to resolve both triggers and targets.
  const productIds = useMemo(() => {
    const ids = new Set<string>();
    for (const offer of offers) {
      if (offer.productId) ids.add(offer.productId);
      for (const id of offer.triggerProductIds ?? []) ids.add(id);
    }
    return [...ids];
  }, [offers]);

  const categoryIds = useMemo(() => {
    const ids = new Set<string>();
    for (const offer of offers) {
      for (const id of offer.triggerCategoryIds ?? []) ids.add(id);
      if ((offer.targetType ?? "product") === "category" && offer.targetCategoryId) {
        ids.add(offer.targetCategoryId);
      }
    }
    return [...ids];
  }, [offers]);

  const { data: rows = [] } = useQuery({
    queryKey: ["store", "checkout-upsell-products", productIds, categoryIds],
    queryFn: async () => {
      const byId = new Map<string, RawUpsellProductRow>();

      if (productIds.length > 0) {
        const { data, error } = await supabase
          .from("products")
          .select(UPSELL_PRODUCT_SELECT)
          .eq("is_active", true)
          .in("id", productIds);
        if (error) throw error;
        for (const row of (data ?? []) as unknown as RawUpsellProductRow[]) {
          byId.set(row.id, row);
        }
      }

      if (categoryIds.length > 0) {
        const { data, error } = await supabase
          .from("products")
          .select(UPSELL_PRODUCT_SELECT)
          .eq("is_active", true)
          .in("category_id", categoryIds);
        if (error) throw error;
        for (const row of (data ?? []) as unknown as RawUpsellProductRow[]) {
          byId.set(row.id, row);
        }
      }

      return [...byId.values()];
    },
    enabled: productIds.length > 0 || categoryIds.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  const productsMap = useMemo(() => {
    const map = new Map<string, CheckoutUpsellProduct>();
    for (const row of rows) {
      const images = [...(row.product_images ?? [])].sort(
        (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
      );
      map.set(row.id, {
        id: row.id,
        title: row.title,
        slug: row.slug,
        image: images[0]?.image_url ?? null,
        base_price: Number(row.base_price),
        category_id: row.category_id,
        stock_quantity: row.stock_quantity,
        has_variants: row.has_variants,
        variants: row.product_variants ?? [],
      });
    }
    return map;
  }, [rows]);

  const eligible = useMemo(
    () => resolveEligibleUpsells(offers, cartSubtotal, lines, productsMap),
    [offers, cartSubtotal, lines, productsMap],
  );

  if (eligible.length === 0) return null;

  const hasThreshold = eligible.some(
    (item) =>
      (item.offer.triggerType ?? "cart_total") === "cart_total" && item.offer.minCartTotal > 0,
  );

  return (
    <div className={cn("space-y-3", className)} aria-label="Kasa önü fırsatları">
      {eligible.map((item) => (
        <div
          key={item.key}
          className="overflow-hidden border border-dashed border-primary/40 bg-primary/[0.04]"
        >
          <div className="flex items-center gap-1.5 border-b border-primary/20 bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
            <Sparkles className="h-3 w-3" /> Kasa Önü Fırsatı
          </div>
          <div className="flex gap-3 p-3">
            {item.product.image ? (
              <img
                src={item.product.image}
                alt=""
                className="h-20 w-16 shrink-0 bg-[#F7F7F7] object-contain p-1"
              />
            ) : (
              <div className="flex h-20 w-16 shrink-0 items-center justify-center bg-muted">
                <Gift className="h-6 w-6 text-muted-foreground" strokeWidth={1.2} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" title={item.offer.title}>
                {item.offer.title}
              </p>
              {item.offer.subtitle && (
                <p className="truncate text-[11px] text-muted-foreground" title={item.offer.subtitle}>
                  {item.offer.subtitle}
                </p>
              )}
              <p className="mt-1 truncate text-xs font-medium" title={item.product.title}>
                {item.product.title}
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                {item.hasDiscount ? (
                  <>
                    <span className="text-xs text-muted-foreground line-through">
                      {formatTRY(item.listPrice)}
                    </span>
                    <span className="text-sm font-bold text-primary">
                      {formatTRY(item.upsellPrice)}
                    </span>
                    <span className="rounded bg-sale px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sale-foreground">
                      {item.discountLabel}
                    </span>
                  </>
                ) : (
                  <span className="text-sm font-bold">{formatTRY(item.listPrice)}</span>
                )}
              </div>
            </div>
          </div>
          <div className="px-3 pb-3">
            <Button
              type="button"
              size="sm"
              className="h-9 w-full rounded-none text-xs uppercase tracking-wider"
              onClick={() => {
                add(buildCheckoutUpsellCartLine(item));
                toast.success(
                  item.hasDiscount
                    ? `${item.product.title} kasa önü fiyatıyla sepete eklendi`
                    : `${item.product.title} sepete eklendi`,
                );
              }}
            >
              <Plus className="h-3.5 w-3.5" /> {item.hasDiscount ? "İndirimli Ekle" : "Sepete Ekle"}
            </Button>
          </div>
        </div>
      ))}
      {hasThreshold && (
        <p className="text-[11px] text-muted-foreground">
          {variant === "checkout"
            ? "Fırsat fiyatı, sepetinizdeki diğer ürünlerin toplamı eşik tutarın altına düşerse geçersiz olur."
            : "Fırsat fiyatı, sepet tutarınız eşik değerin üzerinde kaldığı sürece geçerlidir."}
        </p>
      )}
    </div>
  );
}
