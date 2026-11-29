import { normalizeSiteOrigin } from "./store-head";

export type SitemapEntry = {
  path: string;
  lastmod?: string | null;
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

/** ISO-8601 date for <lastmod>, or null when the stored value is missing/invalid. */
export function sitemapLastmod(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Renders a sitemap.xml document, resolving paths against the request origin. */
export function buildSitemapXml(origin: string, entries: ReadonlyArray<SitemapEntry>): string {
  const base = normalizeSiteOrigin(origin) ?? "";
  const seen = new Set<string>();
  const rows: string[] = [];

  for (const entry of entries) {
    const path = entry.path.startsWith("/") ? entry.path : `/${entry.path}`;
    const url = /^https?:\/\//i.test(entry.path) ? entry.path : `${base}${path}`;
    if (seen.has(url)) continue;
    seen.add(url);

    const lastmod = sitemapLastmod(entry.lastmod);
    rows.push(
      [
        "  <url>",
        `    <loc>${escapeXml(url)}</loc>`,
        ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
        "  </url>",
      ].join("\n"),
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    "</urlset>",
    "",
  ].join("\n");
}
