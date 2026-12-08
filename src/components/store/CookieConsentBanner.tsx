import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { normalizeWhatsAppPosition } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "store_cookie_consent_accepted";

export function CookieConsentBanner() {
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const [accepted, setAccepted] = useState(true);

  useEffect(() => {
    if (!homepage.cookieBannerEnabled) {
      setAccepted(true);
      return;
    }
    try {
      setAccepted(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setAccepted(false);
    }
  }, [homepage.cookieBannerEnabled]);

  if (!homepage.cookieBannerEnabled || accepted) return null;

  const hasWhatsAppRight =
    Boolean(settings?.whatsapp_floating_enabled && settings?.whatsapp_phone) &&
    normalizeWhatsAppPosition(settings?.whatsapp_position) === "right";

  function handleAccept() {
    setAccepted(true);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <aside
      aria-label="Çerez bildirimi"
      className={cn(
        "fixed right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-theme border bg-background p-4 shadow-lg",
        hasWhatsAppRight ? "bottom-24" : "bottom-4",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Cookie className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground">Gizliliğinize önem veriyoruz</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {homepage.cookieBannerText}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <a
              href={homepage.cookiePolicyUrl || "/gizlilik-politikasi"}
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              Çerez Politikası
            </a>
            <Button type="button" size="sm" onClick={handleAccept} className="rounded-theme">
              Çerezleri Kabul Et
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}
