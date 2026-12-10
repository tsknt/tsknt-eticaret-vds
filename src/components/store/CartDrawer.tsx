import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileText, Minus, Plus, ShoppingBag, Trash2, Truck } from "lucide-react";
import { useCart } from "@/lib/cart";
import { lineKey, orderItem } from "@/lib/cart-math";
import { getCartDiscounts, getCartGifts, useStoreSettings } from "@/lib/store-data";
import { campaignDiscountLabel } from "@/lib/campaigns";
import { calculateCartBundleDiscounts, normalizeBundles } from "@/lib/bundles";
import { formatTRY } from "@/lib/format";
import { CheckoutUpsellBox } from "@/components/store/CheckoutUpsellBox";
import { ProformaQuoteModal } from "@/components/store/ProformaQuoteModal";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

export function CartDrawer() {
  const { lines, subtotal, count, setQty, remove, drawerOpen, setDrawerOpen } = useCart();
  const { data: settings } = useStoreSettings();
  const [proformaOpen, setProformaOpen] = useState(false);
  const discountItems = useMemo(() => lines.map(orderItem), [lines]);
  const { data: discounts } = useQuery({
    queryKey: ["store", "cart-discounts", discountItems, ""],
    queryFn: () => getCartDiscounts(discountItems, null),
    enabled: lines.length > 0,
    retry: false,
  });
  const { data: gifts = [] } = useQuery({
    queryKey: ["store", "cart-gifts", discountItems],
    queryFn: () => getCartGifts(discountItems),
    enabled: lines.length > 0,
    retry: false,
  });
  const pricedSubtotal = discounts?.subtotal ?? subtotal;
  const campaignDiscount = discounts?.campaign_discount ?? 0;
  const bundles = useMemo(
    () =>
      normalizeBundles(
        (settings?.homepage_config as Record<string, unknown> | null | undefined)?.[
          "product_bundles"
        ],
      ),
    [settings?.homepage_config],
  );
  const bundleDiscounts = useMemo(
    () => calculateCartBundleDiscounts(bundles, lines),
    [bundles, lines],
  );
  const effectiveSubtotal = Math.max(0, pricedSubtotal - campaignDiscount - bundleDiscounts.totalDiscount);
  const threshold = Number(settings?.free_shipping_threshold ?? 0);
  const left = Math.max(0, threshold - pricedSubtotal);
  const pct = threshold > 0 ? Math.min(100, (pricedSubtotal / threshold) * 100) : 100;

  return (
    <>
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b p-5">
          <SheetTitle className="text-base font-bold uppercase tracking-wider">
            Sepetim ({count})
          </SheetTitle>
        </SheetHeader>
        {lines.length > 0 && threshold > 0 && (
          <div className="border-b bg-stone p-5">
            <p className="mb-2 flex items-center gap-2 text-sm">
              <Truck className="h-4 w-4" />
              {left > 0 ? (
                <>
                  Ücretsiz kargo için <b>{formatTRY(left)}</b> daha ekleyin
                </>
              ) : (
                <b>Tebrikler! Kargonuz ücretsiz.</b>
              )}
            </p>
            <Progress value={pct} className="h-1.5" />
          </div>
        )}
        <div className="flex-1 overflow-y-auto p-5">
          {lines.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag className="h-12 w-12 text-muted-foreground" strokeWidth={1} />
              <p className="mt-4 font-medium">Sepetiniz boş</p>
              <Button
                asChild
                variant="outline"
                className="mt-6 rounded-none uppercase tracking-wider"
                onClick={() => setDrawerOpen(false)}
              >
                <Link to="/shop">Alışverişe başla</Link>
              </Button>
            </div>
          ) : (
            <>
              <ul className="space-y-5">
              {lines.map((l) => (
                <li key={lineKey(l)} className="flex gap-4">
                  <Link
                    to="/product/$slug"
                    params={{ slug: l.slug }}
                    onClick={() => setDrawerOpen(false)}
                    className="shrink-0"
                  >
                    {l.image ? (
                      <img src={l.image} alt={l.title} className="h-28 w-22 bg-[#F7F7F7] object-contain p-2" />
                    ) : (
                      <div className="h-28 w-22 bg-muted" />
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col">
                    <p className="text-sm font-semibold">{l.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.variantLabel ?? [l.colorName, l.size].filter(Boolean).join(" / ")}
                    </p>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold">{formatTRY(l.price)}</p>
                      <p className="text-xs font-medium text-muted-foreground">
                        Toplam: <span className="font-semibold text-foreground">{formatTRY(l.price * l.quantity)}</span>
                      </p>
                    </div>
                    {(l.isSpecialPrice || (l.basePrice != null && l.price < l.basePrice)) && (
                      <p className="text-[11px] text-primary">
                        {l.badgeLabel ?? "Kurumunuza Özel"}
                        {l.basePrice != null && l.price < l.basePrice && (
                          <>
                            {" "}· Liste: <span className="line-through text-muted-foreground">{formatTRY(l.basePrice)}</span>
                          </>
                        )}
                      </p>
                    )}
                    {(l.moq ?? 1) > 1 && (
                      <p className="text-[11px] text-muted-foreground">Minimum sipariş: {l.moq} adet</p>
                    )}
                    <div className="mt-auto flex items-center justify-between">
                      <div className="flex items-center border">
                        <button
                          aria-label="Azalt"
                          className="p-2 disabled:opacity-30"
                          disabled={l.quantity <= (l.moq ?? 1)}
                          onClick={() => setQty(lineKey(l), l.quantity - 1)}
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-8 text-center text-sm">{l.quantity}</span>
                        <button
                          aria-label="Artır"
                          className="p-2 disabled:opacity-30"
                          disabled={l.quantity >= l.maxStock}
                          onClick={() => setQty(lineKey(l), l.quantity + 1)}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        aria-label="Kaldır"
                        onClick={() => remove(lineKey(l))}
                        className="text-muted-foreground hover:text-sale"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
              </ul>
              <CheckoutUpsellBox cartSubtotal={pricedSubtotal} variant="drawer" className="mt-6" />
            </>
          )}
        </div>
        {lines.length > 0 && (
          <div className="space-y-2 border-t p-5">
            <div className="flex justify-between text-sm">
              <span>Ara toplam</span>
              <span>{formatTRY(pricedSubtotal)}</span>
            </div>
            {campaignDiscount > 0 && (
              <div className="flex justify-between gap-3 text-sm text-sale">
                <span>
                  {campaignDiscountLabel(discounts?.campaign_types ?? [])} (
                  {discounts?.campaign_name})
                </span>
                <span className="shrink-0">−{formatTRY(campaignDiscount)}</span>
              </div>
            )}
            {bundleDiscounts.appliedBundles.map((b) => (
              <div key={b.id} className="flex justify-between gap-3 text-sm text-sale">
                <span className="truncate">
                  {b.badgeText} ({b.title})
                </span>
                <span className="shrink-0">−{formatTRY(b.discount)}</span>
              </div>
            ))}
            {gifts.map((gift) => (
              <div
                key={`${gift.campaign_id}-${gift.product_id}`}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded bg-sale px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sale-foreground">
                    Hediye
                  </span>
                  <span className="truncate" title={`${gift.campaign_name} · ${gift.title}`}>
                    {gift.title}
                  </span>
                </span>
                <span className="shrink-0">0 TL</span>
              </div>
            ))}
            <div className="mb-2 flex justify-between border-t pt-2 text-base font-semibold">
              <span>Ödenecek ara toplam</span>
              <span>{formatTRY(effectiveSubtotal)}</span>
            </div>
            <Button
              asChild
              className="h-12 w-full rounded-none uppercase tracking-wider"
              onClick={() => setDrawerOpen(false)}
            >
              <Link to="/checkout">Siparişi Tamamla</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full rounded-none uppercase tracking-wider"
              onClick={() => {
                setDrawerOpen(false);
                setProformaOpen(true);
              }}
            >
              <FileText className="h-4 w-4" /> Kurumsal Proforma Teklif Al
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
    <ProformaQuoteModal
      open={proformaOpen}
      onOpenChange={setProformaOpen}
      lines={lines}
      subtotal={pricedSubtotal}
      totalDiscount={campaignDiscount + bundleDiscounts.totalDiscount}
    />
    </>
  );
}
