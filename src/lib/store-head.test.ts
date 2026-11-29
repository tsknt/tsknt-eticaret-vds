import { describe, expect, it } from "vitest";
import {
  absoluteStoreUrl,
  breadcrumbJsonLd,
  DEFAULT_STORE_NAME,
  jsonLdScript,
  normalizeSiteOrigin,
  normalizeStoreName,
  productJsonLd,
  safeFaviconUrl,
  shopCanonicalPath,
  shopSeoDescription,
  shopSeoTitle,
  storeNameFromMatches,
  storeSeoHead,
  truncateDescription,
} from "./store-head";

describe("store head helpers", () => {
  it("reads the store name from the root route loader data", () => {
    const matches = [
      { routeId: "__root__", loaderData: { storeName: "Acme Giyim", faviconUrl: null } },
      { routeId: "/shop", loaderData: undefined },
    ];
    expect(storeNameFromMatches(matches)).toBe("Acme Giyim");
  });

  it("falls back to the default name when root data is missing or blank", () => {
    expect(storeNameFromMatches([{ routeId: "/shop" }])).toBe(DEFAULT_STORE_NAME);
    expect(storeNameFromMatches([{ routeId: "__root__", loaderData: { storeName: "   " } }])).toBe(DEFAULT_STORE_NAME);
    expect(normalizeStoreName(null)).toBe(DEFAULT_STORE_NAME);
  });

  it("accepts only http(s) favicon URLs", () => {
    expect(safeFaviconUrl("https://cdn.example.com/fav.png")).toBe("https://cdn.example.com/fav.png");
    expect(safeFaviconUrl("javascript:alert(1)")).toBeNull();
    expect(safeFaviconUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(safeFaviconUrl("")).toBeNull();
    expect(safeFaviconUrl("not a url")).toBeNull();
  });
});
