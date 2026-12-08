export type HomepageConfig = {
  featuredTitle: string;
  featuredSubtitle: string;
  featuredProductCount: 5 | 10;
  blogTitle: string;
  blogSubtitle: string;
  newsletterTitle: string;
  instagramHandle: string;
  instagramUrl: string;
  header_logo_height: number;
  footer_logo_height: number;
  shop_banner_title: string;
  shop_banner_subtitle: string;
  shop_banner_image_url: string;
  company_address: string;
  map_coordinates: string;
  map_embed_url: string;
  store_tagline: string;
  seo_title_template: string;
  seo_meta_description: string;
  blog_section_title: string;
  catalog_label: string;
  /** Newsletter popup */
  newsletterPopupEnabled: boolean;
  newsletterPopupImage: string;
  newsletterPopupTitle: string;
  newsletterPopupSubtitle: string;
  newsletterPopupDelaySec: number;
  newsletterPopupDescription: string;
  newsletterPopupImageUrl: string;
  newsletterPopupButtonText: string;
  newsletterPopupDismissLabel: string;
  /** Live sales notification */
  salesToastEnabled: boolean;
  salesNotificationEnabled: boolean;
  salesNotificationTitle: string;
  salesNotificationInterval: number;
  /** Cookie consent */
  cookieBannerEnabled: boolean;
  cookieBannerText: string;
  cookiePolicyUrl: string;
  cookieConsentEnabled: boolean;
  cookieConsentText: string;
  cookieConsentPolicyLabel: string;
  cookieConsentPolicyUrl: string;
  cookieConsentButtonText: string;
  email_templates?: unknown;
};

export const DEFAULT_HOMEPAGE: HomepageConfig = {
  featuredTitle: "Öne Çıkan Ürünler",
  featuredSubtitle: "En popüler trendleri takip edin",
  featuredProductCount: 10,
  blogTitle: "Blog & Haberler",
  blogSubtitle: "En yeni ve ilham veren yazılar",
  newsletterTitle: "%30 indirim için abone olun!",
  instagramHandle: "Mağazam",
  instagramUrl: "https://www.instagram.com/",
  header_logo_height: 40,
  footer_logo_height: 48,
  shop_banner_title: "Mağaza",
  shop_banner_subtitle: "Mağazamızdaki en yeni ürünleri ve çözümleri keşfedin.",
  shop_banner_image_url: "",
  company_address: "",
  map_coordinates: "",
  map_embed_url: "",
  store_tagline: "Kaliteli Ürünler ve Güvenilir Hizmet",
  seo_title_template: "{page_title} | {store_name}",
  seo_meta_description: "Mağazamızdaki en yeni ürünleri ve çözümleri keşfedin.",
  blog_section_title: "Blog & Haberler",
  catalog_label: "Ürünler",
  newsletterPopupEnabled: false,
  newsletterPopupImage: "",
  newsletterPopupTitle: "İlk alışverişinize %10 indirim",
  newsletterPopupSubtitle: "Yeni ürünler ve kampanyalardan ilk siz haberdar olun.",
  newsletterPopupDelaySec: 4,
  newsletterPopupDescription: "Yeni ürünler ve kampanyalardan ilk siz haberdar olun.",
  newsletterPopupImageUrl: "",
  newsletterPopupButtonText: "Abone Ol",
  newsletterPopupDismissLabel: "Bir daha gösterme",
  salesToastEnabled: false,
  salesNotificationEnabled: false,
  salesNotificationTitle: "az önce satın aldı",
  salesNotificationInterval: 20,
  cookieBannerEnabled: true,
  cookieBannerText: "Deneyiminizi iyileştirmek ve alışveriş deneyiminizi kişiselleştirmek için çerezleri kullanıyoruz.",
  cookiePolicyUrl: "/gizlilik-politikasi",
  cookieConsentEnabled: true,
  cookieConsentText: "Deneyiminizi iyileştirmek ve alışveriş deneyiminizi kişiselleştirmek için çerezleri kullanıyoruz.",
  cookieConsentPolicyLabel: "Gizlilik Politikası",
  cookieConsentPolicyUrl: "/gizlilik-politikasi",
  cookieConsentButtonText: "Kabul Et",
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown, fallback: string) => typeof value === "string" && value.trim() ? value.trim() : fallback;
const logoHeight = (value: unknown, fallback: number) => {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(120, Math.max(24, Math.round(n))) : fallback;
};
const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const intervalSeconds = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(120, Math.max(10, Math.round(n))) : fallback;
};
const delaySeconds = (value: unknown, fallback: number) => {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(60, Math.max(0, Math.round(n))) : fallback;
};

