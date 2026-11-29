import { describe, expect, it } from "vitest";
import { contrastText, DEFAULT_THEME, normalizeTheme, PRESETS, themeVars } from "./index";

describe("theme engine", () => {
  it("default theme is Hongo Minimal with sharp corners and 3:4 cards", () => {
    expect(DEFAULT_THEME.preset_name).toBe("hongo-minimal");
    expect(DEFAULT_THEME.layout.borderRadius).toBe("0px");
    expect(DEFAULT_THEME.layout.productAspectRatio).toBe("3/4");
    expect(DEFAULT_THEME.colors.accent).toBe("#E7C300");
    expect(DEFAULT_THEME.colors.sale).toBe("#00B67A");
    expect(DEFAULT_THEME.typography.bodyFont).toBe("Jost");
  });
  it("luxe preset uses anthracite background, gold accent, Playfair and square cards", () => {
    const t = PRESETS["luxe-gold"]!.theme;
    expect([t.colors.background, t.colors.accent, t.typography.headingFont, t.layout.productAspectRatio]).toEqual(["#0F1115", "#C5A059", "Playfair Display", "1/1"]);
  });
  it("tech preset: cobalt accent, 8px corners, left-logo search header, 4 columns", () => {
    const t = PRESETS["modern-tech"]!.theme;
    expect([t.colors.accent, t.colors.surface, t.layout.borderRadius, t.layout.headerStyle, t.layout.gridColumns]).toEqual(["#2563EB", "#F1F5F9", "8px", "left-logo-search", 4]);
  });
  it("botanic preset: cream background, sage accent, 16px corners", () => {
    const t = PRESETS["botanic-cosmetics"]!.theme;
    expect([t.colors.background, t.colors.accent, t.layout.borderRadius]).toEqual(["#FAF8F5", "#3A5A40", "16px"]);
  });
  it("broken stored values fall back to defaults instead of breaking the store", () => {
    const t = normalizeTheme({ colors: { primary: "red", accent: "#2563EB" }, layout: { gridColumns: 9, borderRadius: "99px" }, sections_visibility: { showBlog: false } });
    expect(t.colors.primary).toBe(DEFAULT_THEME.colors.primary);
    expect(t.colors.accent).toBe("#2563EB");
    expect(t.layout.gridColumns).toBe(5);
    expect(t.layout.borderRadius).toBe("0px");
    expect(t.sections_visibility.showBlog).toBe(false);
    expect(t.sections_visibility.showCategories).toBe(true);
  });
  it("button text is light on dark colours and dark on light colours", () => {
    expect(contrastText("#0F1115")).toBe("#FFFFFF");
    expect(contrastText("#C5A059")).toBe("#111111");
  });
  it("maps theme colours onto the store's design tokens", () => {
    const v = themeVars(PRESETS["luxe-gold"]!.theme);
    expect(v["--background"]).toBe("#0F1115");
    expect(v["--sale"]).toBe("#C5A059");
    expect(v["--theme-radius"]).toBe("0px");
  });
});
