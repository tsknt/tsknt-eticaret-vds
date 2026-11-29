import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeGa4MeasurementId, normalizeMetaPixelId } from "@/lib/marketing";

type Gtag = (...args: unknown[]) => void;
type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

function externalScript(id: string, src: string) {
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

/** Loads only validated IDs and never runs on admin routes (StoreLayout is storefront-only). */
export function MarketingPixels() {
  const { data: settings } = useStoreSettings();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const ga4 = normalizeGa4MeasurementId(settings?.ga4_measurement_id);
  const meta = normalizeMetaPixelId(settings?.meta_pixel_id);

  useEffect(() => {
    if (!ga4) return;
    window.dataLayer = window.dataLayer ?? [];
    window.gtag = window.gtag ?? ((...args: unknown[]) => window.dataLayer?.push(args));
    window.gtag("js", new Date());
    window.gtag("config", ga4, { send_page_view: false });
    externalScript("ga4-gtag", `https://www.googletagmanager.com/gtag/js?id=${ga4}`);
  }, [ga4]);

  useEffect(() => {
    if (!meta) return;
    if (!window.fbq) {
      const fbq = ((...args: unknown[]) => {
        if (fbq.callMethod) fbq.callMethod(...args);
        else fbq.queue.push(args);
      }) as Fbq;
      fbq.queue = [];
      fbq.loaded = true;
      fbq.version = "2.0";
      window.fbq = fbq;
      window._fbq = fbq;
    }
    window.fbq("init", meta);
    externalScript("meta-pixel", "https://connect.facebook.net/en_US/fbevents.js");
  }, [meta]);

  useEffect(() => {
    if (ga4) window.gtag?.("event", "page_view", {
      page_path: pathname,
      page_location: window.location.href,
      send_to: ga4,
    });
    if (meta) window.fbq?.("track", "PageView");
  }, [ga4, meta, pathname]);

  return null;
}
