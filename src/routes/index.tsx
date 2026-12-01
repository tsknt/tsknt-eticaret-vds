import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  CreditCard,
  MessageSquare,
  Package,
} from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { ProductCard } from "@/components/store/ProductCard";
import {
  bannerSectionQuery,
  blogPostsQuery,
  categoriesQuery,
  productsQuery,
  useStoreSettings,
  type StoreBanner,
} from "@/lib/store-data";
import { countdownParts, normalizeBannerContent, normalizeHomepage } from "@/lib/homepage";
import {
  categoryScope,
  normalizeHomepageSections,
  type HomepageSection,
} from "@/lib/homepage-sections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { gridColsClass, useStoreTheme } from "@/lib/theme/use-theme";

const HERO_OG =
  "https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-01.jpg?v=1660279624&width=1200";

export const Route = createFileRoute("/")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `${s} — Kurumsal Tedarik ve B2B Çözümleri` },
      {
        name: "description",
        content:
          "Meta Tedarik — Kurumsal tedarik, ofis, kırtasiye, teknoloji ve endüstriyel ürün çözümleri.",
      },
      { property: "og:title", content: `${s} — Kurumsal Tedarik ve B2B Çözümleri` },
      {
        property: "og:description",
        content: "Kurumsal tedarik, ofis, kırtasiye, teknoloji ve endüstriyel ürün çözümleri.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: HERO_OG },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: HERO_OG },
    ],
    };
  },
  component: Home,
});

function Home() {
  const { data: settings } = useStoreSettings();
  const homepage = normalizeHomepage(settings?.homepage_config);
  const sections = useMemo(
    () => normalizeHomepageSections(settings?.homepage_sections, homepage),
    [settings?.homepage_sections, homepage],
  );
  return (
    <StoreLayout>
      {sections.map((section) => (
        <HomeSectionView key={section.id} config={section} />
      ))}
    </StoreLayout>
  );
}

function HomeSectionView({ config }: { config: HomepageSection }) {
  switch (config.type) {
    case "hero_slider":
      return <HeroSection config={config} />;
    case "trust_badges":
      return <TrustStrip title={config.title} subtitle={config.subtitle} />;
    case "category_grid":
      return <CategoryGridSection config={config} />;
    case "product_carousel":
      return (
        <FeaturedProducts
          title={config.title}
          subtitle={config.subtitle}
          count={config.productCount}
          categoryId={config.categoryId}
          sectionId={config.id}
        />
      );
    case "wide_banner":
      return <WideBannerSection config={config} />;
    case "dual_banner":
      return <DualBannerSection config={config} />;
    case "collection_tabs":
      return <CollectionTabs config={config} />;
    case "brand_strip":
      return <BrandStripSection config={config} />;
    case "deal_of_day":
      return <DealSection config={config} />;
    case "blog":
      return (
        <BlogSection title={config.title} subtitle={config.subtitle} count={config.productCount} />
      );
  }
}

function HeroSection({ config }: { config: HomepageSection }) {
  const { data = [], isLoading } = useQuery(bannerSectionQuery(config.bannerSection));
  return (
    <HeroSlider slides={data} loading={isLoading} title={config.title} subtitle={config.subtitle} />
  );
}

