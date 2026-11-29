import { DEFAULT_HOMEPAGE, type HomepageConfig } from "./homepage";

export const HOMEPAGE_SECTION_TYPES = [
  "hero_slider",
  "category_grid",
  "product_carousel",
  "dual_banner",
  "wide_banner",
  "collection_tabs",
  "trust_badges",
  "blog",
  "brand_strip",
  "deal_of_day",
] as const;

export type HomepageSectionType = (typeof HOMEPAGE_SECTION_TYPES)[number];
export type HomepageSection = {
  id: string;
  type: HomepageSectionType;
  title: string;
  subtitle: string;
  categoryId: string | null;
  productCount: number;
  bannerSection: string;
};

export const HOMEPAGE_SECTION_LABELS: Record<HomepageSectionType, string> = {
  hero_slider: "Hero Slider",
  category_grid: "Kategori Vitrini",
  product_carousel: "Ürün Karuseli",
  dual_banner: "İkili Kampanya Bannerı",
  wide_banner: "Tekli Geniş Banner",
  collection_tabs: "Koleksiyon Tabları",
  trust_badges: "Güven Rozetleri",
  blog: "Blog",
  brand_strip: "Marka Şeridi",
  deal_of_day: "Günün Fırsatı",
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const isType = (value: unknown): value is HomepageSectionType =>
  typeof value === "string" && (HOMEPAGE_SECTION_TYPES as readonly string[]).includes(value);
const safeText = (value: unknown, fallback = "") =>
  typeof value === "string" ? value.slice(0, 300) : fallback;
const defaultBanner = (type: HomepageSectionType) =>
  type === "dual_banner" ? "dual_banner" : type === "wide_banner" ? "wide_banner" : type;

export function createHomepageSection(type: HomepageSectionType, id: string): HomepageSection {
  return {
    id,
    type,
    title:
      type === "product_carousel"
        ? DEFAULT_HOMEPAGE.featuredTitle
        : type === "blog"
          ? DEFAULT_HOMEPAGE.blogTitle
          : type === "collection_tabs"
            ? "Koleksiyonlar"
            : "",
    subtitle:
      type === "product_carousel"
        ? DEFAULT_HOMEPAGE.featuredSubtitle
        : type === "blog"
          ? DEFAULT_HOMEPAGE.blogSubtitle
          : type === "collection_tabs"
            ? "Seçili koleksiyonları keşfedin"
            : "",
    categoryId: null,
    productCount: type === "blog" ? 3 : 10,
    bannerSection: defaultBanner(type),
  };
}

export function defaultHomepageSections(
  homepage: HomepageConfig = DEFAULT_HOMEPAGE,
): HomepageSection[] {
  const product = createHomepageSection("product_carousel", "featured-products");
  product.title = homepage.featuredTitle;
  product.subtitle = homepage.featuredSubtitle;
  product.productCount = homepage.featuredProductCount;
  const blog = createHomepageSection("blog", "homepage-blog");
  blog.title = homepage.blogTitle;
  blog.subtitle = homepage.blogSubtitle;
  return [
    createHomepageSection("hero_slider", "hero-main"),
    createHomepageSection("trust_badges", "trust-main"),
    createHomepageSection("category_grid", "collections-main"),
    product,
    {
      ...createHomepageSection("wide_banner", "editorial-main"),
      bannerSection: "editorial_banner",
    },
    createHomepageSection("brand_strip", "brands-main"),
    createHomepageSection("deal_of_day", "deal-main"),
    blog,
  ];
}

/** Null means the legacy layout; an explicitly saved empty array intentionally renders no sections. */
export function normalizeHomepageSections(
  raw: unknown,
  homepage: HomepageConfig = DEFAULT_HOMEPAGE,
): HomepageSection[] {
  if (!Array.isArray(raw)) return defaultHomepageSections(homepage);
  const usedIds = new Set<string>();
  return raw.flatMap((value, index) => {
    const r = record(value);
    if (!isType(r["type"])) return [];
    const fallback = createHomepageSection(r["type"], `section-${index + 1}`);
    let id = safeText(r["id"], fallback.id).trim() || fallback.id;
    while (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);
    const count = Number(r["productCount"]);
    const banner = safeText(r["bannerSection"], fallback.bannerSection);
    return [
      {
        id,
        type: r["type"],
        title: safeText(r["title"], fallback.title),
        subtitle: safeText(r["subtitle"], fallback.subtitle),
        categoryId: typeof r["categoryId"] === "string" && r["categoryId"] ? r["categoryId"] : null,
        productCount: Number.isFinite(count)
          ? Math.min(24, Math.max(1, Math.round(count)))
          : fallback.productCount,
        bannerSection: /^[a-z0-9_]+$/.test(banner) ? banner : fallback.bannerSection,
      },
    ];
  });
}

export function categoryScope(
  categoryId: string | null,
  categories: { id: string; parent_id: string | null }[],
): Set<string> | null {
  if (!categoryId) return null;
  const ids = new Set([categoryId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of categories) {
      if (category.parent_id && ids.has(category.parent_id) && !ids.has(category.id)) {
        ids.add(category.id);
        changed = true;
      }
    }
  }
  return ids;
}

export function moveHomepageSection(
  sections: HomepageSection[],
  id: string,
  direction: -1 | 1,
): HomepageSection[] {
  const index = sections.findIndex((section) => section.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= sections.length) return sections;
  const next = [...sections];
  const current = next[index];
  const swap = next[target];
  if (!current || !swap) return sections;
  next[index] = swap;
  next[target] = current;
  return next;
}
