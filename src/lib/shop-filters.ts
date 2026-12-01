import { matchesSpecFilters } from "./spec-filters";
import { totalStock, type StoreProduct } from "./store-data";

export type AvailabilityFilter = "in" | "out";
export type ProductTagFilter = string;

export type ShopProductFilters = {
  categoryIds?: Set<string> | null;
  color?: string | undefined;
  size?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  availability?: AvailabilityFilter | undefined;
  tag?: ProductTagFilter | undefined;
  brand?: string | undefined;
  gender?: string | undefined;
  metal?: string | undefined;
  spec?: Record<string, string> | undefined;
};

export function isProductInStock(product: StoreProduct): boolean {
  return totalStock(product) > 0;
}

export function matchesProductTag(product: StoreProduct, tag: ProductTagFilter): boolean {
  if (tag === "sale") return product.compare_at_price !== null && product.compare_at_price > product.base_price;
  if (tag === "featured") return product.is_featured;
  return product.tags.includes(tag);
}

/** Storefront filtering mirrors the visible facet controls; pricing remains display-only here. */
export function filterStoreProducts(products: StoreProduct[], filters: ShopProductFilters): StoreProduct[] {
  return products.filter((product) => {
    if (filters.categoryIds && (!product.category_id || !filters.categoryIds.has(product.category_id))) return false;
    if (filters.color && !product.variants.some((variant) => variant.attributes?.["Renk"] === filters.color || variant.color_name === filters.color)) return false;
    if (filters.size && !product.variants.some((variant) => (Object.values(variant.attributes ?? {}).some((value) => value === filters.size) || variant.size === filters.size) && variant.stock_quantity > 0)) return false;
    if (filters.min !== undefined && product.base_price < filters.min) return false;
    if (filters.max !== undefined && product.base_price > filters.max) return false;
    if (filters.availability && isProductInStock(product) !== (filters.availability === "in")) return false;
    if (filters.brand && product.brand !== filters.brand) return false;
    if (filters.gender && product.gender !== filters.gender) return false;
    if (filters.metal && product.metal !== filters.metal) return false;
    if (filters.spec && !matchesSpecFilters(product, filters.spec)) return false;
    if (filters.tag && !matchesProductTag(product, filters.tag)) return false;
    return true;
  });
}
