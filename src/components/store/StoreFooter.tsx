import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Instagram, Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { bannerSectionQuery, navigationMenuQuery, useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { buildNavigationTree, type NavigationNode } from "@/lib/navigation";
import { DEFAULT_STORE_DESCRIPTION, normalizeStoreName } from "@/lib/store-head";
import { MenuLink } from "./MenuLink";
import { useStoreTheme } from "@/lib/theme/use-theme";

function normalizeOrderTrackingLink(node: NavigationNode): NavigationNode {
  return {
    ...node,
    url:
      node.url === "/track-order" || node.title === "Sipariş Takibi"
        ? "/siparis-takip"
        : node.url,
    children: node.children.map(normalizeOrderTrackingLink),
  };
}

export function StoreFooter() {
  const { data: settings } = useStoreSettings();
  const { data: menuItems = [] } = useQuery(navigationMenuQuery("footer"));
  const menuColumns = useMemo(
    () => buildNavigationTree(menuItems).map(normalizeOrderTrackingLink),
    [menuItems],
  );
  const theme = useStoreTheme();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const { data: gallery = [] } = useQuery({
    ...bannerSectionQuery("instagram_gallery"),
    enabled: theme.sections_visibility.showInstagram,
  });
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const storeName = normalizeStoreName(settings?.store_name);
  const storeDescription = settings?.announcement_text?.trim() || DEFAULT_STORE_DESCRIPTION;
  return (
    <footer>
      {theme.sections_visibility.showNewsletter && (
        <section className="mx-auto max-w-[800px] px-5 py-16 text-center">
          <h2 className="text-3xl font-medium tracking-[-0.025em] md:text-[45px]">
            {homepage.newsletterTitle}
          </h2>
          {done ? (
            <p className="mt-8 text-lg font-medium">Teşekkürler! Aboneliğiniz alındı.</p>
          ) : (
            <form
              className="mt-8 flex items-center border-b"
              onSubmit={async (e) => {
                e.preventDefault();
                const { error } = await supabase
                  .from("newsletter_subscribers")
                  .insert({ email: email.trim().toLowerCase() });
                if (error && error.code !== "23505") {
                  toast.error("Abonelik kaydedilemedi, lütfen tekrar deneyin.");
                  return;
                }
                setDone(true);
              }}
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-posta adresiniz…"
                className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground"
              />
              <button type="submit" className="flex items-center gap-2 text-base font-medium">
                <Mail className="h-5 w-5" /> Abone ol
              </button>
            </form>
          )}
        </section>
      )}

      {theme.sections_visibility.showInstagram && gallery.length > 0 && (
        <section
          aria-label="Instagram galerisi"
          className="relative grid grid-cols-4 md:grid-cols-8"
        >
          {gallery.slice(0, 8).map((image) => (
            <a
              key={image.id}
              href={image.link_url || homepage.instagramUrl}
              target="_blank"
              rel="noreferrer"
              className="group aspect-square overflow-hidden bg-stone"
            >
              {image.image_url && (
                <img
                  src={image.image_url}
                  alt={image.title ?? "Instagram"}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-110 group-hover:opacity-80"
                />
              )}
            </a>
          ))}
          <a
            href={homepage.instagramUrl}
            target="_blank"
            rel="noreferrer"
            className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 bg-background px-6 py-4 text-lg font-medium shadow-sm"
          >
            <Instagram className="h-6 w-6" />
            {homepage.instagramHandle}
          </a>
        </section>
      )}

      <div
        style={{
          backgroundColor: "var(--theme-footer-bg)",
          color: "var(--theme-footer-text)",
        }}
      >
        <div className="mx-auto grid max-w-[1200px] gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_repeat(3,minmax(0,1fr))]">
          <div>
            <Link
              to="/"
              className="flex w-fit items-center text-2xl font-bold uppercase tracking-[-0.04em]"
            >
              {settings?.logo_url ? (
                <img
                  src={settings.logo_url}
                  alt={storeName}
                  style={{
                    height: `${homepage.footer_logo_height}px`,
                    width: "auto",
                    objectFit: "contain",
                  }}
                />
              ) : (
                <>
                  {storeName}
                  <span className="ml-1 h-3 w-3 rounded-full bg-[var(--theme-accent)]" />
                </>
              )}
            </Link>
            <p className="mt-5 max-w-xs text-base leading-7 opacity-75">
              {storeDescription}
            </p>
            {settings?.contact_phone && (
              <p className="mt-5 text-base">
                <strong>T:</strong>{" "}
                <span className="opacity-75">{settings.contact_phone}</span>
              </p>
            )}
            {settings?.contact_email && (
              <p className="mt-1 text-base">
                <strong>E:</strong>{" "}
                <span className="opacity-75">{settings.contact_email}</span>
              </p>
            )}
          </div>
          {menuColumns.map((column) => (
            <div key={column.id}>
              <MenuLink item={column} className="text-lg font-medium" />
              <ul className="mt-4 space-y-2">
                {column.children.map((item) => (
                  <li key={item.id}>
                    <MenuLink
                      item={item}
                      className="text-base opacity-75 transition-opacity hover:opacity-100"
                    />
                    {item.children.length > 0 && (
                      <ul className="mt-2 space-y-1 pl-3">
                        {item.children.map((child) => (
                          <li key={child.id}>
                            <MenuLink
                              item={child}
                              className="text-sm opacity-75 transition-opacity hover:opacity-100"
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div
          className="border-t"
          style={{
            borderColor: "color-mix(in oklab, var(--theme-footer-text) 15%, transparent)",
          }}
        >
          <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-6 py-6 text-sm opacity-75 md:flex-row">
            <span>
              © {new Date().getFullYear()} {storeName}. Tüm hakları saklıdır.
            </span>
            <img
              src="https://hongotheme.myshopify.com/cdn/shop/files/demo-fashion-footer-payment-icon.png?v=1660279624"
              alt="Güvenli ödeme yöntemleri"
              loading="lazy"
              className="h-7 object-contain"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
