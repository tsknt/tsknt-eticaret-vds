import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Eye, Heart, SlidersHorizontal, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart";
import { productPriceRange, uniqueColors, uniqueSizes, useStoreSettings, type StoreProduct } from "@/lib/store-data";
import { applyB2BDiscount, findSpecialProductPrice, useB2BPricing } from "@/lib/b2b-pricing";
import { toast } from "sonner";
import { discountPercent } from "@/lib/catalog";
import { formatTRY } from "@/lib/format";
import { splitProductSpecifications } from "@/lib/product-meta";
import { calculateTieredUnitPrice, resolveEffectiveUnitPrice } from "@/lib/pricing";
import { PriceTag, VariantPicker } from "./VariantPicker";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useStoreTheme } from "@/lib/theme/use-theme";

export function ProductCard({
  product,
  tracking,
}: {
  product: StoreProduct;
  tracking?: { sectionId: string; sectionType: "product_carousel" | "collection_tabs" };
}) {
  const { favorites, toggleFavorite, add } = useCart();
  const { data: settings } = useStoreSettings();
  const { data: b2b } = useB2BPricing();
  const theme = useStoreTheme();
  const [quick, setQuick] = useState(false);

  const { cardBorder, cardShadow, cardHover, addToCartStyle, headingUppercase } = theme.layout;
  const hasCardChrome = cardBorder || cardShadow !== "none";
  const shadowClass = cardShadow === "md" ? "shadow-md" : cardShadow === "sm" ? "shadow-sm" : "";
  const showSecondImage = cardHover === "second-image" && Boolean(product.images[1]);

  const b2bRate = b2b?.discountRate ?? 0;
  const specialProductPrice = findSpecialProductPrice(b2b, product.id);
  const effective = resolveEffectiveUnitPrice({
    basePrice: product.base_price,
    tierPrices: product.tier_prices,
    quantity: Math.max(1, product.min_order_qty ?? 1),
    customerGroup: b2b?.customerGroup ?? (b2bRate > 0 ? { discountPercent: b2bRate } : null),
    specialProductPrice,
  });
  const effectiveBasePrice = effective.unitPrice;
  const effectiveCompareAt = effective.isSpecialPrice
    ? effective.listPrice
    : product.compare_at_price;

  const showSku = (settings?.show_product_sku ?? true) && Boolean(product.sku);
  const off = discountPercent(effectiveBasePrice, effectiveCompareAt);
  const fav = favorites.includes(product.id);
  const single = !product.has_variants;
  const colors = single ? [] : uniqueColors(product);
  const options = single || colors.length ? [] : uniqueSizes(product);
  const range = single ? null : productPriceRange(product);
  const showRange = Boolean(range) && (range!.max > range!.min || product.variants.length > 1);

  function quickAdd() {
    const meta = splitProductSpecifications(product.specifications).meta;
    const minQty = Math.max(1, Math.floor(product.min_order_qty ?? meta.moq));
    const tiers = product.tier_prices?.length
      ? product.tier_prices.map((t) => ({ minQty: t.min_qty, unitPrice: t.unit_price, discountPercent: 0 }))
      : meta.priceTiers;
    if (product.stock_quantity < minQty) {
      toast.error(product.stock_quantity < 1 ? "Bu ürün tükendi" : `Minimum sipariş adedi: ${minQty} adet`);
      return;
    }
    const resolved = resolveEffectiveUnitPrice({
      basePrice: product.base_price,
      tierPrices: tiers,
      quantity: minQty,
      customerGroup: b2b?.customerGroup ?? (b2bRate > 0 ? { discountPercent: b2bRate } : null),
      specialProductPrice,
    });
    add({
      variantId: null,
      productId: product.id,
      slug: product.slug,
      title: product.title,
      image: product.images[0] ?? null,
      colorName: null,
      size: null,
      price: resolved.unitPrice,
      basePrice: product.base_price,
      moq: minQty,
      priceTiers: tiers,
      isSpecialPrice: resolved.isSpecialPrice,
      badgeLabel: resolved.badgeLabel,
      customerDiscountPercent: b2b?.customerGroup?.discountPercent ?? b2bRate,
      specialProductPrice,
      quantity: minQty,
      maxStock: product.stock_quantity,
      categoryId: product.category_id,
    });
  }

  return (
    <div
      className={cn(
        "group flex h-full flex-col",
        hasCardChrome && "overflow-hidden rounded-theme bg-card transition-shadow",
        cardBorder && "border border-border",
        shadowClass,
      )}
    >
      <div className={cn("relative overflow-hidden bg-[#F7F7F7]", !hasCardChrome && "rounded-theme")}>
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          onClick={() => {
            if (tracking)
              window.__lovableEvents?.track?.("project.homepage_product_clicked", {
                product_id: product.id,
                section_id: tracking.sectionId,
                section_type: tracking.sectionType,
              });
          }}
          className="relative block aspect-square"
        >
          <div className="grid h-full w-full p-4">
            {product.images[0] && (
              <img
                src={product.images[0]}
                alt={product.title}
                loading="lazy"
                className={cn(
                  "col-start-1 row-start-1 h-full w-full object-contain",
                  cardHover === "zoom" && "transition-transform duration-500 group-hover:scale-105",
                  showSecondImage && "transition-opacity duration-500 group-hover:opacity-0",
                )}
              />
            )}
            {showSecondImage && product.images[1] && (
              <img
                src={product.images[1]}
                alt=""
                loading="lazy"
                className="col-start-1 row-start-1 h-full w-full object-contain opacity-0 transition-opacity duration-500 group-hover:opacity-100"
              />
            )}
          </div>
        </Link>
        {effective.isSpecialPrice ? (
          <span className="absolute left-4 top-4 bg-primary px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
            {effective.badgeLabel ?? "Kurumunuza Özel"}
          </span>
        ) : off ? (
          <span className="absolute left-4 top-4 bg-sale px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-sale-foreground">
            İndirim
          </span>
        ) : null}
        <button
          aria-label={fav ? "Favorilerden çıkar" : "Favorilere ekle"}
          onClick={() => toggleFavorite(product.id)}
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-background opacity-0 shadow-sm transition hover:scale-110 group-hover:opacity-100"
        >
          <Heart className={cn("h-4 w-4", fav && "fill-sale text-sale")} />
        </button>
        {addToCartStyle === "bottom" ? (
          <button
            aria-label="Hızlı bakış"
            onClick={() => setQuick(true)}
            className="absolute right-3 top-14 flex h-9 w-9 items-center justify-center rounded-full bg-background opacity-0 shadow-sm transition hover:scale-110 group-hover:opacity-100"
          >
            <Eye className="h-4 w-4" />
          </button>
        ) : (
          <div className="absolute inset-x-3 bottom-3 flex translate-y-[calc(100%+1rem)] gap-2 transition-transform duration-300 group-hover:translate-y-0">
            <button
              onClick={() => setQuick(true)}
              className="flex flex-1 items-center justify-center gap-2 bg-background py-2.5 text-[10px] font-medium uppercase tracking-wide shadow hover:bg-foreground hover:text-background"
            >
              <Eye className="h-3.5 w-3.5" /> Hızlı bakış
            </button>
            {single ? (
              <button
                onClick={quickAdd}
                disabled={product.stock_quantity < 1}
                className="flex flex-1 items-center justify-center gap-2 bg-background py-2.5 text-[10px] font-medium uppercase tracking-wide shadow hover:bg-foreground hover:text-background disabled:opacity-50"
              >
                <ShoppingBag className="h-3.5 w-3.5" />{" "}
                {product.stock_quantity < 1 ? "Tükendi" : "Sepete ekle"}
              </button>
            ) : (
              <Link
                to="/product/$slug"
                params={{ slug: product.slug }}
                className="flex flex-1 items-center justify-center gap-2 bg-background py-2.5 text-[10px] font-medium uppercase tracking-wide shadow hover:bg-foreground hover:text-background"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Seçenekler
              </Link>
            )}
          </div>
        )}
      </div>
      <div className={cn("flex flex-1 flex-col text-center", hasCardChrome ? "px-4 pb-4 pt-4" : "pt-5")}>
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          className={cn(
            "text-base font-medium hover:text-muted-foreground md:text-lg",
            headingUppercase && "uppercase tracking-wide",
          )}
        >
          {product.title}
        </Link>
        {showSku && <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">Ürün Kodu: {product.sku}</p>}
        {showRange && range ? (
          <p className="mt-1 text-base">
            {range.max > range.min ? (
              <span className="font-semibold">
                {formatTRY(applyB2BDiscount(range.min, b2bRate))} – {formatTRY(applyB2BDiscount(range.max, b2bRate))}
              </span>
            ) : (
              <span className="font-semibold">{formatTRY(applyB2BDiscount(range.min, b2bRate))}</span>
            )}
            <span className="ml-1 text-xs text-muted-foreground">başlayan fiyatlarla</span>
          </p>
        ) : (
          <PriceTag
            price={effectiveBasePrice}
            compareAt={effectiveCompareAt}
            className="mt-1 justify-center text-base font-normal"
          />
        )}
        {colors.length > 0 && (
          <div className="mt-3 flex justify-center gap-2">
            {colors.map((c, index) => (
              <span
                key={c.name}
                title={c.name}
                className={cn(
                  "h-4 w-4 rounded-full border border-border",
                  index === 0 && "ring-1 ring-foreground ring-offset-2",
                )}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        )}
        {options.length > 0 && (
          <div className="mt-3 flex flex-wrap justify-center gap-1">
            {options.slice(0, 4).map((o) => (
              <span
                key={o}
                className="border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                {o}
              </span>
            ))}
            {options.length > 4 && (
              <span className="px-1 text-[10px] text-muted-foreground">+{options.length - 4}</span>
            )}
          </div>
        )}
        {addToCartStyle === "bottom" && (
          <div className="mt-auto pt-4">
            {single ? (
              <button
                type="button"
                onClick={quickAdd}
                disabled={product.stock_quantity < 1}
                className="flex w-full items-center justify-center gap-2 rounded-theme bg-primary px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {product.stock_quantity < 1 ? "Tükendi" : "Sepete Ekle"}
              </button>
            ) : (
              <Link
                to="/product/$slug"
                params={{ slug: product.slug }}
                className="flex w-full items-center justify-center gap-2 rounded-theme bg-primary px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-primary-foreground transition-opacity hover:opacity-90"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Seçenekler
              </Link>
            )}
          </div>
        )}
      </div>
      <Dialog open={quick} onOpenChange={setQuick}>
        <DialogContent className="max-w-4xl gap-0 overflow-hidden p-0">
          <div className="grid md:grid-cols-2">
            {product.images[0] && (
              <img
                src={product.images[0]}
                alt={product.title}
                className="h-full max-h-[80vh] w-full bg-[#F7F7F7] object-contain p-4"
              />
            )}
            <div className="p-8">
              <DialogTitle className={cn("text-2xl font-semibold", headingUppercase && "uppercase tracking-wide")}>
                {product.title}
              </DialogTitle>
              {showSku && <p className="mt-2 text-xs uppercase tracking-wide text-muted-foreground">Ürün Kodu: {product.sku}</p>}
              <div className="mt-5">
                <VariantPicker product={product} onAdded={() => setQuick(false)} />
              </div>
              <Link
                to="/product/$slug"
                params={{ slug: product.slug }}
                className="mt-6 inline-block text-sm underline underline-offset-4"
              >
                Tüm ürün detayları
              </Link>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
