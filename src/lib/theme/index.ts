/**
 * Theme engine. A store theme is plain JSON (store_settings.theme_config) that is turned into
 * CSS variables. Storefront components read only these variables and the layout options.
 */
export const FONT_OPTIONS = ["Jost", "Plus Jakarta Sans", "Inter", "Playfair Display", "Montserrat", "DM Sans", "Cormorant Garamond"] as const;
export type FontName = (typeof FONT_OPTIONS)[number];
export const RADIUS_OPTIONS = ["0px", "8px", "16px"] as const;
export const ASPECT_OPTIONS = ["3/4", "1/1", "4/3"] as const;
export const HEADER_OPTIONS = ["centered-logo", "left-logo-search"] as const;
export const CARD_SHADOWS = ["none", "sm", "md"] as const;
export const CARD_HOVERS = ["zoom", "second-image", "none"] as const;
export const ADD_TO_CART_STYLES = ["bottom", "overlay"] as const;
export const FONT_SCALES = ["95", "100", "105"] as const;

export type ThemeConfig = {
  preset_name: string;
  colors: {
    primary: string; accent: string; sale: string; background: string; surface: string; text: string;
    headerBg: string; headerText: string; footerBg: string; footerText: string;
    announcementBg: string; announcementText: string;
  };
  typography: { headingFont: FontName; bodyFont: FontName };
  layout: {
    borderRadius: (typeof RADIUS_OPTIONS)[number];
    productAspectRatio: (typeof ASPECT_OPTIONS)[number];
    gridColumns: 4 | 5;
    headerStyle: (typeof HEADER_OPTIONS)[number];
    heroHeight: "full" | "compact";
    stickyHeader: boolean;
    cardBorder: boolean;
    cardShadow: (typeof CARD_SHADOWS)[number];
    cardHover: (typeof CARD_HOVERS)[number];
    addToCartStyle: (typeof ADD_TO_CART_STYLES)[number];
    headingUppercase: boolean;
    fontScale: (typeof FONT_SCALES)[number];
  };
  sections_visibility: {
    showAnnouncement: boolean;
    showTrustBadges: boolean;
    showCategories: boolean;
    showEditorialBanner: boolean;
    showBrands: boolean;
    showDealOfTheDay: boolean;
    showBlog: boolean;
    showNewsletter: boolean;
    showInstagram: boolean;
  };
};

const ALL_ON = {
  showAnnouncement: true, showTrustBadges: true, showCategories: true, showEditorialBanner: true,
  showBrands: true, showDealOfTheDay: true, showBlog: true, showNewsletter: true, showInstagram: true,
};

