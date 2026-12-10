import { useQuery, queryOptions } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { RootStoreData } from "@/lib/store-head";
import type { TierPriceRow } from "@/lib/pricing";
import {
  attributesSummary,
  buildAttributeGroups,
  colorFromAttributes,
  decodeVariantMeta,
  isColorKey,
  isEncodedVariantMeta,
  legacyAttributes,
  type AttributeGroup,
  type VariantAttributes,
} from "@/lib/variant-attributes";
import { isSensitiveSpecKey, isTempPriceBackupKey } from "@/lib/product-meta";

export type StoreVariant = {
  id: string;
  color_name: string | null;
  color_hex: string | null;
  size: string | null;
  stock_quantity: number;
  price_override: number | null;
  sku?: string | null;
  attributes: VariantAttributes;
  compare_at_price: number | null;
  is_active: boolean;
  image_url: string | null;
};
export type StoreProduct = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  base_price: number;
  compare_at_price: number | null;
  sku?: string | null;
  is_featured: boolean;
  created_at: string;
  category_id: string | null;
  images: string[];
  variants: StoreVariant[];
  has_variants: boolean;
  stock_quantity: number;
  option_label: string;
  specifications: Spec[];
  brand: string | null;
  gender: string | null;
  metal: string | null;
  tags: string[];
  min_order_qty?: number;
  tier_prices?: TierPriceRow[];
};
export type Spec = { key: string; value: string };
export type StoreCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  image_url: string | null;
  sort_order: number;
};
export type StoreBanner = Tables<"banners">;
export type StoreBlogPost = Tables<"blog_posts">;

/** Public-safe subset of store_settings. Never includes API keys, tokens, or SMTP credentials. */
export type PublicStoreSettings = Pick<
  Tables<"store_settings">,
  | "id"
  | "store_name"
  | "currency"
  | "free_shipping_threshold"
  | "announcement_text"
  | "contact_email"
  | "contact_phone"
  | "shipping_fee"
  | "theme_config"
  | "payment_provider"
  | "payment_test_mode"
  | "cod_enabled"
  | "transfer_enabled"
  | "paytr_link_enabled"
  | "paytr_link_description"
  | "homepage_config"
  | "homepage_sections"
  | "bank_accounts"
  | "show_product_sku"
  | "ga4_measurement_id"
  | "meta_pixel_id"
  | "logo_url"
  | "favicon_url"
  | "sender_address"
  | "whatsapp_phone"
  | "whatsapp_floating_enabled"
  | "whatsapp_product_button_enabled"
  | "whatsapp_position"
  | "whatsapp_greeting"
>;

export const PUBLIC_SETTINGS_SELECT =
  "id,store_name,currency,free_shipping_threshold,announcement_text,contact_email,contact_phone,shipping_fee,theme_config,payment_provider,payment_test_mode,cod_enabled,transfer_enabled,paytr_link_enabled,paytr_link_description,homepage_config,homepage_sections,bank_accounts,show_product_sku,ga4_measurement_id,meta_pixel_id,logo_url,favicon_url,sender_address,whatsapp_phone,whatsapp_floating_enabled,whatsapp_product_button_enabled,whatsapp_position,whatsapp_greeting";

export type CartDiscountResult = {
  subtotal: number;
  campaign_id: string | null;
  campaign_ids: string[];
  campaign_name: string | null;
  campaign_discount: number;
  campaign_types: string[];
  coupon_code: string | null;
  coupon_discount: number;
  total_discount: number;
  coupon_message: string | null;
};

export type CartGift = {
  campaign_id: string;
  campaign_name: string;
  product_id: string;
  title: string;
  image_url: string | null;
};

export async function getCartDiscounts(
  items: { product_id?: string; variant_id?: string; quantity: number }[],
  code: string | null,
  paymentMethod: string | null = null,
): Promise<CartDiscountResult> {
  const { data, error } = await supabase.rpc("calculate_cart_discounts", {
    _items: items,
    ...(code ? { _code: code } : {}),
    ...(paymentMethod ? { _payment_method: paymentMethod } : {}),
  });
  if (error) throw error;
  const result = data as unknown as Omit<CartDiscountResult, "campaign_types"> & {
    campaign_ids?: string[] | null;
  };
  const campaignIds = Array.isArray(result.campaign_ids) ? result.campaign_ids : [];
  let campaignTypes: string[] = [];
  if (campaignIds.length) {
    const { data: campaigns } = await supabase
      .from("campaigns")
      .select("id,campaign_type")
      .in("id", campaignIds);
    campaignTypes = campaigns?.map((campaign) => campaign.campaign_type) ?? [];
  }
  return {
    ...result,
    campaign_ids: campaignIds,
    campaign_types: campaignTypes,
    subtotal: Number(result.subtotal),
    campaign_discount: Number(result.campaign_discount),
    coupon_discount: Number(result.coupon_discount),
    total_discount: Number(result.total_discount),
  };
}