/** Keeps stored homepage copy complete and restricts the product rail to the two Hongo layouts. */
export function normalizeHomepage(raw: unknown): HomepageConfig {
  const r = record(raw);
  return {
    ...(r["email_templates"] !== undefined ? { email_templates: r["email_templates"] } : {}),
    featuredTitle: text(r["featuredTitle"], DEFAULT_HOMEPAGE.featuredTitle),
    featuredSubtitle: text(r["featuredSubtitle"], DEFAULT_HOMEPAGE.featuredSubtitle),
    featuredProductCount: r["featuredProductCount"] === 5 ? 5 : 10,
    blogTitle: text(r["blogTitle"], DEFAULT_HOMEPAGE.blogTitle),
    blogSubtitle: text(r["blogSubtitle"], DEFAULT_HOMEPAGE.blogSubtitle),
    newsletterTitle: text(r["newsletterTitle"], DEFAULT_HOMEPAGE.newsletterTitle),
    instagramHandle: text(r["instagramHandle"], DEFAULT_HOMEPAGE.instagramHandle),
    instagramUrl: text(r["instagramUrl"], DEFAULT_HOMEPAGE.instagramUrl),
    header_logo_height: logoHeight(r["header_logo_height"], DEFAULT_HOMEPAGE.header_logo_height),
    footer_logo_height: logoHeight(r["footer_logo_height"], DEFAULT_HOMEPAGE.footer_logo_height),
    shop_banner_title: text(r["shop_banner_title"], DEFAULT_HOMEPAGE.shop_banner_title),
    shop_banner_subtitle: text(r["shop_banner_subtitle"], DEFAULT_HOMEPAGE.shop_banner_subtitle),
    shop_banner_image_url: typeof r["shop_banner_image_url"] === "string" ? r["shop_banner_image_url"].trim() : DEFAULT_HOMEPAGE.shop_banner_image_url,
    company_address: text(r["company_address"], DEFAULT_HOMEPAGE.company_address),
    map_coordinates: text(r["map_coordinates"], DEFAULT_HOMEPAGE.map_coordinates),
    map_embed_url: typeof r["map_embed_url"] === "string" ? r["map_embed_url"].trim() : DEFAULT_HOMEPAGE.map_embed_url,
    store_tagline: text(r["store_tagline"], DEFAULT_HOMEPAGE.store_tagline),
    seo_title_template: text(r["seo_title_template"], DEFAULT_HOMEPAGE.seo_title_template),
    seo_meta_description: text(r["seo_meta_description"], DEFAULT_HOMEPAGE.seo_meta_description),
    blog_section_title: text(r["blog_section_title"], DEFAULT_HOMEPAGE.blog_section_title),
    catalog_label: text(r["catalog_label"], DEFAULT_HOMEPAGE.catalog_label),
    newsletterPopupEnabled: flag(r["newsletterPopupEnabled"], DEFAULT_HOMEPAGE.newsletterPopupEnabled),
    newsletterPopupImage:
      typeof r["newsletterPopupImage"] === "string"
        ? r["newsletterPopupImage"].trim()
        : typeof r["newsletterPopupImageUrl"] === "string"
          ? r["newsletterPopupImageUrl"].trim()
          : DEFAULT_HOMEPAGE.newsletterPopupImage,
    newsletterPopupTitle: text(r["newsletterPopupTitle"], DEFAULT_HOMEPAGE.newsletterPopupTitle),
    newsletterPopupSubtitle: text(
      r["newsletterPopupSubtitle"] ?? r["newsletterPopupDescription"],
      DEFAULT_HOMEPAGE.newsletterPopupSubtitle,
    ),
    newsletterPopupDelaySec: delaySeconds(
      r["newsletterPopupDelaySec"],
      DEFAULT_HOMEPAGE.newsletterPopupDelaySec,
    ),
    newsletterPopupDescription: text(r["newsletterPopupDescription"] ?? r["newsletterPopupSubtitle"], DEFAULT_HOMEPAGE.newsletterPopupDescription),
    newsletterPopupImageUrl:
      typeof r["newsletterPopupImageUrl"] === "string"
        ? r["newsletterPopupImageUrl"].trim()
        : typeof r["newsletterPopupImage"] === "string"
          ? r["newsletterPopupImage"].trim()
          : DEFAULT_HOMEPAGE.newsletterPopupImageUrl,
    newsletterPopupButtonText: text(r["newsletterPopupButtonText"], DEFAULT_HOMEPAGE.newsletterPopupButtonText),
    newsletterPopupDismissLabel: text(r["newsletterPopupDismissLabel"], DEFAULT_HOMEPAGE.newsletterPopupDismissLabel),
    salesToastEnabled: flag(
      r["salesToastEnabled"] !== undefined ? r["salesToastEnabled"] : r["salesNotificationEnabled"],
      DEFAULT_HOMEPAGE.salesToastEnabled,
    ),
    salesNotificationEnabled: flag(
      r["salesNotificationEnabled"] !== undefined ? r["salesNotificationEnabled"] : r["salesToastEnabled"],
      DEFAULT_HOMEPAGE.salesNotificationEnabled,
    ),
    salesNotificationTitle: text(r["salesNotificationTitle"], DEFAULT_HOMEPAGE.salesNotificationTitle),
    salesNotificationInterval: intervalSeconds(r["salesNotificationInterval"], DEFAULT_HOMEPAGE.salesNotificationInterval),
    cookieBannerEnabled: flag(
      r["cookieBannerEnabled"] !== undefined ? r["cookieBannerEnabled"] : r["cookieConsentEnabled"],
      DEFAULT_HOMEPAGE.cookieBannerEnabled,
    ),
    cookieBannerText: text(
      r["cookieBannerText"] ?? r["cookieConsentText"],
      DEFAULT_HOMEPAGE.cookieBannerText,
    ),
    cookiePolicyUrl: text(
      r["cookiePolicyUrl"] ?? r["cookieConsentPolicyUrl"],
      DEFAULT_HOMEPAGE.cookiePolicyUrl,
    ),
    cookieConsentEnabled: flag(
      r["cookieConsentEnabled"] !== undefined ? r["cookieConsentEnabled"] : r["cookieBannerEnabled"],
      DEFAULT_HOMEPAGE.cookieConsentEnabled,
    ),
    cookieConsentText: text(r["cookieConsentText"] ?? r["cookieBannerText"], DEFAULT_HOMEPAGE.cookieConsentText),
    cookieConsentPolicyLabel: text(r["cookieConsentPolicyLabel"], DEFAULT_HOMEPAGE.cookieConsentPolicyLabel),
    cookieConsentPolicyUrl: text(r["cookieConsentPolicyUrl"] ?? r["cookiePolicyUrl"], DEFAULT_HOMEPAGE.cookieConsentPolicyUrl),
    cookieConsentButtonText: text(r["cookieConsentButtonText"], DEFAULT_HOMEPAGE.cookieConsentButtonText),
  };
}

export type BannerContent = {
  layout: "wide" | "tall" | "small";
  description: string;
  ends_at: string;
  image_only: boolean;
};

export function normalizeBannerContent(raw: unknown): BannerContent {
  const r = record(raw);
  return {
    layout: r["layout"] === "wide" || r["layout"] === "tall" ? r["layout"] : "small",
    description: typeof r["description"] === "string" ? r["description"] : "",
    ends_at: typeof r["ends_at"] === "string" ? r["ends_at"] : "",
    image_only: r["image_only"] === true,
  };
}

export type CountdownParts = { days: number; hours: number; minutes: number; seconds: number };

/** Calendar-independent countdown used by the deal banner; expired or invalid dates read as zero. */
export function countdownParts(endsAt: string, now: number): CountdownParts {
  const end = new Date(endsAt).getTime();
  const diff = Number.isFinite(end) ? Math.max(0, end - now) : 0;
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    seconds: Math.floor((diff % 60_000) / 1000),
  };
}

export function isoToDateTimeLocal(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function dateTimeLocalToIso(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}