export const PRESETS: Record<string, { label: string; description: string; theme: ThemeConfig }> = {
  "hongo-minimal": {
    label: "Hongo Fashion", description: "Referans moda teması",
    theme: {
      preset_name: "hongo-minimal",
      colors: {
        primary: "#262626", accent: "#E7C300", sale: "#00B67A", background: "#FFFFFF", surface: "#F7F7F7", text: "#262626",
        headerBg: "#FFFFFF", headerText: "#262626", footerBg: "#F7F7F7", footerText: "#262626",
        announcementBg: "#262626", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "Jost", bodyFont: "Jost" },
      layout: {
        borderRadius: "0px", productAspectRatio: "3/4", gridColumns: 5, headerStyle: "centered-logo", heroHeight: "full",
        stickyHeader: true, cardBorder: false, cardShadow: "none", cardHover: "second-image", addToCartStyle: "overlay",
        headingUppercase: false, fontScale: "100",
      },
      sections_visibility: { ...ALL_ON, showAnnouncement: false },
    },
  },
  "hongo-jewellery": {
    label: "Hongo Jewellery", description: "Zarif serif başlıklar, sıcak krem tonlar",
    theme: {
      preset_name: "hongo-jewellery",
      colors: {
        primary: "#232323", accent: "#B88A4A", sale: "#D9363E", background: "#FFFFFF", surface: "#F6F2EE", text: "#232323",
        headerBg: "#FFFFFF", headerText: "#232323", footerBg: "#F6F2EE", footerText: "#232323",
        announcementBg: "#232323", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "Cormorant Garamond", bodyFont: "DM Sans" },
      layout: {
        borderRadius: "0px", productAspectRatio: "1/1", gridColumns: 4, headerStyle: "centered-logo", heroHeight: "full",
        stickyHeader: true, cardBorder: true, cardShadow: "sm", cardHover: "zoom", addToCartStyle: "bottom",
        headingUppercase: false, fontScale: "100",
      },
      sections_visibility: ALL_ON,
    },
  },
  "luxe-gold": {
    label: "Luxe & Saat / Mücevher", description: "Koyu zemin, altın vurgu",
    theme: {
      preset_name: "luxe-gold",
      colors: {
        primary: "#C5A059", accent: "#C5A059", sale: "#C5A059", background: "#0F1115", surface: "#1A1D23", text: "#F3EFE6",
        headerBg: "#0F1115", headerText: "#F3EFE6", footerBg: "#1A1D23", footerText: "#F3EFE6",
        announcementBg: "#C5A059", announcementText: "#111111",
      },
      typography: { headingFont: "Playfair Display", bodyFont: "Inter" },
      layout: {
        borderRadius: "0px", productAspectRatio: "1/1", gridColumns: 4, headerStyle: "centered-logo", heroHeight: "full",
        stickyHeader: true, cardBorder: true, cardShadow: "none", cardHover: "zoom", addToCartStyle: "overlay",
        headingUppercase: true, fontScale: "100",
      },
      sections_visibility: ALL_ON,
    },
  },
  "modern-tech": {
    label: "Modern Tech & Elektronik", description: "Kobalt mavi, arama odaklı",
    theme: {
      preset_name: "modern-tech",
      colors: {
        primary: "#0F172A", accent: "#2563EB", sale: "#16A34A", background: "#FFFFFF", surface: "#F1F5F9", text: "#0F172A",
        headerBg: "#FFFFFF", headerText: "#0F172A", footerBg: "#F1F5F9", footerText: "#0F172A",
        announcementBg: "#0F172A", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "DM Sans", bodyFont: "Inter" },
      layout: {
        borderRadius: "8px", productAspectRatio: "1/1", gridColumns: 4, headerStyle: "left-logo-search", heroHeight: "compact",
        stickyHeader: true, cardBorder: true, cardShadow: "sm", cardHover: "second-image", addToCartStyle: "bottom",
        headingUppercase: false, fontScale: "100",
      },
      sections_visibility: { ...ALL_ON, showEditorialBanner: false },
    },
  },
  "botanic-cosmetics": {
    label: "Botanik & Kozmetik", description: "Krem zemin, adaçayı yeşili",
    theme: {
      preset_name: "botanic-cosmetics",
      colors: {
        primary: "#3A5A40", accent: "#3A5A40", sale: "#3A5A40", background: "#FAF8F5", surface: "#EFEBE3", text: "#2B2B26",
        headerBg: "#FAF8F5", headerText: "#2B2B26", footerBg: "#EFEBE3", footerText: "#2B2B26",
        announcementBg: "#3A5A40", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "Montserrat", bodyFont: "DM Sans" },
      layout: {
        borderRadius: "16px", productAspectRatio: "3/4", gridColumns: 4, headerStyle: "centered-logo", heroHeight: "compact",
        stickyHeader: true, cardBorder: false, cardShadow: "none", cardHover: "zoom", addToCartStyle: "overlay",
        headingUppercase: false, fontScale: "100",
      },
      sections_visibility: ALL_ON,
    },
  },
  "corporate-b2b": {
    label: "Kurumsal B2B & Toptan", description: "Koyu lacivert header/footer, profesyonel B2B görünüm",
    theme: {
      preset_name: "corporate-b2b",
      colors: {
        primary: "#0B132B", accent: "#3A86EF", sale: "#E63946", background: "#FFFFFF", surface: "#F8F9FA", text: "#0B132B",
        headerBg: "#0B132B", headerText: "#FFFFFF", footerBg: "#0B132B", footerText: "#FFFFFF",
        announcementBg: "#1C2541", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "Plus Jakarta Sans", bodyFont: "Inter" },
      layout: {
        borderRadius: "8px", productAspectRatio: "1/1", gridColumns: 4, headerStyle: "left-logo-search", heroHeight: "compact",
        stickyHeader: true, cardBorder: true, cardShadow: "sm", cardHover: "zoom", addToCartStyle: "bottom",
        headingUppercase: false, fontScale: "100",
      },
      sections_visibility: ALL_ON,
    },
  },
  "industrial-equipment": {
    label: "Endüstriyel Ekipman", description: "Antrasit header/footer + turuncu duyuru bandı",
    theme: {
      preset_name: "industrial-equipment",
      colors: {
        primary: "#1E293B", accent: "#EA580C", sale: "#DC2626", background: "#FFFFFF", surface: "#F1F5F9", text: "#0F172A",
        headerBg: "#1E293B", headerText: "#F8FAFC", footerBg: "#1E293B", footerText: "#F8FAFC",
        announcementBg: "#EA580C", announcementText: "#FFFFFF",
      },
      typography: { headingFont: "DM Sans", bodyFont: "Inter" },
      layout: {
        borderRadius: "0px", productAspectRatio: "1/1", gridColumns: 4, headerStyle: "left-logo-search", heroHeight: "compact",
        stickyHeader: true, cardBorder: true, cardShadow: "sm", cardHover: "none", addToCartStyle: "bottom",
        headingUppercase: true, fontScale: "100",
      },
      sections_visibility: ALL_ON,
    },
  },
};