function HeroSlider({
  slides,
  loading,
  title,
  subtitle,
}: {
  slides: StoreBanner[];
  loading: boolean;
  title?: string;
  subtitle?: string;
}) {
  const heroH =
    useStoreTheme().layout.heroHeight === "compact"
      ? "h-[62vh] min-h-[420px]"
      : "h-[calc(100vh-72px)] min-h-[540px]";
  const [i, setI] = useState(0);
  const n = Math.max(slides.length, 1);
  useEffect(() => {
    if (slides.length < 2) return;
    const timer = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(timer);
  }, [i, n, slides.length]);
  const go = (d: number) => setI((x) => (x + d + n) % n);
  if (!loading && slides.length === 0) return null;
  if (loading) return <section className={cn(heroH, "animate-pulse bg-stone")} />;
  return (
    <section
      aria-label="Öne çıkan koleksiyonlar"
      className={cn("relative overflow-hidden bg-stone", heroH)}
    >
      {slides.map((slide, k) => (
        <div
          key={slide.id}
          className={cn(
            "absolute inset-0 transition-opacity duration-700",
            k === i ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          <picture>
            {slide.mobile_image_url && (
              <source media="(max-width: 767px)" srcSet={slide.mobile_image_url} />
            )}
            {slide.image_url && (
              <img
                src={slide.image_url}
                alt={slide.title?.replace(/\n/g, " ") ?? "Koleksiyon"}
                className="h-full w-full object-cover"
                fetchPriority={k === 0 ? "high" : "auto"}
              />
            )}
          </picture>
          {k === i && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-background">
              <p className="animate-fade-up text-base font-normal text-background/60 md:text-lg">
                {subtitle || slide.subtitle}
              </p>
              <h1 className="animate-fade-up mt-5 whitespace-pre-line text-6xl font-medium leading-[0.95] tracking-[-0.045em] [animation-delay:120ms] md:text-8xl xl:text-[110px]">
                {title || slide.title}
              </h1>
              <a
                href={slide.link_url || "/shop"}
                className="animate-fade-up mt-10 inline-flex items-center gap-3 rounded-[4px] border border-background/20 px-8 py-4 text-base font-medium text-background transition hover:bg-background hover:text-foreground [animation-delay:240ms]"
              >
                {slide.button_text || "Koleksiyonu keşfet"}
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          )}
        </div>
      ))}
      {slides.length > 1 && (
        <>
          <button
            aria-label="Önceki slayt"
            onClick={() => go(-1)}
            className="absolute left-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-background/25 text-background transition hover:bg-background hover:text-foreground md:left-10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            aria-label="Sonraki slayt"
            onClick={() => go(1)}
            className="absolute right-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-background/25 text-background transition hover:bg-background hover:text-foreground md:right-10"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="absolute inset-x-0 bottom-10 flex items-center justify-center gap-3">
            {slides.map((slide, k) => (
              <button
                key={slide.id}
                aria-label={`Slayt ${k + 1}`}
                onClick={() => setI(k)}
                className={cn(
                  "h-2 w-2 rounded-full bg-background",
                  k === i && "ring-4 ring-background/20",
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function TrustStrip({ title, subtitle }: { title?: string; subtitle?: string }) {
  const items = [
    { icon: Package, title: "Ücretsiz kargo", text: "Standart teslimat" },
    { icon: BadgePercent, title: "Özel indirimler", text: "Garantili tasarruf" },
    { icon: CreditCard, title: "Alıcı koruması", text: "Güvenli ödeme" },
    { icon: MessageSquare, title: "Müşteri hizmetleri", text: "Bize ulaşın" },
  ];
  return (
    <section className="border-b">
      {title && (
        <div className="container-store pt-14">
          <SectionTitle title={title} subtitle={subtitle ?? ""} />
        </div>
      )}
      <div className="container-store grid grid-cols-2 gap-y-7 py-10 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.title} className="flex items-center justify-center gap-4 px-2">
            <item.icon className="h-9 w-9 shrink-0" strokeWidth={1.4} />
            <div>
              <p className="text-base font-medium leading-tight md:text-lg">{item.title}</p>
              <p className="mt-1 text-sm text-muted-foreground md:text-base">{item.text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-12 text-center">
      <h2 className="text-4xl font-medium leading-tight tracking-[-0.025em] md:text-[45px]">
        {title}
      </h2>
      <p className="mt-2 text-lg text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function CategoryGridSection({ config }: { config: HomepageSection }) {
  const { data = [] } = useQuery(bannerSectionQuery(config.bannerSection));
  return <CollectionGrid items={data} title={config.title} subtitle={config.subtitle} />;
}

function CollectionGrid({
  items,
  title,
  subtitle,
}: {
  items: StoreBanner[];
  title?: string;
  subtitle?: string;
}) {
  const groups = useMemo(
    () => ({
      wide: items.find((b) => normalizeBannerContent(b.content).layout === "wide"),
      tall: items.find((b) => normalizeBannerContent(b.content).layout === "tall"),
      small: items.filter((b) => normalizeBannerContent(b.content).layout === "small").slice(0, 2),
    }),
    [items],
  );
  if (!items.length) return null;
  return (
    <section className="container-store pt-6">
      {title && <SectionTitle title={title} subtitle={subtitle ?? ""} />}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="grid grid-cols-2 gap-5">
          {groups.wide && (
            <CollectionCard banner={groups.wide} className="col-span-2 aspect-[2/1]" />
          )}
          {groups.small.map((b) => (
            <CollectionCard key={b.id} banner={b} className="aspect-square" />
          ))}
        </div>
        {groups.tall && (
          <CollectionCard banner={groups.tall} className="aspect-[4/5] md:aspect-auto md:h-full" />
        )}
      </div>
    </section>
  );
}

function CollectionCard({ banner, className }: { banner: StoreBanner; className?: string }) {
  const content = normalizeBannerContent(banner.content);
  const wide = content.layout === "wide",
    tall = content.layout === "tall";
  return (
    <a
      href={banner.link_url || "/shop"}
      className={cn("group relative block overflow-hidden bg-stone", className)}
    >
      {banner.image_url && (
        <img
          src={banner.image_url}
          alt={banner.title?.replace(/\n/g, " ") || "Koleksiyon"}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      )}
      {!content.image_only && (
        <div
          className={cn(
            "absolute top-1/2 -translate-y-1/2",
            tall ? "right-6 text-left md:right-10" : wide ? "left-[48%]" : "left-5 md:left-8",
          )}
        >
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] md:text-xs">
            {banner.subtitle}
          </p>
          <h3
            className={cn(
              "mt-2 whitespace-pre-line font-medium leading-[1.05] tracking-[-0.035em]",
              tall ? "text-4xl md:text-5xl" : "text-3xl md:text-[42px]",
            )}
          >
            {banner.title}
          </h3>
          <span className="mt-6 inline-block border border-foreground/15 bg-background/70 px-5 py-2.5 text-xs font-medium transition group-hover:bg-foreground group-hover:text-background md:text-sm">
            {banner.button_text}
          </span>
        </div>
      )}
    </a>
  );
}

function FeaturedProducts({
  title,
  subtitle,
  count,
  categoryId,
  sectionId,
}: {
  title: string;
  subtitle: string;
  count: number;
  categoryId: string | null;
  sectionId: string;
}) {
  const { data: products = [], isLoading } = useQuery(productsQuery);
  const { data: categories = [] } = useQuery(categoriesQuery);
  const cols = useStoreTheme().layout.gridColumns;
  const scope = categoryScope(categoryId, categories);
  const list = products
    .filter((product) => !scope || (product.category_id && scope.has(product.category_id)))
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured))
    .slice(0, count);
  return (
    <section className="container-store py-24">
      <SectionTitle title={title} subtitle={subtitle} />
      <div
        data-testid="featured-product-grid"
        className={cn(
          "grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3 md:gap-x-7",
          gridColsClass(cols),
        )}
      >
        {isLoading &&
          Array.from({ length: count }).map((_, k) => (
            <div
              key={k}
              className="animate-pulse bg-stone"
              style={{ aspectRatio: "var(--theme-aspect)" }}
            />
          ))}
        {list.map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            tracking={{ sectionId, sectionType: "product_carousel" }}
          />
        ))}
      </div>
    </section>
  );
}

function WideBannerSection({ config }: { config: HomepageSection }) {
  const { data = [] } = useQuery(bannerSectionQuery(config.bannerSection));
  return <EditorialPromo banner={data[0]} title={config.title} subtitle={config.subtitle} />;
}

function EditorialPromo({
  banner,
  title,
  subtitle,
}: {
  banner: StoreBanner | undefined;
  title?: string;
  subtitle?: string;
}) {
  if (!banner) return null;
  const content = normalizeBannerContent(banner.content);
  return (
    <section className="mx-auto max-w-[1200px] px-4 pb-20">
      <div className="grid items-stretch md:grid-cols-[1fr_80px_1fr]">
        {banner.image_url && (
          <img
            src={banner.image_url}
            alt={banner.title?.replace(/\n/g, " ") ?? "Yeni koleksiyon"}
            loading="lazy"
            className="h-full min-h-[320px] w-full object-cover"
          />
        )}
        <div className="hidden items-center justify-center border-x md:flex">
          <p className="text-xs font-medium uppercase tracking-[0.22em] [writing-mode:vertical-rl]">
            {subtitle || banner.subtitle}
          </p>
        </div>
        <div className="flex flex-col justify-center py-10 md:pl-10 md:pr-4">
          <p className="text-xs font-medium uppercase tracking-[0.2em] md:hidden">
            {subtitle || banner.subtitle}
          </p>
          <h2 className="whitespace-pre-line text-4xl font-medium leading-[1.05] tracking-[-0.035em] md:text-[55px]">
            {title || banner.title}
          </h2>
          <p className="mt-6 max-w-md text-lg leading-8 text-muted-foreground">
            {content.description}
          </p>
          <Button asChild className="mt-8 h-14 w-fit rounded-[4px] px-7 text-base font-medium">
            <a href={banner.link_url || "/shop"}>{banner.button_text}</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function DualBannerSection({ config }: { config: HomepageSection }) {
  const { data = [] } = useQuery(bannerSectionQuery(config.bannerSection));
  const items = data.slice(0, 2);
  if (!items.length) return null;
  return (
    <section className="container-store py-20">
      {config.title && <SectionTitle title={config.title} subtitle={config.subtitle} />}
      <div className="grid gap-5 md:grid-cols-2">
        {items.map((banner) => (
          <a
            key={banner.id}
            href={banner.link_url || "/shop"}
            className="group relative min-h-[320px] overflow-hidden bg-stone"
          >
            {banner.image_url && (
              <img
                src={banner.image_url}
                alt={banner.title ?? "Kampanya"}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            )}
            <div className="absolute inset-0 flex flex-col justify-center bg-foreground/15 p-8 text-background md:p-12">
              <p className="text-xs font-medium uppercase tracking-[0.2em]">{banner.subtitle}</p>
              <h3 className="mt-3 max-w-md whitespace-pre-line text-4xl font-medium leading-tight">
                {banner.title}
              </h3>
              <span className="mt-7 w-fit border border-background/40 px-5 py-3 text-sm font-medium transition group-hover:bg-background group-hover:text-foreground">
                {banner.button_text || "Keşfet"}
              </span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}

function CollectionTabs({ config }: { config: HomepageSection }) {
  const { data: categories = [] } = useQuery(categoriesQuery);
  const { data: products = [] } = useQuery(productsQuery);
  const target = categories.find((category) => category.id === config.categoryId);
  const tabs = target
    ? [target, ...categories.filter((category) => category.parent_id === target.id)].slice(0, 6)
    : categories.filter((category) => !category.parent_id).slice(0, 6);
  const [active, setActive] = useState("");
  useEffect(() => {
    if (tabs[0] && !tabs.some((tab) => tab.id === active)) setActive(tabs[0].id);
  }, [active, tabs]);
  const scope = categoryScope(active || null, categories);
  const list = products
    .filter((product) => scope && product.category_id && scope.has(product.category_id))
    .slice(0, config.productCount);
  if (!tabs.length) return null;
  return (
    <section className="container-store py-24">
      <SectionTitle title={config.title || "Koleksiyonlar"} subtitle={config.subtitle} />
      <div
        role="tablist"
        aria-label="Koleksiyonlar"
        className="mb-10 flex flex-wrap justify-center gap-2"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => setActive(tab.id)}
            className={cn(
              "border-b-2 px-4 py-2 text-sm font-medium transition",
              active === tab.id
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3 md:gap-x-7 lg:grid-cols-4">
        {list.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            tracking={{ sectionId: config.id, sectionType: "collection_tabs" }}
          />
        ))}
      </div>
      {!list.length && (
        <p className="py-10 text-center text-muted-foreground">
          Bu koleksiyonda gösterilecek ürün bulunamadı.
        </p>
      )}
    </section>
  );
}

function BrandStripSection({ config }: { config: HomepageSection }) {
  const { data = [] } = useQuery(bannerSectionQuery(config.bannerSection));
  return <BrandStrip items={data} title={config.title} subtitle={config.subtitle} />;
}

function BrandStrip({
  items,
  title,
  subtitle,
}: {
  items: StoreBanner[];
  title?: string;
  subtitle?: string;
}) {
  if (!items.length) return null;
  return (
    <section className="mx-auto max-w-[1140px] px-6 pb-20">
      {title && <SectionTitle title={title} subtitle={subtitle ?? ""} />}
      <div className="grid grid-cols-2 items-center gap-10 md:grid-cols-4">
        {items.map((brand) => (
          <a
            key={brand.id}
            href={brand.link_url || "/shop"}
            className="flex h-16 items-center justify-center opacity-80 transition hover:opacity-100"
          >
            {brand.image_url && (
              <img
                src={brand.image_url}
                alt={brand.title ?? "Marka"}
                loading="lazy"
                className="max-h-14 max-w-full object-contain"
              />
            )}
          </a>
        ))}
      </div>
    </section>
  );
}

function useCountdown(endsAt: string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now === null ? null : countdownParts(endsAt, now);
}

function DealSection({ config }: { config: HomepageSection }) {
  const { data = [] } = useQuery(bannerSectionQuery(config.bannerSection));
  return <DealOfTheDay banner={data[0]} title={config.title} subtitle={config.subtitle} />;
}

function DealOfTheDay({
  banner,
  title,
  subtitle,
}: {
  banner: StoreBanner | undefined;
  title?: string;
  subtitle?: string;
}) {
  const content = normalizeBannerContent(banner?.content);
  const time = useCountdown(content.ends_at);
  if (!banner) return null;
  const parts = [
    ["GÜN", time?.days],
    ["SAAT", time?.hours],
    ["DAKİKA", time?.minutes],
    ["SANİYE", time?.seconds],
  ];
  return (
    <section
      className="relative flex min-h-[540px] items-center justify-center bg-stone bg-cover bg-center px-6 py-20 text-center"
      style={{ backgroundImage: banner.image_url ? `url(${banner.image_url})` : undefined }}
    >
      <div className="relative z-10 text-background">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--theme-accent)]">
          {subtitle || banner.subtitle}
        </p>
        <h2 className="mt-4 text-5xl font-medium tracking-[-0.035em] md:text-7xl">
          {title || banner.title}
        </h2>
        <div className="mt-8 flex items-start justify-center gap-3 md:gap-7">
          {parts.map(([label, value], index) => (
            <div key={label as string} className="flex items-start gap-3 md:gap-7">
              {index > 0 && <span className="pt-1 text-4xl font-light text-background/35">:</span>}
              <div>
                <div className="text-4xl font-medium tabular-nums md:text-5xl">
                  {String(value ?? 0).padStart(2, "0")}
                </div>
                <div className="mt-1 text-[10px] font-normal uppercase text-background/60">
                  {label}
                </div>
              </div>
            </div>
          ))}
        </div>
        <Button
          asChild
          variant="secondary"
          className="mt-9 h-14 rounded-[4px] px-7 text-base font-medium"
        >
          <a href={banner.link_url || "/shop"}>{banner.button_text}</a>
        </Button>
      </div>
    </section>
  );
}

function BlogSection({
  title,
  subtitle,
  count,
}: {
  title: string;
  subtitle: string;
  count: number;
}) {
  const { data: posts = [] } = useQuery(blogPostsQuery);
  if (!posts.length) return null;
  const date = (value: string) =>
    new Date(`${value}T00:00:00`).toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-24">
      <SectionTitle title={title} subtitle={subtitle} />
      <div className="grid gap-8 md:grid-cols-3">
        {posts.slice(0, count).map((post) => (
          <Link key={post.id} to="/blog" className="group">
            <div className="relative aspect-[6/7] overflow-hidden bg-stone">
              <img
                src={post.image_url}
                alt={post.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-x-6 bottom-6 text-center">
                <div className="bg-background px-5 py-6">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {post.tag}
                  </p>
                  <h3 className="mt-3 text-lg font-medium leading-6">{post.title}</h3>
                </div>
                <div className="bg-foreground px-3 py-3 text-[10px] uppercase tracking-wide text-background">
                  {date(post.published_at)}
                  {post.author && (
                    <span className="ml-2 border-l border-background/30 pl-2">
                      Yazan {post.author}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
