import type { PublicStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";

export const DEFAULT_STORE_NAME = "Mağaza";

export const DEFAULT_STORE_DESCRIPTION =
  "Mağazamızdaki en yeni ürünleri ve çözümleri keşfedin.";

/** Root route loader output used by every page head and the storefront bootstrap. */
export type RootStoreData = {
  storeName: string;
  faviconUrl: string | null;
  settings: PublicStoreSettings | null;
  homepage: ReturnType<typeof normalizeHomepage>;
};

type HeadMatch = { routeId: string; loaderData?: unknown };

/** Store name for a page title, read from the root route loader (store_settings.store_name). */
export function storeNameFromMatches(matches: ReadonlyArray<HeadMatch>): string {
  const root = matches.find((m) => m.routeId === "__root__");
  const data = root?.loaderData as Partial<RootStoreData> | undefined;
  return normalizeStoreName(data?.storeName);
}

export function normalizeStoreName(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed || DEFAULT_STORE_NAME;
}

/** Only allow http(s) and data-free image URLs for the favicon link. */
export function safeFaviconUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Normalizes a configured/browser origin, dropping paths, credentials and non-http protocols. */
export function normalizeSiteOrigin(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Public site origin: VITE_SITE_URL first, then the browser origin during client navigation. */
export function siteOrigin(): string | null {
  const configured = normalizeSiteOrigin(import.meta.env["VITE_SITE_URL"]);
  if (configured) return configured;
  if (typeof window !== "undefined") return normalizeSiteOrigin(window.location.origin);
  return null;
}

/** Absolute URL for canonical/structured-data tags; stays relative when no origin is known. */
export function absoluteStoreUrl(path: string, origin?: string | null): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = normalizeSiteOrigin(origin) ?? siteOrigin();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

type SeoMeta = { title: string } | { name: string; content: string } | { property: string; content: string };

type StoreSeoInput = {
  storeName: string;
  tagline?: string;
  title: string;
  description: string;
  path: string;
  image?: string | null;
  noIndex?: boolean;
  origin?: string | null;
  titleTemplate?: string;
};

/** Shared title/description/OpenGraph/canonical tags for storefront pages. */
export function storeSeoHead(input: StoreSeoInput) {
  const template = input.titleTemplate || "{page_title} | {store_name}";
  const fullTitle = template
    .replace("{page_title}", input.title)
    .replace("{store_name}", input.storeName)
    .replace("{store_tagline}", input.tagline || "");
  const url = absoluteStoreUrl(input.path, input.origin ?? null);
  const image = (input.image ?? "").trim();
  const meta: SeoMeta[] = [
    { title: fullTitle },
    { name: "description", content: input.description },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: input.description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: url },
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
  ];
  if (image) {
    meta.push(
      { property: "og:image", content: image },
      { name: "twitter:image", content: image },
    );
  }
  if (input.noIndex) meta.push({ name: "robots", content: "noindex, follow" });
  return { meta, links: [{ rel: "canonical", href: url }] };
}

/** Collapses whitespace and cuts long descriptions to a meta/SEO friendly length. */
export function truncateDescription(value: string | null | undefined, max = 160): string | null {
  const text = (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export type ShopSeoFilters = {
  category?: string | undefined;
  color?: string | undefined;
  size?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  availability?: "in" | "out" | undefined;
  brand?: string | undefined;
  gender?: string | undefined;
  metal?: string | undefined;
  tag?: string | undefined;
  spec?: Record<string, string> | undefined;
};

function hasNonCategoryFilters(filters: ShopSeoFilters): boolean {
  return Boolean(
    filters.color ||
      filters.size ||
      filters.min !== undefined ||
      filters.max !== undefined ||
      filters.availability ||
      filters.brand ||
      filters.gender ||
      filters.metal ||
      filters.tag ||
      (filters.spec && Object.keys(filters.spec).length > 0),
  );
}

/** Category/filter aware canonical path (sort is ignored because it does not change the listing). */
export function shopCanonicalPath(filters: ShopSeoFilters): string {
  const params = new URLSearchParams();
  const setText = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  setText("category", filters.category);
  setText("brand", filters.brand);
  setText("gender", filters.gender);
  setText("metal", filters.metal);
  setText("color", filters.color);
  setText("size", filters.size);
  setText("availability", filters.availability);
  setText("tag", filters.tag);
  if (filters.min !== undefined) params.set("min", String(filters.min));
  if (filters.max !== undefined) params.set("max", String(filters.max));
  const specKeys = Object.keys(filters.spec ?? {}).sort((a, b) => a.localeCompare(b));
  if (specKeys.length) {
    const spec: Record<string, string> = {};
    for (const key of specKeys) {
      const value = filters.spec?.[key];
      if (value) spec[key] = value;
    }
    if (Object.keys(spec).length) params.set("spec", JSON.stringify(spec));
  }
  const query = params.toString();
  return query ? `/shop?${query}` : "/shop";
}

/** Title describes the active category and marks filtered listings. */
export function shopSeoTitle(categoryName: string | null, filters: ShopSeoFilters): string {
  const scope = categoryName || "Ürünler";
  return hasNonCategoryFilters(filters) ? `${scope} — Filtrelenmiş Ürünler` : scope;
}

/** Description lists the active facets so filtered/category pages get unique snippets. */
export function shopSeoDescription(categoryName: string | null, filters: ShopSeoFilters): string {
  const scope = categoryName ? `${categoryName} koleksiyonunda` : "Mağazamızda";
  const parts: string[] = [];
  if (filters.color) parts.push(`${filters.color} renk`);
  if (filters.size) parts.push(`${filters.size} beden`);
  if (filters.brand) parts.push(`${filters.brand} marka`);
  if (filters.gender) parts.push(filters.gender);
  if (filters.metal) parts.push(`${filters.metal} metal`);
  if (filters.min !== undefined && filters.max !== undefined) {
    parts.push(`${filters.min}–${filters.max} TL aralığında`);
  } else if (filters.min !== undefined) {
    parts.push(`${filters.min} TL ve üzeri`);
  } else if (filters.max !== undefined) {
    parts.push(`${filters.max} TL'ye kadar`);
  }
  if (filters.availability === "in") parts.push("stokta olan");
  if (filters.availability === "out") parts.push("stokta olmayan");
  if (filters.tag === "sale") parts.push("indirimli");
  else if (filters.tag === "featured") parts.push("öne çıkan");
  else if (filters.tag) parts.push(filters.tag);
  const specValues = Object.values(filters.spec ?? {}).filter(Boolean);
  if (specValues.length) parts.push(specValues.join(", "));
  if (parts.length === 0) {
    return `${scope} en yeni ürünleri ve çözümleri keşfedin. Kategori, renk ve fiyata göre filtreleyin.`;
  }
  return `${scope} ${parts.join(", ")} ürünlerini keşfedin. Güvenli ödeme ve hızlı teslimat.`;
}

/** JSON-LD payload as a safe <script> child (`<` escaped so product text cannot close the tag). */
export function jsonLdScript(value: unknown) {
  const json = JSON.stringify(value) ?? "";
  return { type: "application/ld+json", children: json.replace(/</g, "\\u003c") };
}

export type ProductSeoData = {
  title: string;
  slug: string;
  description: string | null;
  sku: string | null;
  brand: string | null;
  images: string[];
};

type ProductJsonLdOptions = {
  url: string;
  storeName: string;
  price: number;
  inStock: boolean;
  currency?: string;
};

/** schema.org Product + Offer for Google rich results. */
export function productJsonLd(product: ProductSeoData, options: ProductJsonLdOptions) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: truncateDescription(product.description, 500) ?? undefined,
    image: product.images,
    sku: (product.sku ?? "").trim() || product.slug,
    brand: { "@type": "Brand", name: (product.brand ?? "").trim() || options.storeName },
    offers: {
      "@type": "Offer",
      url: options.url,
      price: options.price.toFixed(2),
      priceCurrency: options.currency ?? "TRY",
      availability: options.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: options.storeName },
    },
  };
}

export type BreadcrumbItem = { name: string; url: string };

/** schema.org BreadcrumbList matching the visible storefront trail. */
export function breadcrumbJsonLd(items: ReadonlyArray<BreadcrumbItem>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
