import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag, X } from "lucide-react";
import { productsQuery, useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { normalizeWhatsAppPosition } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "store_sales_toast_dismissed";
const CITIES = ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya", "Konya", "Kocaeli", "Adana"];
const TIMES = ["3 dakika önce", "8 dakika önce", "15 dakika önce", "24 dakika önce", "42 dakika önce"];

export function SalesNotificationToast() {
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const { data: products = [] } = useQuery({
    ...productsQuery,
    enabled: homepage.salesToastEnabled,
  });

  const [dismissed, setDismissed] = useState(true);
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  const activeProducts = useMemo(
    () => products.filter((p) => p.title && p.slug).slice(0, 12),
    [products],
  );

  useEffect(() => {
    if (!homepage.salesToastEnabled) {
      setDismissed(true);
      setVisible(false);
      return;
    }
    try {
      setDismissed(sessionStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, [homepage.salesToastEnabled]);

  useEffect(() => {
    if (!homepage.salesToastEnabled || dismissed || activeProducts.length === 0) {
      setVisible(false);
      return;
    }

    let hideTimer: number | undefined;
    const initialTimer = window.setTimeout(() => {
      setVisible(true);
      hideTimer = window.setTimeout(() => setVisible(false), 5500);
    }, 3500);

    const intervalMs = Math.max(10, homepage.salesNotificationInterval) * 1000;
    const cycleTimer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % activeProducts.length);
      setVisible(true);
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setVisible(false), 5500);
    }, intervalMs);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(cycleTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [
    homepage.salesToastEnabled,
    homepage.salesNotificationInterval,
    dismissed,
    activeProducts.length,
  ]);

  if (!homepage.salesToastEnabled || dismissed || !visible || activeProducts.length === 0) {
    return null;
  }

  const product = activeProducts[index % activeProducts.length]!;
  const city = CITIES[index % CITIES.length]!;
  const timeAgo = TIMES[index % TIMES.length]!;
  const hasWhatsAppLeft =
    Boolean(settings?.whatsapp_floating_enabled && settings?.whatsapp_phone) &&
    normalizeWhatsAppPosition(settings?.whatsapp_position) === "left";

  function handleDismiss() {
    setDismissed(true);
    setVisible(false);
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed left-4 z-40 hidden w-80 items-center gap-3 rounded-theme border bg-background p-3 shadow-lg transition-all md:flex",
        hasWhatsAppLeft ? "bottom-24" : "bottom-4",
      )}
    >
      <Link
        to="/product/$slug"
        params={{ slug: product.slug }}
        className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-theme bg-stone"
      >
        {product.images[0] ? (
          <img
            src={product.images[0]}
            alt={product.title}
            className="h-full w-full object-contain p-1"
          />
        ) : (
          <ShoppingBag className="h-5 w-5 text-muted-foreground" />
        )}
      </Link>
      <div className="min-w-0 flex-1 pr-4">
        <p className="text-[11px] text-muted-foreground">Yeni sipariş verildi</p>
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          className="mt-0.5 block truncate text-xs font-semibold text-foreground hover:underline"
        >
          {product.title}
        </Link>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {timeAgo} · {city}
        </p>
      </div>
      <button
        type="button"
        aria-label="Bildirimi kapat"
        onClick={handleDismiss}
        className="absolute right-2 top-2 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
