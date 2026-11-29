import { describe, expect, it } from "vitest";
import {
  buildGoogleMerchantFeedXml,
  escapeXml,
  formatMerchantPrice,
  resolveMerchantPrice,
  type GoogleMerchantProduct,
} from "./google-merchant-feed";

describe("google-merchant-feed", () => {
  it("escapes XML special characters", () => {
    expect(escapeXml("A & B < C > D \"E'")).toBe("A &amp; B &lt; C &gt; D &quot;E&apos;");
  });

  it("formats price with currency", () => {
    expect(formatMerchantPrice(150)).toBe("150.00 TRY");
    expect(formatMerchantPrice(149.9)).toBe("149.90 TRY");
  });

  it("resolves base price for non-variant products", () => {
    expect(resolveMerchantPrice({ base_price: 199.99, has_variants: false })).toBe(199.99);
  });

  it("resolves lowest in-stock variant price for variant products", () => {
    expect(
      resolveMerchantPrice({
        base_price: 300,
        has_variants: true,
        product_variants: [
          { stock_quantity: 0, price_override: 250 },
          { stock_quantity: 5, price_override: 220 },
          { stock_quantity: 3, price_override: 280 },
        ],
      }),
    ).toBe(220);
  });

  it("falls back to base price when no variant is in stock", () => {
    expect(
      resolveMerchantPrice({
        base_price: 300,
        has_variants: true,
        product_variants: [
          { stock_quantity: 0, price_override: 250 },
          { stock_quantity: 0, price_override: 220 },
        ],
      }),
    ).toBe(300);
  });

  it("renders RSS 2.0 feed with Google Merchant namespace", () => {
    const products: GoogleMerchantProduct[] = [
      {
        id: "sku-1",
        title: "Test Product",
        description: "A great product",
        link: "https://example.com/product/test-product",
        imageLink: "https://example.com/images/1.jpg",
        availability: "in stock",
        price: 99.9,
        currency: "TRY",
        brand: "Test Brand",
        googleProductCategory: "Elektronik > Telefon",
      },
    ];

    const xml = buildGoogleMerchantFeedXml({
      origin: "https://example.com",
      storeName: "Test Store",
      products,
    });

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">');
    expect(xml).toContain("<channel>");
    expect(xml).toContain("<title>Test Store</title>");
    expect(xml).toContain("<link>https://example.com/</link>");
    expect(xml).toContain("<g:id>sku-1</g:id>");
    expect(xml).toContain("<g:title>Test Product</g:title>");
    expect(xml).toContain("<g:description>A great product</g:description>");
    expect(xml).toContain("<g:link>https://example.com/product/test-product</g:link>");
    expect(xml).toContain("<g:image_link>https://example.com/images/1.jpg</g:image_link>");
    expect(xml).toContain("<g:availability>in stock</g:availability>");
    expect(xml).toContain("<g:price>99.90 TRY</g:price>");
    expect(xml).toContain("<g:brand>Test Brand</g:brand>");
    expect(xml).toContain("<g:google_product_category>Elektronik &gt; Telefon</g:google_product_category>");
  });

  it("uses title as description fallback", () => {
    const products: GoogleMerchantProduct[] = [
      {
        id: "sku-2",
        title: "No Description Product",
        description: null,
        link: "https://example.com/product/no-desc",
        imageLink: "https://example.com/images/2.jpg",
        availability: "in stock",
        price: 50,
        currency: "TRY",
        brand: "Brand",
        googleProductCategory: "Category",
      },
    ];

    const xml = buildGoogleMerchantFeedXml({
      origin: "https://example.com/",
      storeName: "Store",
      products,
    });

    expect(xml).toContain("<g:description>No Description Product</g:description>");
  });

  it("strips trailing slash from origin", () => {
    const xml = buildGoogleMerchantFeedXml({
      origin: "https://example.com/",
      storeName: "Store",
      products: [],
    });

    expect(xml).toContain("<link>https://example.com/</link>");
  });
});