export const DEFAULT_THEME: ThemeConfig = PRESETS["hongo-minimal"]!.theme;

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Turns any stored JSON into a complete, valid theme; unknown or broken values fall back to the default. */
export function normalizeTheme(raw: unknown): ThemeConfig {
  const r = obj(raw), c = obj(r["colors"]), t = obj(r["typography"]), l = obj(r["layout"]), s = obj(r["sections_visibility"]);
  const presetName = typeof r["preset_name"] === "string" ? (r["preset_name"] as string) : "custom";
  const matchedPreset = PRESETS[presetName]?.theme;
  const d = matchedPreset ?? DEFAULT_THEME;
  const color = (k: keyof ThemeConfig["colors"], fallback: string = d.colors[k]) =>
    typeof c[k] === "string" && HEX.test(c[k] as string) ? (c[k] as string) : fallback;
  const flag = (k: keyof ThemeConfig["sections_visibility"]) =>
    typeof s[k] === "boolean" ? (s[k] as boolean) : d.sections_visibility[k];
  const primary = color("primary");
  const accent = color("accent");
  const sale = color("sale");
  const background = color("background");
  const surface = color("surface");
  const text = color("text");
  const rawFontScale = typeof l["fontScale"] === "number" ? String(l["fontScale"]) : l["fontScale"];
  return {
    preset_name: presetName,
    colors: {
      primary, accent, sale, background, surface, text,
      headerBg: color("headerBg", matchedPreset ? d.colors.headerBg : background),
      headerText: color("headerText", matchedPreset ? d.colors.headerText : text),
      footerBg: color("footerBg", matchedPreset ? d.colors.footerBg : surface),
      footerText: color("footerText", matchedPreset ? d.colors.footerText : text),
      announcementBg: color("announcementBg", matchedPreset ? d.colors.announcementBg : primary),
      announcementText: color("announcementText", matchedPreset ? d.colors.announcementText : contrastText(primary)),
    },
    typography: { headingFont: pick(t["headingFont"], FONT_OPTIONS, d.typography.headingFont), bodyFont: pick(t["bodyFont"], FONT_OPTIONS, d.typography.bodyFont) },
    layout: {
      borderRadius: pick(l["borderRadius"], RADIUS_OPTIONS, d.layout.borderRadius),
      productAspectRatio: pick(l["productAspectRatio"], ASPECT_OPTIONS, d.layout.productAspectRatio),
      gridColumns: pick(l["gridColumns"], [4, 5] as const, d.layout.gridColumns),
      headerStyle: pick(l["headerStyle"], HEADER_OPTIONS, d.layout.headerStyle),
      heroHeight: pick(l["heroHeight"], ["full", "compact"] as const, d.layout.heroHeight),
      stickyHeader: typeof l["stickyHeader"] === "boolean" ? l["stickyHeader"] : d.layout.stickyHeader,
      cardBorder: typeof l["cardBorder"] === "boolean" ? l["cardBorder"] : d.layout.cardBorder,
      cardShadow: pick(l["cardShadow"], CARD_SHADOWS, d.layout.cardShadow),
      cardHover: pick(l["cardHover"], CARD_HOVERS, d.layout.cardHover),
      addToCartStyle: pick(l["addToCartStyle"], ADD_TO_CART_STYLES, d.layout.addToCartStyle),
      headingUppercase: typeof l["headingUppercase"] === "boolean" ? l["headingUppercase"] : d.layout.headingUppercase,
      fontScale: pick(rawFontScale, FONT_SCALES, d.layout.fontScale),
    },
    sections_visibility: {
      showAnnouncement: flag("showAnnouncement"), showTrustBadges: flag("showTrustBadges"),
      showCategories: flag("showCategories"), showEditorialBanner: flag("showEditorialBanner"),
      showBrands: flag("showBrands"), showDealOfTheDay: flag("showDealOfTheDay"), showBlog: flag("showBlog"),
      showNewsletter: flag("showNewsletter"), showInstagram: flag("showInstagram"),
    },
  };
}

