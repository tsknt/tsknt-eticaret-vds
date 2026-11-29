import { useStoreSettings } from "@/lib/store-data";
import { normalizeTheme, type ThemeConfig } from "./index";

/** The published store theme (falls back to the default while settings load). */
export function useStoreTheme(): ThemeConfig {
  const { data } = useStoreSettings();
  return normalizeTheme(data?.theme_config);
}

/** Literal class names so Tailwind keeps them. */
export const gridColsClass = (n: 4 | 5) => (n === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4");
