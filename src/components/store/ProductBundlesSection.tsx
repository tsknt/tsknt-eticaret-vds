import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Boxes, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { productsQuery, useStoreSettings, type StoreProduct } from "@/lib/store-data";
import { useCart } from "@/lib/cart";
import { variantLabel } from "@/lib/store-data";
import { calculateBundlePrice, normalizeBundles, type ProductBundle } from "@/lib/bundles";
import { formatTRY } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function ProductBundlesSection({ productId }: { productId: string }) {
  const { data: settings } = useStoreSettings();
  const { data: allProducts = [] } = useQuery(productsQuery);
  const { add } = useCart();

  const bundles = useMemo(() => {
    const raw = (settings?.homepage_config as Record<string, unknown> | null | undefined)?.[
      "product_bundles"
    ];
    return normalizeBundles(raw).filter(
      (b) => b.active && b.items.some((it) => it.productId === productId),
    );
  }, [settings?.homepage_config, productId]);

  const productsMap = useMemo(() => {
    const map = new Map<string, StoreProduct>();
    allProducts.forEach((p) => map.set(p.id, p));
    return map;
  }, [allProducts]);

  const validBundles = useMemo(
    () =>
      bundles
        .map((bundle) => ({
          bundle,
          summary: calculateBundlePrice(bundle, productsMap),
        }))
        .filter((entry) => entry.summary.isValid && entry.summary.listTotal > 0),
    [bundles, productsMap],
  );

  if (validBundles.length === 0) return null;

  function addBundleToCart(bundle: ProductBundle) {
    const resolvedLines: Parameters<typeof add>[0][] = [];

    for (const item of bundle.items) {
      const prod = productsMap.get(item.productId);
      if (!prod) {
        toast.error("Paketteki ürünlerden biri bulunamadı");
        return;
      }

      if (!prod.has_variants) {
        if (prod.stock_quantity < item.quantity) {
          toast.error(`${prod.title} için yeterli stok yok`);
          return;
        }
        resolvedLines.push({
          variantId: null,
          productId: prod.id,
          slug: prod.slug,
          title: prod.title,
          image: prod.images[0] ?? null,
          colorName: null,
          size: null,
          price: prod.base_price,
          basePrice: prod.base_price,
          quantity: item.quantity,
          maxStock: prod.stock_quantity,
          categoryId: prod.category_id,
        });
      } else {
        const variant =
          prod.variants.find((v) => v.is_active && v.stock_quantity >= item.quantity) ??
          prod.variants.find((v) => v.is_active && v.stock_quantity > 0);
        if (!variant || variant.stock_quantity < item.quantity) {
          toast.error(`${prod.title} için yeterli stok yok`);
          return;
        }
        resolvedLines.push({
          variantId: variant.id,
          productId: prod.id,
          slug: prod.slug,
          title: prod.title,
          image: variant.image_url ?? prod.images[0] ?? null,
          colorName: variant.color_name,
          size: variant.size,
          variantLabel: variantLabel(variant),
          attributes: variant.attributes,
          price: variant.price_override ?? prod.base_price,
          basePrice: variant.price_override ?? prod.base_price,
          quantity: item.quantity,
          maxStock: variant.stock_quantity,
          categoryId: prod.category_id,
        });
      }
    }

    for (const line of resolvedLines) {
      add(line);
    }
    toast.success(`"${bundle.title}" sepete eklendi`);
  }

  return (
    <section className="mt-14 space-y-5" aria-label="Paket Kampanyalar">
      <div className="flex items-center gap-2">
        <Boxes className="h-5 w-5 text-primary" />
        <h2 className="text-2xl font-semibold tracking-tight">Birlikte Al, Avantajlı Öde</h2>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {validBundles.map(({ bundle, summary }) => (
          <div
            key={bundle.id}
            className="flex flex-col justify-between rounded-theme border bg-card p-5 shadow-sm"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{bundle.title}</h3>
                <Badge className="bg-primary text-primary-foreground">{bundle.badgeText}</Badge>
              </div>
              {bundle.description && (
                <p className="mt-1 text-sm text-muted-foreground">{bundle.description}</p>
              )}

              <ul className="mt-4 divide-y rounded-theme border bg-stone/40">
                {bundle.items.map((item) => {
                  const prod = productsMap.get(item.productId)!;
                  return (
                    <li key={item.productId} className="flex items-center gap-3 p-3 text-sm">
                      <Link
                        to="/product/$slug"
                        params={{ slug: prod.slug }}
                        className="h-12 w-12 shrink-0 overflow-hidden rounded border bg-background p-1"
                      >
                        {prod.images[0] ? (
                          <img
                            src={prod.images[0]}
                            alt={prod.title}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="h-full w-full bg-muted" />
                        )}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/product/$slug"
                          params={{ slug: prod.slug }}
                          className="block truncate font-medium hover:underline"
                        >
                          {prod.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} adet × {formatTRY(prod.base_price)}
                        </p>
                      </div>
                      <span className="shrink-0 font-medium">
                        {formatTRY(prod.base_price * item.quantity)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t pt-4">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-sm text-muted-foreground line-through">
                    {formatTRY(summary.listTotal)}
                  </span>
                  <span className="text-xl font-bold text-primary">
                    {formatTRY(summary.bundlePrice)}
                  </span>
                </div>
                {summary.savings > 0 && (
                  <p className="text-xs font-semibold text-sale">
                    {formatTRY(summary.savings)} Tasarruf
                  </p>
                )}
              </div>
              <Button
                type="button"
                onClick={() => addBundleToCart(bundle)}
                className="rounded-theme"
              >
                <ShoppingBag className="h-4 w-4" /> Paketi Sepete Ekle
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