/** Readable text colour (near-black or white) on top of a background hex. */
export function contrastText(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  return lum > 0.179 ? "#111111" : "#FFFFFF";
}

const fontStack = (f: string) => `"${f}", ui-sans-serif, system-ui, sans-serif`;

/** CSS variables for a theme: the --theme-* contract plus the base design tokens the UI kit uses. */
export function themeVars(t: ThemeConfig): Record<string, string> {
  const {
    primary, accent, sale, background, surface, text,
    headerBg, headerText, footerBg, footerText, announcementBg, announcementText,
  } = t.colors;
  return {
    "--theme-primary": primary, "--theme-accent": accent, "--theme-bg": background, "--theme-surface": surface, "--theme-text": text,
    "--theme-header-bg": headerBg, "--theme-header-text": headerText,
    "--theme-footer-bg": footerBg, "--theme-footer-text": footerText,
    "--theme-announcement-bg": announcementBg, "--theme-announcement-text": announcementText,
    "--theme-radius": t.layout.borderRadius,
    "--theme-font-heading": fontStack(t.typography.headingFont), "--theme-font-body": fontStack(t.typography.bodyFont),
    "--theme-aspect": t.layout.productAspectRatio,
    "--theme-heading-transform": t.layout.headingUppercase ? "uppercase" : "none",
    "--theme-font-scale": `${t.layout.fontScale}%`,
    "--background": background, "--foreground": text, "--card": background, "--card-foreground": text,
    "--popover": background, "--popover-foreground": text,
    "--primary": primary, "--primary-foreground": contrastText(primary),
    "--secondary": surface, "--secondary-foreground": text, "--muted": surface, "--accent": surface, "--accent-foreground": text,
    "--muted-foreground": `color-mix(in oklab, ${text} 50%, ${background})`,
    "--border": `color-mix(in oklab, ${text} 13%, ${background})`, "--input": `color-mix(in oklab, ${text} 18%, ${background})`,
    "--ring": accent, "--sale": sale, "--sale-foreground": contrastText(sale), "--stone": surface,
  };
}

/** Minimal CSS value escape: strips control chars and backslashes that could break out of a value. */
export function escapeCssValue(value: string): string {
  return value
    .replace(/[\x00-\x1F\x7F]/g, "")
    .replace(/\\/g, "")
    .replace(/<\/?[a-z][^>]*>/gi, "");
}

export const varsToCss = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}:${escapeCssValue(v)};`)
    .join("");
export const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500;600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&family=Inter:wght@300;400;500;600;700&family=Playfair+Display:wght@400;500;600;700&family=Montserrat:wght@300;400;500;600;700&family=DM+Sans:wght@300;400;500;600;700&family=Cormorant+Garamond:wght@400;500;600;700&display=swap";
