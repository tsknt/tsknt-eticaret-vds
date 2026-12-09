import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Heart, Mail, Phone, Search, ShoppingBag, User, Menu, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { categoriesQuery, navigationMenuQuery, productsQuery, useStoreSettings } from "@/lib/store-data";
import { formatTRY } from "@/lib/format";
import { buildNavigationTree, type NavigationNode } from "@/lib/navigation";
import { CartDrawer } from "./CartDrawer";
import { StoreFooter } from "./StoreFooter";
import { MenuLink } from "./MenuLink";
import { MarketingPixels } from "./MarketingPixels";
import { WhatsAppFloatingButton } from "./WhatsAppButtons";
import { NewsletterPopup } from "./NewsletterPopup";
import { SalesNotificationToast } from "./SalesNotificationToast";
import { CookieConsentBanner } from "./CookieConsentBanner";
import { DEFAULT_WHATSAPP_GREETING, normalizeWhatsAppPosition } from "@/lib/whatsapp";
import { normalizeHomepage } from "@/lib/homepage";
import { normalizeStoreName } from "@/lib/store-head";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { themeVars, varsToCss } from "@/lib/theme";
import { useStoreTheme } from "@/lib/theme/use-theme";

function isCategoryMegaNode(item: NavigationNode): boolean {
  return (
    item.menu_type === "categories" ||
    Boolean(item.badge_text && /kategori\s*mega/i.test(item.badge_text))
  );
}

export function StoreLayout({ children }: { children: ReactNode }) {
  const theme = useStoreTheme();
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const { pathname } = useLocation();
  const isStorefront = !pathname.startsWith("/admin");
  const headingTransformCss = theme.layout.headingUppercase
    ? ";text-transform:var(--theme-heading-transform,uppercase)"
    : "";
  const css = `:root{${varsToCss(themeVars(theme))}}html{font-size:var(--theme-font-scale,100%)}body{font-family:var(--theme-font-body)}h1,h2,h3,h4{font-family:var(--theme-font-heading)${headingTransformCss}}`;
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {theme.sections_visibility.showAnnouncement && <AnnouncementBar />}
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <StoreFooter />
      <CartDrawer />
      <MarketingPixels />
      <StoreWhatsAppFloating />
      {isStorefront && (
        <>
          <NewsletterPopup
            enabled={homepage.newsletterPopupEnabled}
            image={homepage.newsletterPopupImage}
            title={homepage.newsletterPopupTitle}
            subtitle={homepage.newsletterPopupSubtitle}
            delaySec={homepage.newsletterPopupDelaySec}
          />
          <SalesNotificationToast />
          <CookieConsentBanner />
        </>
      )}
    </div>
  );
}

function StoreWhatsAppFloating() {
  const { data } = useStoreSettings();
  if (!data?.whatsapp_floating_enabled || !data.whatsapp_phone) return null;
  return (
    <WhatsAppFloatingButton
      phone={data.whatsapp_phone}
      greeting={data.whatsapp_greeting || DEFAULT_WHATSAPP_GREETING}
      position={normalizeWhatsAppPosition(data.whatsapp_position)}
    />
  );
}

function AnnouncementBar() {
  const { data } = useStoreSettings();
  return (
    <div
      style={{
        backgroundColor: "var(--theme-announcement-bg)",
        color: "var(--theme-announcement-text)",
      }}
    >
      <div className="container-store flex h-9 items-center justify-between text-xs">
        <div className="hidden items-center gap-5 md:flex">
          {data?.contact_phone && (
            <span className="flex items-center gap-1.5">
              <Phone className="h-3 w-3" />
              {data.contact_phone}
            </span>
          )}
          {data?.contact_email && (
            <span className="flex items-center gap-1.5">
              <Mail className="h-3 w-3" />
              {data.contact_email}
            </span>
          )}
        </div>
        <p className="mx-auto tracking-wide md:mx-0">
          {data?.announcement_text ?? "Yeni sezon ürünleri mağazada"}
        </p>
        <div className="hidden w-40 md:block" />
      </div>
    </div>
  );
}