/** 0 TL gift lines the database adds to the order when a gift campaign condition is met. */
export async function getCartGifts(
  items: { product_id?: string; variant_id?: string; quantity: number }[],
): Promise<CartGift[]> {
  const { data, error } = await supabase.rpc("cart_gifts", { _items: items });
  if (error) throw error;
  return Array.isArray(data) ? (data as unknown as CartGift[]) : [];
}

const PRODUCT_SELECT =
  "id,title,slug,description,base_price,compare_at_price,sku,is_featured,created_at,category_id,has_variants,stock_quantity,option_label,specifications,brand,gender,metal,tags,product_images(image_url,sort_order),product_variants(id,color_name,color_hex,size,stock_quantity,price_override,sku)";

type RawVariant = {
  id: string;
  color_name: string | null;
  color_hex: string | null;
  size: string | null;
  stock_quantity: number;
  price_override: number | null;
  sku?: string | null;
};
type RawProduct = Omit<StoreProduct, "images" | "variants" | "specifications"> & {
  specifications: unknown;
  product_images: { image_url: string; sort_order: number }[];
  product_variants: RawVariant[];
};
function toProduct(p: RawProduct): StoreProduct {
  const { product_images, product_variants, ...rest } = p;
  return {
    ...rest,
    base_price: Number(rest.base_price),
    compare_at_price: rest.compare_at_price != null ? Number(rest.compare_at_price) : null,
    specifications: Array.isArray(rest.specifications)
      ? (rest.specifications as Spec[]).filter(
          (s) =>
            s &&
            typeof s.key === "string" &&
            s.key.trim() &&
            !isSensitiveSpecKey(s.key) &&
            !isTempPriceBackupKey(s.key),
        )
      : [],
    images: [...product_images].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image_url),
    variants: product_variants.map((v) => {
      const meta = decodeVariantMeta(v.color_hex);
      const attributes =
        meta?.attributes ?? legacyAttributes(v.color_name, v.size, rest.option_label || "Seçenek");
      const plainHex =
        !isEncodedVariantMeta(v.color_hex) && v.color_hex && /^#[0-9a-f]{3,8}$/i.test(v.color_hex)
          ? v.color_hex
          : null;
      return {
        id: v.id,
        color_name: v.color_name,
        color_hex: meta?.color_hex ?? plainHex,
        size: v.size,
        stock_quantity: v.stock_quantity,
        price_override: v.price_override != null ? Number(v.price_override) : null,
        sku: v.sku ?? null,
        attributes,
        compare_at_price: meta?.compare_at_price ?? null,
        is_active: meta?.is_active ?? true,
        image_url: meta?.image_url ?? null,
      };
    }).filter((v) => v.is_active),
  };
}

/** Storefront-facing settings query. Reads from the public_store_settings view so secrets
 *  (Geliver/Meta/SMTP/Resend tokens) are never exposed to the browser bundle. */
export const settingsQuery = queryOptions({
  queryKey: ["store", "settings"],
  queryFn: async (): Promise<PublicStoreSettings | null> => {
    const { data, error } = await supabase
      .from("public_store_settings" as any)
      .select(PUBLIC_SETTINGS_SELECT)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data as PublicStoreSettings | null;
  },
  staleTime: 60_000,
});

const rootRoute = getRouteApi("__root__");

/** Storefront settings with the root loader's SSR bootstrap as first-render data. */
export function useStoreSettings() {
  const root = rootRoute.useLoaderData() as RootStoreData | undefined;
  return useQuery({
    ...settingsQuery,
    initialData: root?.settings ?? null,
  });
}

/** Admin-only settings query. Admin routes that need secrets must use this, not settingsQuery. */
export const adminSettingsQuery = queryOptions({
  queryKey: ["store", "admin-settings"],
  queryFn: async (): Promise<Tables<"store_settings"> | null> => {
    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  staleTime: 60_000,
});

export const categoriesQuery = queryOptions({
  queryKey: ["store", "categories"],
  queryFn: async (): Promise<StoreCategory[]> => {
    const { data, error } = await supabase
      .from("categories")
      .select("id,name,slug,parent_id,image_url,sort_order")
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return data;
  },
  staleTime: 60_000,
});

export const specFiltersQuery = queryOptions({
  queryKey: ["store", "spec-filters"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("product_spec_filters")
      .select("spec_key,label,is_visible")
      .order("label");
    if (error) throw error;
    return data;
  },
  staleTime: 60_000,
});

export const productsQuery = queryOptions({
  queryKey: ["store", "products"],
  queryFn: async (): Promise<StoreProduct[]> => {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("is_active", true)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data as unknown as RawProduct[]).map(toProduct);
  },
  staleTime: 5 * 60 * 1000, // 5 minutes
  refetchOnWindowFocus: false,
  refetchOnMount: false,
  refetchOnReconnect: false,
});

