import { useMemo, useState } from "react";
import { Heart, Minus, Plus, ShoppingBag } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { trackAddToCart } from "@/lib/analytics";
import { uniqueColors, uniqueSizes, type StoreProduct } from "@/lib/store-data";
import { formatTRY } from "@/lib/format";
import { discountPercent } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PriceTag({ price, compareAt, className }: { price: number; compareAt: number | null; className?: string }) {
  const off = discountPercent(price, compareAt);
  return (
    <div className={cn("flex items-baseline gap-2", className)}>
      {off && <span className="text-muted-foreground line-through">{formatTRY(compareAt!)}</span>}
      <span className={cn("font-semibold", off && "text-sale")}>{formatTRY(price)}</span>
    </div>
  );
}

export function VariantPicker({ product, onAdded, detailed = false }: { product: StoreProduct; onAdded?: () => void; detailed?: boolean }) {
  const { add, favorites, toggleFavorite } = useCart();
  const navigate = useNavigate();
  const colors = uniqueColors(product);
  const sizes = uniqueSizes(product);
  const [color, setColor] = useState<string | null>(colors[0]?.name ?? null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);

  const stockOf = (c: string | null, s: string | null) =>
    product.variants.find((v) => (v.color_name ?? null) === c && (v.size ?? null) === s)?.stock_quantity ?? 0;

  const variant = useMemo(() => {
    if (sizes.length && !size) return null;
    return product.variants.find((v) => (v.color_name ?? null) === (colors.length ? color : null) && (v.size ?? null) === (sizes.length ? size : null)) ?? null;
  }, [product, color, size, colors.length, sizes.length]);

  const single = !product.has_variants;
  const price = single ? product.base_price : variant?.price_override ?? product.base_price;
  const stock = single ? product.stock_quantity : variant?.stock_quantity ?? 0;
  const label = product.option_label || "Seçenek";

  function addToCart(): boolean {
    const analyticsProduct = { id: product.sku?.trim() || product.slug, name: product.title, price, currency: "TRY" };
    if (single) {
      if (stock < 1) { toast.error("Bu ürün tükendi"); return false; }
      add({ variantId: null, productId: product.id, slug: product.slug, title: product.title, image: product.images[0] ?? null,
        colorName: null, size: null, price, quantity: qty, maxStock: stock, categoryId: product.category_id });
      trackAddToCart(analyticsProduct, qty);
      onAdded?.();
      return true;
    }
    if (!variant) { toast.error(`Lütfen ${label.toLocaleLowerCase("tr")} seçin`); return false; }
    if (stock < 1) { toast.error("Bu seçenek tükendi"); return false; }
    add({
      variantId: variant.id, productId: product.id, slug: product.slug, title: product.title, image: product.images[0] ?? null,
      colorName: variant.color_name, size: variant.size, price, quantity: qty, maxStock: stock, categoryId: product.category_id,
    });
    trackAddToCart({ ...analyticsProduct, id: `${analyticsProduct.id}_${variant.size ?? variant.color_name ?? "varyant"}` }, qty);
    onAdded?.();
    return true;
  }
  const fav = favorites.includes(product.id);
  const known = single || !!variant;

  return (
    <div className="space-y-6">
      <PriceTag price={price} compareAt={product.compare_at_price} className="text-2xl" />
      {!single && colors.length > 0 && (
        <div>
          <p className="mb-3 text-sm"><span className="font-semibold">Renk / Tip:</span> {color}</p>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => (
              <button key={c.name} type="button" aria-label={c.name} title={c.name} onClick={() => { setColor(c.name); setQty(1); }}
                className={cn("h-9 w-9 rounded-full border-2 p-0.5 transition", color === c.name ? "border-foreground" : "border-transparent hover:border-border")}>
                <span className="block h-full w-full rounded-full border border-border" style={{ backgroundColor: c.hex }} />
              </button>
            ))}
          </div>
        </div>
      )}
      {!single && sizes.length > 0 && (
        <div>
          <p className="mb-3 text-sm"><span className="font-semibold">{label === "Beden" ? "Model / Ölçü" : label}:</span> {size ?? "Seçiniz"}</p>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => {
              const out = stockOf(colors.length ? color : null, s) < 1;
              return (
                <button key={s} type="button" disabled={out} onClick={() => { setSize(s); setQty(1); }}
                  className={cn("min-w-12 border px-3 py-2.5 text-sm font-medium transition",
                    size === s ? "border-foreground bg-foreground text-background" : "hover:border-foreground",
                    out && "cursor-not-allowed text-muted-foreground line-through opacity-50 hover:border-border")}>
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {detailed && known && stock > 0 && stock <= 20 ? (
        <div>
          <p className="text-sm">Acele edin! Stokta yalnızca <span className="font-semibold">{stock} ürün</span> kaldı.</p>
          <div className="mt-2 h-1 w-full bg-muted"><div className="h-full bg-sale" style={{ width: `${Math.max(8, (stock / 20) * 100)}%` }} /></div>
        </div>
      ) : (
        <p className="text-sm">
          {known ? (stock > 0 ? (stock <= 5 ? <span className="font-medium text-sale">Son {stock} ürün!</span> : <span className="text-success">Stokta var</span>) : <span className="text-sale">Tükendi</span>) : <span className="text-muted-foreground">Stok durumunu görmek için seçim yapın</span>}
        </p>
      )}
      <div>
        {detailed && <p className="mb-2 text-sm font-medium">Adet</p>}
        <div className="flex gap-3">
          <div className="flex items-center border">
            <button type="button" aria-label="Azalt" className="px-3.5 py-3" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="h-4 w-4" /></button>
            <span className="w-8 text-center">{qty}</span>
            <button type="button" aria-label="Artır" className="px-3.5 py-3" onClick={() => setQty((q) => Math.min(Math.max(stock, 1), q + 1))}><Plus className="h-4 w-4" /></button>
          </div>
          <Button type="button" variant={detailed ? "outline" : "default"} onClick={addToCart} disabled={known && stock < 1}
            className={cn("h-auto flex-1 rounded-none text-sm font-semibold", detailed ? "border-foreground" : "uppercase tracking-wider")}>
            {detailed && <ShoppingBag className="h-4 w-4" />} Sepete Ekle
          </Button>
          {detailed && (
            <button type="button" aria-label="Favorilere ekle" onClick={() => toggleFavorite(product.id)} className="grid w-12 place-items-center border hover:border-foreground">
              <Heart className={cn("h-5 w-5", fav && "fill-sale text-sale")} />
            </button>
          )}
        </div>
        {detailed && (
          <Button type="button" disabled={known && stock < 1} onClick={() => { if (addToCart()) navigate({ to: "/checkout", search: {} }); }}
            className="mt-3 h-12 w-full rounded-none text-sm font-semibold">Hemen Satın Al</Button>
        )}
      </div>
    </div>
  );
}
