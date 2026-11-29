export type GoogleMerchantProduct = {
  id: string;
  title: string;
  description: string | null;
  link: string;
  imageLink: string;
  availability: "in stock" | "out of stock";
  price: number;
  currency: string;
  brand: string;
  googleProductCategory: string;
};

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}

export function formatMerchantPrice(value: number, currency = "TRY"): string {
  return `${value.toFixed(2)} ${currency}`;
}

export function resolveMerchantPrice(product: {
  base_price: number;
  has_variants: boolean;
  product_variants?: Array<{ stock_quantity: number; price_override: number | null }> | null;
}): number {
  let price = Number(product.base_price);
  if (product.has_variants && product.product_variants?.length) {
    const variantPrices = product.product_variants
      .filter((variant) => variant.stock_quantity > 0 && variant.price_override != null)
      .map((variant) => Number(variant.price_override));
    if (variantPrices.length) {
      price = Math.min(...variantPrices);
    }
  }
  return price;
}

function renderItem(product: GoogleMerchantProduct): string {
  const description = product.description?.trim() || product.title;
  return [
    "    <item>",
    `      <g:id>${escapeXml(product.id)}</g:id>`,
    `      <g:title>${escapeXml(product.title)}</g:title>`,
    `      <g:description>${escapeXml(description)}</g:description>`,
    `      <g:link>${escapeXml(product.link)}</g:link>`,
    `      <g:image_link>${escapeXml(product.imageLink)}</g:image_link>`,
    `      <g:availability>${escapeXml(product.availability)}</g:availability>`,
    `      <g:price>${escapeXml(formatMerchantPrice(product.price, product.currency))}</g:price>`,
    `      <g:brand>${escapeXml(product.brand)}</g:brand>`,
    `      <g:google_product_category>${escapeXml(product.googleProductCategory)}</g:google_product_category>`,
    "    </item>",
  ].join("\n");
}

export function buildGoogleMerchantFeedXml(options: {
  origin: string;
  storeName: string;
  products: ReadonlyArray<GoogleMerchantProduct>;
}): string {
  const base = options.origin.replace(/\/$/, "");
  const storeLink = `${base}/`;
  const items = options.products.map(renderItem).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    "  <channel>",
    `    <title>${escapeXml(options.storeName)}</title>`,
    `    <link>${escapeXml(storeLink)}</link>`,
    `    <description>${escapeXml(`${options.storeName} ürün kataloğu`)}</description>`,
    ...(items.length ? ["", items] : []),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