export const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ["store", "product", slug],
    queryFn: async (): Promise<StoreProduct | null> => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data ? toProduct(data as unknown as RawProduct) : null;
    },
  });

/** Unique colours of a product, in variant order. */
export function uniqueColors(p: StoreProduct) {
  const seen = new Map<string, string>();
  p.variants.forEach((v) => {
    const name = colorFromAttributes(v.attributes) ?? v.color_name;
    if (name && !seen.has(name)) seen.set(name, v.color_hex || "#cccccc");
  });
  return [...seen].map(([name, hex]) => ({ name, hex }));
}
export function uniqueSizes(p: StoreProduct) {
  return [
    ...new Set(
      p.variants
        .flatMap((v) => {
          const nonColor = Object.entries(v.attributes)
            .filter(([key]) => !isColorKey(key))
            .map(([, value]) => value.trim())
            .filter(Boolean);
          if (nonColor.length) return nonColor;
          return v.size ? [v.size] : [];
        })
        .filter((value): value is string => !!value),
    ),
  ];
}
/** Ordered attribute groups ("Ölçü", "Renk", "Malzeme"…) derived from variant combinations. */
export function variantGroups(p: StoreProduct): AttributeGroup[] {
  return buildAttributeGroups(p.variants.map((v) => v.attributes));
}
export type VariantPriceRange = { min: number; max: number };
/** Lowest/highest active combination price, for "₺X'den başlayan fiyatlarla" cards. */
export function productPriceRange(p: StoreProduct): VariantPriceRange | null {
  if (!p.has_variants || !p.variants.length) return null;
  const prices = p.variants
    .filter((v) => v.is_active)
    .map((v) => v.price_override ?? p.base_price)
    .filter((price) => Number.isFinite(price) && price >= 0);
  if (!prices.length) return null;
  return { min: Math.min(...prices), max: Math.max(...prices) };
}
export function variantLabel(v: StoreVariant): string {
  const summary = attributesSummary(v.attributes);
  if (summary) return summary;
  return [v.color_name, v.size].filter(Boolean).join(" / ");
}
export const totalStock = (p: StoreProduct) =>
  p.has_variants ? p.variants.reduce((s, v) => s + v.stock_quantity, 0) : p.stock_quantity;

export const navigationMenuQuery = (location: "header" | "footer") =>
  queryOptions({
    queryKey: ["store", "navigation", location],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("navigation_menus")
        .select("*")
        .eq("menu_location", location)
        .eq("is_active", true)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

export const HOME_BANNER_SECTIONS = [
  "hero_slider",
  "collection_grid",
  "editorial_banner",
  "brand_strip",
  "deal_of_day",
  "dual_banner",
  "wide_banner",
] as const;

export const homepageBannersQuery = queryOptions({
  queryKey: ["store", "banners", "homepage"],
  queryFn: async (): Promise<StoreBanner[]> => {
    const { data, error } = await supabase
      .from("banners")
      .select("*")
      .in("section", [...HOME_BANNER_SECTIONS])
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return data;
  },
  staleTime: 60_000,
});

export const bannerSectionQuery = (section: string) =>
  queryOptions({
    queryKey: ["store", "banners", section],
    queryFn: async (): Promise<StoreBanner[]> => {
      const { data, error } = await supabase
        .from("banners")
        .select("*")
        .eq("section", section)
        .eq("is_active", true)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

export const blogPostsQuery = queryOptions({
  queryKey: ["store", "blog-posts"],
  queryFn: async (): Promise<StoreBlogPost[]> => {
    const { data, error } = await supabase
      .from("blog_posts")
      .select("*")
      .eq("is_active", true)
      .order("sort_order")
      .order("published_at", { ascending: false });
    if (error) throw error;
    return data;
  },
  staleTime: 60_000,
});

export const pageQuery = (slug: string) =>
  queryOptions({
    queryKey: ["store", "page", slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pages")
        .select("id,slug,title,content,updated_at")
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

export const blogPostQuery = (slug: string) =>
  queryOptions({
    queryKey: ["store", "blog-post", slug],
    queryFn: async (): Promise<StoreBlogPost | null> => {
      const { data, error } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
