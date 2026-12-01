import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Eye, Heart, SlidersHorizontal, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart";
import { productPriceRange, uniqueColors, uniqueSizes, useStoreSettings, type StoreProduct } from "@/lib/store-data";
import { toast } from "sonner";
import { discountPercent } from "@/lib/catalog";
import { formatTRY } from "@/lib/format";
import { PriceTag, VariantPicker } from "./VariantPicker";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function ProductCard({
  product,
  tracking,
}: {
  product: StoreProduct;
  tracking?: { sectionId: string; sectionType: "product_carousel" | "collection_tabs" };
}) {
  const { favorites, toggleFavorite, add } = useCart();
  const { data: settings } = useStoreSettings();
  const [quick, setQuick] = useState(false);
  const showSku = (settings?.show_product_sku ?? true) && Boolean(product.sku);
  const off = discountPercent(product.base_price, product.compare_at_price);
  const fav = favorites.includes(product.id);
  const single = !product.has_variants;
  const colors = single ? [] : uniqueColors(product);
  const options = single || colors.length ? [] : uniqueSizes(product);
  const range = single ? null : productPriceRange(product);
  const showRange = Boolean(range) && (range!.max > range!.min || product.variants.length > 1);
  function quickAdd() {
    if (product.stock_quantity < 1) {
      toast.error("Bu ürün tükendi");
      return;
    }
    add({
      variantId: null,
      productId: product.id,
      slug: product.slug,
      title: product.title,
      image: product.images[0] ?? null,
      colorName: null,
      size: null,
      price: product.base_price,
      quantity: 1,
      maxStock: product.stock_quantity,
      categoryId: product.category_id,
    });
  }

  return (
    <div className="group">
      <div className="relative overflow-hidden rounded-theme bg-[#F7F7F7]">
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
                className="col-start-1 row-start-1 h-full w-full object-contain transition-opacity duration-500"
              />
            )}
            {product.images[1] && (
              <img
                src={product.images[1]}
                alt=""
                loading="lazy"
                className="col-start-1 row-start-1 h-full w-full object-contain opacity-0 transition-opacity duration-500 group-hover:opacity-100"
              />
            )}
          </div>
        </Link>
        {off && (
          <span className="absolute left-4 top-4 bg-sale px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-sale-foreground">
            İndirim
          </span>
        )}
        <button
          aria-label={fav ? "Favorilerden çıkar" : "Favorilere ekle"}
          onClick={() => toggleFavorite(product.id)}
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-background opacity-0 shadow-sm transition hover:scale-110 group-hover:opacity-100"
        >
          <Heart className={cn("h-4 w-4", fav && "fill-sale text-sale")} />
        </button>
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
              onClick={() => {
                if (tracking)
                  window.__lovableEvents?.track?.("project.homepage_product_clicked", {
                    product_id: product.id,
                    section_id: tracking.sectionId,
                    section_type: tracking.sectionType,
                  });
              }}
              className="flex flex-1 items-center justify-center gap-2 bg-background py-2.5 text-[10px] font-medium uppercase tracking-wide shadow hover:bg-foreground hover:text-background"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> Seçenekler
            </Link>
          )}
        </div>
      </div>
      <div className="pt-5 text-center">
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
          className="text-base font-medium hover:text-muted-foreground md:text-lg"
        >
          {product.title}
        </Link>
        {showSku && <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">Ürün Kodu: {product.sku}</p>}
        {showRange && range ? (
          <p className="mt-1 text-base">
            {range.max > range.min ? (
              <span className="font-semibold">{formatTRY(range.min)} – {formatTRY(range.max)}</span>
            ) : (
              <span className="font-semibold">{formatTRY(range.min)}</span>
            )}
            <span className="ml-1 text-xs text-muted-foreground">başlayan fiyatlarla</span>
          </p>
        ) : (
          <PriceTag
            price={product.base_price}
            compareAt={product.compare_at_price}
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
              <DialogTitle className="text-2xl font-semibold">{product.title}</DialogTitle>
              {showSku && <p className="mt-2 text-xs uppercase tracking-wide text-muted-foreground">Ürün Kodu: {product.sku}</p>}
              <div className="mt-5">
                <VariantPicker product={product} onAdded={() => setQuick(false)} />
              </div>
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
