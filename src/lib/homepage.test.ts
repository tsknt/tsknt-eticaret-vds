import { describe, expect, it } from "vitest";
import { countdownParts, DEFAULT_HOMEPAGE, normalizeBannerContent, normalizeHomepage } from "./homepage";

describe("homepage content", () => {
  it("shows ten products in the Hongo layout by default and allows the five-product layout", () => {
    expect(normalizeHomepage(null).featuredProductCount).toBe(10);
    expect(normalizeHomepage({ featuredProductCount: 5 }).featuredProductCount).toBe(5);
    expect(normalizeHomepage({ featuredProductCount: 20 }).featuredProductCount).toBe(10);
  });

  it("keeps custom section copy and falls back when fields are blank", () => {
    const config = normalizeHomepage({ featuredTitle: "Sezonun Seçkisi", blogTitle: "  ", newsletterTitle: "Fırsatları kaçırmayın" });
    expect(config.featuredTitle).toBe("Sezonun Seçkisi");
    expect(config.blogTitle).toBe(DEFAULT_HOMEPAGE.blogTitle);
    expect(config.newsletterTitle).toBe("Fırsatları kaçırmayın");
  });

  it("calculates days, hours, minutes and seconds from the admin-selected end date", () => {
    expect(countdownParts("2026-12-02T03:04:05.000Z", Date.parse("2026-12-01T00:00:00.000Z"))).toEqual({ days: 1, hours: 3, minutes: 4, seconds: 5 });
    expect(countdownParts("2026-11-01T00:00:00.000Z", Date.parse("2026-12-01T00:00:00.000Z"))).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it("reads only supported banner layout values", () => {
    expect(normalizeBannerContent({ layout: "wide", image_only: true }).layout).toBe("wide");
    expect(normalizeBannerContent({ layout: "unknown" }).layout).toBe("small");
  });
});