const DEFAULT_HEADER_ROOTS: NavigationNode[] = [
  { id: "def-1", menu_location: "header", menu_type: "link", title: "Ana Sayfa", url: "/", parent_id: null, sort_order: 0, is_active: true, badge_text: null, image_url: null, created_at: "", children: [] },
  { id: "def-2", menu_location: "header", menu_type: "categories", title: "Kategoriler", url: "/shop", parent_id: null, sort_order: 1, is_active: true, badge_text: null, image_url: null, created_at: "", children: [] },
  { id: "def-3", menu_location: "header", menu_type: "link", title: "Tüm Ürünler", url: "/shop", parent_id: null, sort_order: 2, is_active: true, badge_text: null, image_url: null, created_at: "", children: [] },
  { id: "def-4", menu_location: "header", menu_type: "link", title: "Hakkımızda", url: "/sayfa/hakkimizda", parent_id: null, sort_order: 3, is_active: true, badge_text: null, image_url: null, created_at: "", children: [] },
  { id: "def-5", menu_location: "header", menu_type: "link", title: "İletişim", url: "/iletisim", parent_id: null, sort_order: 4, is_active: true, badge_text: null, image_url: null, created_at: "", children: [] },
];

function StoreHeader() {
  const { count, favorites, setDrawerOpen, ready: cartReady } = useCart();
  const { data: menuItems = [] } = useQuery(navigationMenuQuery("header"));
  const { data: activeCategories = [] } = useQuery(categoriesQuery);
  const { data: settings } = useStoreSettings();
  const roots = useMemo(() => {
    const t = buildNavigationTree(menuItems);
    return t.length > 0 ? t : DEFAULT_HEADER_ROOTS;
  }, [menuItems]);
  const [megaOpen, setMegaOpen] = useState<string | null>(null);
  const [activeRootCatId, setActiveRootCatId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const on = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", on, { passive: true });
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN") setSignedIn(true);
      if (event === "SIGNED_OUT") setSignedIn(false);
    });
    return () => {
      window.removeEventListener("scroll", on);
      sub.subscription.unsubscribe();
    };
  }, []);

  const parentCategories = useMemo(() => {
    const map = new Map<string, any & { children: any[] }>();
    activeCategories.forEach((c) => map.set(c.id, { ...c, children: [] }));
    const treeRoots: any[] = [];
    activeCategories.forEach((c) => {
      const node = map.get(c.id)!;
      if (c.parent_id && map.has(c.parent_id)) {
        map.get(c.parent_id)!.children.push(node);
      } else {
        treeRoots.push(node);
      }
    });
    return treeRoots;
  }, [activeCategories]);

  useEffect(() => {
    if (parentCategories.length > 0 && (!activeRootCatId || !parentCategories.some((c) => c.id === activeRootCatId))) {
      setActiveRootCatId(parentCategories[0].id);
    }
  }, [parentCategories, activeRootCatId]);

  const selectedRootCategory = useMemo(
    () => parentCategories.find((c) => c.id === activeRootCatId) ?? parentCategories[0] ?? null,
    [parentCategories, activeRootCatId],
  );

  const storeName = normalizeStoreName(settings?.store_name);
  const headerLogoHeight = normalizeHomepage(settings?.homepage_config).header_logo_height;
  const theme = useStoreTheme();
  const leftLogo = theme.layout.headerStyle === "left-logo-search";
  const stickyHeader = theme.layout.stickyHeader;
  const activeMega = roots.find((item) => item.id === megaOpen);
  const isCategoriesMega = activeMega ? isCategoryMegaNode(activeMega) : false;

  const logo = (
    <Link
      to="/"
      aria-label={storeName}
      className="flex min-w-0 items-center whitespace-nowrap text-2xl font-bold uppercase tracking-[-0.04em]"
    >
      {settings?.logo_url ? (
        <img
          src={settings.logo_url}
          alt={storeName}
          style={{ height: `${headerLogoHeight}px`, width: "auto", objectFit: "contain" }}
        />
      ) : (
        <>
          {storeName}
          <span className="ml-1 h-3 w-3 shrink-0 rounded-full bg-[var(--theme-accent)]" />
        </>
      )}
    </Link>
  );

  const icons = (
    <div className="flex shrink-0 items-center justify-end gap-3 sm:gap-5">
      <button
        aria-label="Ara"
        onClick={() => setSearchOpen(true)}
        className="flex items-center gap-2 text-sm font-medium"
      >
        <Search className="h-5 w-5" />
        <span className="hidden xl:inline">Ara</span>
      </button>
      <Link
        to={mounted && signedIn ? "/account" : "/login"}
        aria-label="Hesabım"
        className="hidden items-center gap-2 text-sm font-medium sm:flex"
      >
        <User className="h-5 w-5" />
        <span className="hidden xl:inline">Hesabım</span>
      </Link>
      <Link
        to="/favorites"
        aria-label="Favoriler"
        className="relative flex items-center gap-2 text-sm font-medium"
      >
        <Heart className="h-5 w-5" />
        <span className="hidden xl:inline">Favoriler</span>
        {mounted && <CountBadge n={favorites.length} />}
      </Link>
      <button
        aria-label="Sepet"
        className="relative flex items-center gap-2 text-sm font-medium"
        onClick={() => setDrawerOpen(true)}
      >
        <ShoppingBag className="h-5 w-5" />
        <span className="hidden xl:inline">Sepet</span>
        {mounted && cartReady && <CountBadge n={count} />}
      </button>
    </div>
  );

  return (
    <header
      className={cn(
        stickyHeader ? "sticky top-0" : "relative",
        "z-40 border-b transition-shadow",
        stickyHeader && scrolled && "shadow-sm",
      )}
      style={{
        backgroundColor: "var(--theme-header-bg)",
        color: "var(--theme-header-text)",
        borderColor: "color-mix(in oklab, var(--theme-header-text) 14%, transparent)",
      }}
      onMouseLeave={() => setMegaOpen(null)}
    >
      {leftLogo ? (
        <>
          <div className="container-store flex h-20 items-center gap-6">
            <button className="lg:hidden" aria-label="Menü" onClick={() => setMobileOpen(true)}>
              <Menu className="h-5 w-5" />
            </button>
            {logo}
            <button
              onClick={() => setSearchOpen(true)}
              className="mx-auto hidden h-11 w-full max-w-xl items-center gap-3 rounded-theme border bg-stone px-4 text-sm text-muted-foreground transition hover:border-foreground/40 md:flex"
            >
              <Search className="h-4 w-4" /> Ürün, kategori veya marka ara…
            </button>
            {icons}
          </div>
          <nav
            className="container-store hidden h-11 items-center gap-7 border-t lg:flex"
            style={{
              borderColor: "color-mix(in oklab, var(--theme-header-text) 14%, transparent)",
            }}
          >
            {roots.map((item) => {
              const hasMega =
                item.children.length > 0 ||
                Boolean(item.image_url) ||
                isCategoryMegaNode(item);
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setMegaOpen(hasMega ? item.id : null)}
                  className="relative flex h-full items-center"
                >
                  <MenuLink
                    item={item}
                    className="flex items-center gap-1 transition-opacity hover:opacity-75"
                  />
                  {hasMega && <ChevronDown className="ml-0.5 h-3.5 w-3.5 opacity-70" />}
                </div>
              );
            })}
          </nav>
        </>
      ) : (
        <div className="container-store grid h-[72px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <button
              className="shrink-0 lg:hidden"
              aria-label="Menü"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            {logo}
          </div>
          <nav className="hidden min-w-0 items-center justify-center gap-7 lg:flex">
            {roots.map((item) => {
              const hasMega =
                item.children.length > 0 ||
                Boolean(item.image_url) ||
                isCategoryMegaNode(item);
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setMegaOpen(hasMega ? item.id : null)}
                  className="relative flex h-full items-center"
                >
                  <MenuLink
                    item={item}
                    className="flex items-center gap-1 text-base font-medium transition-opacity hover:opacity-75"
                  />
                  {hasMega && <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-70" />}
                </div>
              );
            })}
          </nav>
          {icons}
        </div>
      )}

      {activeMega && (
        <div className="absolute inset-x-0 top-full hidden border-b bg-background text-foreground shadow-xl lg:block">
          {isCategoriesMega ? (
            <div className="container-store py-8">
              <div className="grid grid-cols-[260px_minmax(0,1fr)] gap-8">
                {/* Sol Panel: 1. Seviye Ana Kategoriler */}
                <div className="space-y-1 border-r pr-4">
                  <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Ana Kategoriler
                  </p>
                  {parentCategories.map((rootCat) => {
                    const isSelected = selectedRootCategory?.id === rootCat.id;
                    return (
                      <Link
                        key={rootCat.id}
                        to="/shop"
                        search={{ category: rootCat.slug }}
                        onMouseEnter={() => setActiveRootCatId(rootCat.id)}
                        onClick={() => setMegaOpen(null)}
                        className={cn(
                          "flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                          isSelected
                            ? "bg-muted text-foreground font-semibold"
                            : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                        )}
                      >
                        <span className="truncate">{rootCat.name}</span>
                        {rootCat.children?.length > 0 && (
                          <ChevronRight className="h-4 w-4 shrink-0 opacity-60" />
                        )}
                      </Link>
                    );
                  })}
                </div>

                {/* Sağ Panel: Seçili Ana Kategorinin 2. ve 3. Seviye Kırılımları */}
                <div className="flex flex-col justify-between">
                  {selectedRootCategory && (
                    <>
                      <div>
                        <div className="mb-5 flex items-center justify-between border-b pb-3">
                          <Link
                            to="/shop"
                            search={{ category: selectedRootCategory.slug }}
                            onClick={() => setMegaOpen(null)}
                            className="text-lg font-bold tracking-tight hover:text-primary"
                          >
                            {selectedRootCategory.name}
                          </Link>
                          <Link
                            to="/shop"
                            search={{ category: selectedRootCategory.slug }}
                            onClick={() => setMegaOpen(null)}
                            className="text-xs font-medium text-muted-foreground hover:text-foreground"
                          >
                            Tüm {selectedRootCategory.name} Ürünleri →
                          </Link>
                        </div>

                        <div className="grid grid-cols-2 gap-x-8 gap-y-6 xl:grid-cols-3">
                          {(selectedRootCategory.children ?? []).map((subCat: any) => (
                            <div key={subCat.id} className="space-y-2">
                              <Link
                                to="/shop"
                                search={{ category: subCat.slug }}
                                onClick={() => setMegaOpen(null)}
                                className="block text-sm font-semibold text-foreground hover:text-primary transition-colors"
                              >
                                {subCat.name}
                              </Link>
                              {subCat.children && subCat.children.length > 0 && (
                                <ul className="space-y-1.5 border-l border-border/70 pl-3">
                                  {subCat.children.slice(0, 5).map((leafCat: any) => (
                                    <li key={leafCat.id}>
                                      <Link
                                        to="/shop"
                                        search={{ category: leafCat.slug }}
                                        onClick={() => setMegaOpen(null)}
                                        className="block text-xs text-muted-foreground hover:text-foreground transition-colors"
                                      >
                                        {leafCat.name}
                                      </Link>
                                    </li>
                                  ))}
                                  {subCat.children.length > 5 && (
                                    <li>
                                      <Link
                                        to="/shop"
                                        search={{ category: subCat.slug }}
                                        onClick={() => setMegaOpen(null)}
                                        className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-medium text-primary hover:underline"
                                      >
                                        Tümünü Gör ({subCat.children.length}) →
                                      </Link>
                                    </li>
                                  )}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-8 flex items-center justify-between border-t pt-4">
                        <p className="text-xs text-muted-foreground">
                          Kurumsal tedarik ve toplu alımlar için tüm kategorileri inceleyin.
                        </p>
                        <Link
                          to="/shop"
                          onClick={() => setMegaOpen(null)}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-foreground hover:underline"
                        >
                          Tüm Kataloğu Görüntüle →
                        </Link>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="container-store grid grid-cols-[repeat(3,minmax(0,1fr))_220px] gap-8 py-10">
              {activeMega.children.map((child) => (
                <div key={child.id}>
                  <MenuLink
                    item={child}
                    onClick={() => setMegaOpen(null)}
                    className="text-sm font-bold uppercase tracking-wider hover:text-sale"
                  />
                  <ul className="mt-3 space-y-2">
                    {child.children.map((grandchild) => (
                      <li key={grandchild.id}>
                        <MenuLink
                          item={grandchild}
                          onClick={() => setMegaOpen(null)}
                          className="text-sm text-muted-foreground hover:text-foreground"
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {(activeMega.image_url ||
                activeMega.children.find((child) => child.image_url)?.image_url) && (
                <MenuLink
                  item={activeMega}
                  onClick={() => setMegaOpen(null)}
                  className="group relative col-start-4 block overflow-hidden"
                >
                  <img
                    src={
                      activeMega.image_url ??
                      activeMega.children.find((child) => child.image_url)?.image_url ??
                      ""
                    }
                    alt={activeMega.title}
                    className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-foreground/70 to-transparent p-4 text-sm font-semibold uppercase tracking-wider text-background">
                    {activeMega.title}
                  </span>
                </MenuLink>
              )}
            </div>
          )}
        </div>
      )}

      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-80 overflow-y-auto">
          <SheetTitle className="text-lg font-bold uppercase tracking-[0.2em]">
            {storeName}
          </SheetTitle>
          <nav className="mt-8 flex flex-col gap-4">
            {roots.map((item) => {
              const isCatMega = isCategoryMegaNode(item);
              return isCatMega ? (
                <details key={item.id} className="group border-b pb-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-base font-medium">
                    <span>{item.title}</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-3 flex flex-col gap-3 pl-4">
                    <Link
                      to="/shop"
                      onClick={() => setMobileOpen(false)}
                      className="text-sm font-medium text-foreground hover:underline"
                    >
                      Tüm Ürünler / Kategoriler
                    </Link>
                    {parentCategories.map((rootCat) => (
                      <details key={rootCat.id} className="group/sub border-l py-1 pl-3">
                        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
                          <Link
                            to="/shop"
                            search={{ category: rootCat.slug }}
                            onClick={() => setMobileOpen(false)}
                            className="hover:underline"
                          >
                            {rootCat.name}
                          </Link>
                          {rootCat.children && rootCat.children.length > 0 && (
                            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open/sub:rotate-180" />
                          )}
                        </summary>
                        {rootCat.children && rootCat.children.length > 0 && (
                          <div className="mt-2 flex flex-col gap-2 border-l pl-3">
                            {rootCat.children.map((sub: any) => (
                              <div key={sub.id} className="space-y-1">
                                <Link
                                  to="/shop"
                                  search={{ category: sub.slug }}
                                  onClick={() => setMobileOpen(false)}
                                  className="block text-xs font-medium text-foreground/90 hover:text-foreground"
                                >
                                  {sub.name}
                                </Link>
                                {sub.children && sub.children.length > 0 && (
                                  <div className="flex flex-col gap-1 border-l pl-2.5">
                                    {sub.children.map((leaf: any) => (
                                      <Link
                                        key={leaf.id}
                                        to="/shop"
                                        search={{ category: leaf.slug }}
                                        onClick={() => setMobileOpen(false)}
                                        className="text-[11px] text-muted-foreground hover:text-foreground"
                                      >
                                        {leaf.name}
                                      </Link>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </details>
                    ))}
                  </div>
                </details>
              ) : item.children.length ? (
                <details key={item.id} className="group border-b pb-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-base font-medium">
                    {item.title}
                    {item.badge_text && !/kategori\s*mega/i.test(item.badge_text) && (
                      <span className="rounded-sm bg-sale px-1.5 py-0.5 text-[9px] text-sale-foreground">
                        {item.badge_text}
                      </span>
                    )}
                  </summary>
                  <div className="mt-3 flex flex-col gap-3 pl-4">
                    <MenuLink
                      item={{ ...item, title: `Tüm ${item.title}` }}
                      onClick={() => setMobileOpen(false)}
                      className="text-sm font-medium"
                    />
                    {item.children.map((child) => (
                      <div key={child.id} className="space-y-2">
                        <MenuLink
                          item={child}
                          onClick={() => setMobileOpen(false)}
                          className="text-sm font-medium"
                        />
                        {child.children.length > 0 && (
                          <div className="flex flex-col gap-2 pl-4">
                            {child.children.map((grandchild) => (
                              <MenuLink
                                key={grandchild.id}
                                item={grandchild}
                                onClick={() => setMobileOpen(false)}
                                className="text-xs text-muted-foreground"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              ) : (
                <MenuLink
                  key={item.id}
                  item={item}
                  onClick={() => setMobileOpen(false)}
                  className="text-base font-medium"
                />
              );
            })}
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}

function CountBadge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-sale px-1 text-[10px] font-bold text-sale-foreground">
      {n}
    </span>
  );
}

function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const { data: products = [] } = useQuery({ ...productsQuery, enabled: open });
  const results = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr");
    if (t.length < 2) return [];
    return products.filter((p) => p.title.toLocaleLowerCase("tr").includes(t)).slice(0, 6);
  }, [q, products]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-24 max-w-2xl translate-y-0 gap-0 p-0">
        <DialogTitle className="sr-only">Ürün ara</DialogTitle>
        <div className="flex items-center gap-3 border-b px-5">
          <Search className="h-5 w-5 text-muted-foreground" />
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ne aramıştınız?"
            className="h-16 border-0 text-base shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {q.trim().length >= 2 && results.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">Sonuç bulunamadı.</p>
          )}
          {results.map((p) => (
            <button
              key={p.id}
              className="flex w-full items-center gap-4 rounded-md p-3 text-left hover:bg-muted"
              onClick={() => {
                onOpenChange(false);
                setQ("");
                navigate({ to: "/product/$slug", params: { slug: p.slug } });
              }}
            >
              <img src={p.images[0]} alt="" className="h-16 w-12 bg-[#F7F7F7] object-contain p-1" />
              <span className="flex-1 text-sm font-medium">{p.title}</span>
              <span className="text-sm font-semibold">{formatTRY(p.base_price)}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
