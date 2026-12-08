import { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { normalizeWhatsAppPosition } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "store_cookie_consent_accepted";

export function CookieConsentBanner() {
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const [accepted, setAccepted] = useState(true);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!homepage.cookieBannerEnabled) {
      setAccepted(true);
      return;
    }
    try {
      setAccepted(Boolean(localStorage.getItem(STORAGE_KEY)));
    } catch {
      setAccepted(false);
    }
  }, [homepage.cookieBannerEnabled]);

  if (!homepage.cookieBannerEnabled || accepted) return null;

  const hasWhatsAppRight =
    Boolean(settings?.whatsapp_floating_enabled && settings?.whatsapp_phone) &&
    normalizeWhatsAppPosition(settings?.whatsapp_position) === "right";

  function handleConsent(choice: "all" | "essential") {
    try {
      localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // ignore storage errors
    }
    setClosing(true);
    window.setTimeout(() => {
      setAccepted(true);
      setClosing(false);
    }, 200);
  }

  return (
    <aside
      aria-label="Çerez bildirimi"
      className={cn(
        "fixed right-5 z-40 w-[calc(100vw-2.5rem)] max-w-[360px] rounded-2xl border border-border/80 bg-background/95 p-4 text-foreground shadow-xl backdrop-blur-md",
        "animate-in fade-in slide-in-from-bottom-4 duration-300 transition-all",
        closing && "pointer-events-none translate-y-2 opacity-0 duration-200",
        hasWhatsAppRight ? "bottom-24" : "bottom-5",
      )}
    >
      <button
        type="button"
        aria-label="Çerez bildirimini kapat"
        onClick={() => handleConsent("essential")}
        className="absolute right-3 top-3 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className="flex items-start gap-3 pr-5">
        <div
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{
            backgroundColor: "color-mix(in oklab, var(--theme-primary) 12%, transparent)",
            color: "var(--theme-primary)",
          }}
        >
          <ShieldCheck className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold tracking-tight">Gizliliğinize önem veriyoruz</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {homepage.cookieBannerText}{" "}
            <a
              href={homepage.cookiePolicyUrl || "/gizlilik-politikasi"}
              className="font-medium text-primary transition-colors hover:underline"
            >
              Çerez Politikası
            </a>
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleConsent("essential")}
          className="flex-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          Sadece Zorunlu
        </button>
        <button
          type="button"
          onClick={() => handleConsent("all")}
          className="flex-1 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-95"
        >
          Tümünü Kabul Et
        </button>
      </div>
    </aside>
  );
}
