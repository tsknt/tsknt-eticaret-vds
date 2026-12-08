import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "store_newsletter_popup_dismissed";
const SESSION_KEY = "store_newsletter_popup_session_dismissed";

export type NewsletterPopupProps = {
  enabled?: boolean;
  image?: string;
  title?: string;
  subtitle?: string;
  delaySec?: number;
};

export function NewsletterPopup(props: NewsletterPopupProps = {}) {
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);

  const enabled = props.enabled ?? homepage.newsletterPopupEnabled;
  const image = props.image ?? homepage.newsletterPopupImage;
  const title = props.title ?? homepage.newsletterPopupTitle;
  const subtitle = props.subtitle ?? homepage.newsletterPopupSubtitle;
  const delaySec = props.delaySec ?? homepage.newsletterPopupDelaySec ?? 3;

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setOpen(false);
      return;
    }
    try {
      if (
        localStorage.getItem(STORAGE_KEY) === "1" ||
        sessionStorage.getItem(SESSION_KEY) === "1"
      ) {
        return;
      }
    } catch {
      return;
    }

    const safeDelaySec = Number.isFinite(delaySec) ? Math.max(0, delaySec) : 3;
    if (safeDelaySec === 0) {
      setOpen(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, safeDelaySec * 1000);

    return () => window.clearTimeout(timer);
  }, [enabled, delaySec]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
        if (dontShowAgain || subscribed) {
          localStorage.setItem(STORAGE_KEY, "1");
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned) return;
    setSubmitting(true);
    try {
      const { error } = await supabase
        .from("newsletter_subscribers")
        .insert({ email: cleaned });
      if (error && error.code !== "23505") {
        toast.error("Abonelik kaydedilemedi, lütfen tekrar deneyin.");
        return;
      }
      setSubscribed(true);
      try {
        localStorage.setItem(STORAGE_KEY, "1");
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        // ignore storage errors
      }
      toast.success("Bülten aboneliğiniz alındı!");
      window.setTimeout(() => setOpen(false), 1200);
    } finally {
      setSubmitting(false);
    }
  }

  if (!enabled) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="z-[70] max-w-md gap-0 overflow-hidden p-0">
        {image && (
          <div className="aspect-[16/9] w-full overflow-hidden bg-stone">
            <img
              src={image}
              alt={title}
              className="h-full w-full object-cover"
            />
          </div>
        )}
        <div className="p-6 sm:p-8">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Mail className="h-5 w-5" />
          </div>
          <DialogTitle className="text-center text-xl font-semibold tracking-tight">
            {title}
          </DialogTitle>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            {subtitle}
          </p>

          {subscribed ? (
            <p className="mt-6 rounded-theme bg-stone px-4 py-3 text-center text-sm font-medium">
              Teşekkürler! Aboneliğiniz başarıyla kaydedildi.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-3">
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-posta adresiniz…"
                className="h-11 rounded-theme"
              />
              <Button
                type="submit"
                disabled={submitting}
                className="h-11 w-full rounded-theme"
              >
                {submitting ? "Kaydediliyor…" : "Abone Ol"}
              </Button>
            </form>
          )}

          <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border accent-primary"
            />
            <span>Bu pencereyi bir daha gösterme</span>
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
