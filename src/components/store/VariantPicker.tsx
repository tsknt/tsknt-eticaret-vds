import { useMemo, useState } from "react";
import { Heart, Minus, Plus, ShoppingBag } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { trackAddToCart } from "@/lib/analytics";
import { productPriceRange, variantGroups, variantLabel, type StoreProduct } from "@/lib/store-data";
import { applyB2BDiscount, findSpecialProductPrice, useB2BPricing } from "@/lib/b2b-pricing";
import { formatTRY } from "@/lib/format";
import { discountPercent } from "@/lib/catalog";
import { attributeSignature, matchesAttributes, type VariantAttributes } from "@/lib/variant-attributes";
import { resolveB2BUnitPrice, splitProductSpecifications, type PriceTier } from "@/lib/product-meta";
import { resolveEffectiveUnitPrice } from "@/lib/pricing";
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

export function VariantPicker({ product, onAdded, detailed = false, moq, priceTiers }: { product: StoreProduct; onAdded?: () => void; detailed?: boolean; moq?: number; priceTiers?: PriceTier[] }) {
  const { add, favorites, toggleFavorite } = useCart();
  const { data: b2b } = useB2BPricing();
  const b2bRate = b2b?.discountRate ?? 0;
  const navigate = useNavigate();
  const single = !product.has_variants;
  const groups = useMemo(() => (single ? [] : variantGroups(product)), [product, single]);
  const range = useMemo(() => productPriceRange(product), [product]);
  const b2bMeta = useMemo(() => splitProductSpecifications(product.specifications).meta, [product.specifications]);
  const minQty = Math.max(1, Math.floor(moq ?? product.min_order_qty ?? b2bMeta.moq));
  const tiers: PriceTier[] = useMemo(() => {
    if (priceTiers && priceTiers.length) return priceTiers;
    if (product.tier_prices && product.tier_prices.length) {
      return product.tier_prices.map((t) => ({
        minQty: t.min_qty,
        unitPrice: t.unit_price,
        discountPercent: 0,
      }));
    }
    return b2bMeta.priceTiers;
  }, [priceTiers, product.tier_prices, b2bMeta.priceTiers]);
  const [selected, setSelected] = useState<VariantAttributes>(() => {
    const initial: VariantAttributes = {};
    for (const group of groups) {
      if (group.values.length === 1) initial[group.key] = group.values[0]!;
    }
    return initial;
  });
  const [qty, setQty] = useState(() => Math.max(1, minQty));

  const allSelected = groups.every((group) => Boolean(selected[group.key]));

  const variant = useMemo(() => {
    if (single) return null;
    if (!groups.length) return product.variants[0] ?? null;
    if (!allSelected) return null;
    return product.variants.find((item) => matchesAttributes(item.attributes, selected)) ?? null;
  }, [single, groups.length, product.variants, allSelected, selected]);

  const basePrice = single
    ? product.base_price
    : variant
      ? variant.price_override ?? product.base_price
      : range?.min ?? product.base_price;
  const specialProductPrice = findSpecialProductPrice(b2b, product.id);
  const effective = resolveEffectiveUnitPrice({
    basePrice,
    tierPrices: tiers,
    quantity: qty,
    customerGroup: b2b?.customerGroup ?? (b2bRate > 0 ? { discountPercent: b2bRate } : null),
    specialProductPrice,
  });
  const price = effective.unitPrice;
  const activeTierMinQty = effective.activeTier?.minQty ?? null;
  const compareAt = effective.isSpecialPrice
    ? effective.listPrice
    : single
      ? product.compare_at_price
      : variant
        ? variant.compare_at_price ?? product.compare_at_price
        : product.compare_at_price;
  const stock = single ? product.stock_quantity : variant?.stock_quantity ?? 0;
  const known = single || Boolean(variant);
  const purchasable = (single ? stock > 0 : Boolean(variant?.is_active) && stock > 0) && stock >= minQty;
  const resolved = single || groups.length === 0 || allSelected;
  const disabled = resolved && !purchasable;
  const label = product.option_label || "Seçenek";

  function valueState(groupKey: string, value: string): "ok" | "out" | "missing" {
    const probe = { ...selected, [groupKey]: value };
    const matches = product.variants.filter((item) => matchesAttributes(item.attributes, probe));
    if (!matches.length) return "missing";
    if (!matches.some((item) => item.is_active && item.stock_quantity > 0)) return "out";
    return "ok";
  }

  function addToCart(): boolean {
    const analyticsProduct = { id: product.sku?.trim() || product.slug, name: product.title, price, currency: "TRY" };
    if (single) {
      if (stock < 1) { toast.error("Bu ürün tükendi"); return false; }
      add({ variantId: null, productId: product.id, slug: product.slug, title: product.title, image: product.images[0] ?? null,
        colorName: null, size: null, price, basePrice, moq: minQty, priceTiers: tiers,
        isSpecialPrice: effective.isSpecialPrice, badgeLabel: effective.badgeLabel,
        customerDiscountPercent: b2b?.customerGroup?.discountPercent ?? b2bRate, specialProductPrice,
        quantity: qty, maxStock: stock, categoryId: product.category_id });
      trackAddToCart(analyticsProduct, qty);
      onAdded?.();
      return true;
    }
    if (!variant) {
      const missing = groups.find((group) => !selected[group.key]);
      toast.error(missing ? `Lütfen ${missing.key.toLocaleLowerCase("tr")} seçin` : `Lütfen ${label.toLocaleLowerCase("tr")} seçin`);
      return false;
    }
    if (!variant.is_active) { toast.error("Bu kombinasyon satışta değil"); return false; }
    if (stock < 1) { toast.error("Bu kombinasyon stokta yok"); return false; }
    add({
      variantId: variant.id, productId: product.id, slug: product.slug, title: product.title,
      image: variant.image_url ?? product.images[0] ?? null,
      colorName: variant.color_name, size: variant.size,
      variantLabel: variantLabel(variant), attributes: variant.attributes,
      price, basePrice, moq: minQty, priceTiers: tiers,
      isSpecialPrice: effective.isSpecialPrice, badgeLabel: effective.badgeLabel,
      customerDiscountPercent: b2b?.customerGroup?.discountPercent ?? b2bRate, specialProductPrice,
      quantity: qty, maxStock: stock, categoryId: product.category_id,
    });
    trackAddToCart({ ...analyticsProduct, id: `${analyticsProduct.id}_${attributeSignature(variant.attributes)}` }, qty);
    onAdded?.();
    return true;
  }
  const fav = favorites.includes(product.id);

  return (
    <div className="space-y-6">
      <div>
        {effective.isSpecialPrice && (
          <span className="mb-1.5 inline-block rounded bg-primary px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground">
            {effective.badgeLabel ?? "Kurumunuza Özel"}
          </span>
        )}
        <PriceTag price={price} compareAt={compareAt} className="text-2xl" />
        {(b2bRate > 0 || effective.isSpecialPrice) && (
          <p className="mt-1 text-xs font-medium text-primary">
            {b2b?.groupName ? `${b2b.groupName} • ` : ""}
            {specialProductPrice ? "Kurumunuza Özel Net Fiyat Uygulandı" : `Size Özel %${b2bRate} Kurumsal İskonto Uygulandı`}
          </p>
        )}
      </div>
      {tiers.length > 0 && (
        <div className="overflow-hidden rounded-theme border text-sm">
          <p className="border-b bg-stone px-3 py-2 text-xs font-semibold uppercase tracking-wide">
            Toptan kademeli fiyatlar
          </p>
          <div className="divide-y">
            {tiers.map((tier) => {
              const targetQty = Math.max(minQty, tier.minQty);
              const isSelected = activeTierMinQty === tier.minQty;
              return (
                <button
                  key={tier.minQty}
                  type="button"
                  onClick={() => setQty(stock > 0 ? Math.min(stock, targetQty) : targetQty)}
                  className={cn(
                    "flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-muted/60",
                    isSelected && "bg-primary/10 font-semibold text-primary",
                  )}
                >
                  <span>{tier.minQty}+ adet</span>
                  <span>
                    {formatTRY(applyB2BDiscount(resolveB2BUnitPrice(basePrice, tier.minQty, tiers), b2bRate))} / adet
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {!single && groups.map((group) => (
        <div key={group.key}>
          <p className="mb-3 text-sm">
            <span className="font-semibold">{group.key}:</span> {selected[group.key] ?? "Seçiniz"}
          </p>
          <div className="flex flex-wrap gap-2">
            {group.values.map((value) => {
              const state = valueState(group.key, value);
              const active = selected[group.key] === value;
              return (
                <button
                  key={value}
                  type="button"
                  disabled={state === "missing"}
                  onClick={() => { setSelected((current) => ({ ...current, [group.key]: value })); setQty(Math.max(1, minQty)); }}
                  className={cn(
                    "min-w-12 border px-3 py-2.5 text-sm font-medium transition",
                    active ? "border-foreground bg-foreground text-background" : "hover:border-foreground",
                    state === "missing" && "cursor-not-allowed text-muted-foreground opacity-40 line-through hover:border-border",
                    state === "out" && !active && "text-muted-foreground line-through opacity-60 hover:border-border",
                  )}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {!single && (variant?.sku || product.sku) && (
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Ürün Kodu: <span className="font-medium text-foreground">{variant?.sku ?? product.sku}</span>
        </p>
      )}

      {detailed && known && stock > 0 && stock <= 20 ? (
        <div>
          <p className="text-sm">Acele edin! Stokta yalnızca <span className="font-semibold">{stock} ürün</span> kaldı.</p>
          <div className="mt-2 h-1 w-full bg-muted"><div className="h-full bg-sale" style={{ width: `${Math.max(8, (stock / 20) * 100)}%` }} /></div>
        </div>
      ) : (
        <p className="text-sm">
          {!resolved ? (
            <span className="text-muted-foreground">Stok durumunu görmek için seçim yapın</span>
          ) : variant && !variant.is_active ? (
            <span className="text-sale">Stokta Yok</span>
          ) : stock > 0 ? (
            stock <= 5 ? <span className="font-medium text-sale">Son {stock} ürün!</span> : <span className="text-success">Stokta var</span>
          ) : (
            <span className="text-sale">Tükendi</span>
          )}
        </p>
      )}
      <div>
        {detailed && <p className="mb-2 text-sm font-medium">Adet</p>}
        <div className="flex gap-3">
          <div className="flex items-center border">
            <button type="button" aria-label="Azalt" className="px-3.5 py-3 disabled:opacity-30" disabled={qty <= minQty} onClick={() => setQty((q) => Math.max(minQty, q - 1))}><Minus className="h-4 w-4" /></button>
            <span className="w-8 text-center">{qty}</span>
            <button type="button" aria-label="Artır" className="px-3.5 py-3 disabled:opacity-30" disabled={qty >= stock} onClick={() => setQty((q) => Math.max(minQty, Math.min(stock, q + 1)))}><Plus className="h-4 w-4" /></button>
          </div>
          <Button type="button" variant={detailed ? "outline" : "default"} onClick={addToCart} disabled={disabled}
            className={cn("h-auto flex-1 rounded-none text-sm font-semibold", detailed ? "border-foreground" : "uppercase tracking-wider")}>
            {detailed && <ShoppingBag className="h-4 w-4" />} {disabled ? "Stokta Yok" : "Sepete Ekle"}
          </Button>
          {detailed && (
            <button type="button" aria-label="Favorilere ekle" onClick={() => toggleFavorite(product.id)} className="grid w-12 place-items-center border hover:border-foreground">
              <Heart className={cn("h-5 w-5", fav && "fill-sale text-sale")} />
            </button>
          )}
        </div>
        {minQty > 1 && (
          <p className="mt-2 text-xs font-medium text-muted-foreground">Minimum sipariş adedi: {minQty} adet</p>
        )}
        {detailed && (
          <Button type="button" disabled={disabled} onClick={() => { if (addToCart()) navigate({ to: "/checkout", search: {} }); }}
            className="mt-3 h-12 w-full rounded-none text-sm font-semibold">{disabled ? "Stokta Yok" : "Hemen Satın Al"}</Button>
        )}
      </div>
    </div>
  );
}
