/** Cargo companies offered in admin. `code` matches public.shipping_carriers.code. */
export const CARGO_CARRIERS = [
  { code: "yurtici", name: "Yurtiçi Kargo", aliases: [] as string[], track: (no: string) => `https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=${no}` },
  { code: "aras", name: "Aras Kargo", aliases: [] as string[], track: (no: string) => `https://kargotakip.araskargo.com.tr/mainpage.aspx?code=${no}` },
  { code: "mng_dhl", name: "MNG/DHL", aliases: ["MNG Kargo"], track: (no: string) => `https://www.mngkargo.com.tr/gonderi-takip?takipNo=${no}` },
  { code: "surat", name: "Sürat Kargo", aliases: [] as string[], track: (no: string) => `https://www.suratkargo.com.tr/KargoTakip/?kargotakipno=${no}` },
  { code: "ptt", name: "PTT Kargo", aliases: [] as string[], track: (no: string) => `https://gonderitakip.ptt.gov.tr/Track/Verify?q=${no}` },
  { code: "hepsijet", name: "HepsiJET", aliases: [] as string[], track: (no: string) => `https://www.hepsijet.com/gonderi-takibi/${no}` },
] as const;

export type CargoCode = (typeof CARGO_CARRIERS)[number]["code"];

/** Legacy names still stored on old orders (kept selectable so existing data is not lost). */
const LEGACY_NAMES = ["Trendyol Express"] as const;

export const CARGO_COMPANY_NAMES: readonly string[] = [...CARGO_CARRIERS.map((c) => c.name), ...LEGACY_NAMES];

export function findCarrierByName(name: string | null | undefined) {
  const n = (name ?? "").trim().toLocaleLowerCase("tr");
  if (!n) return null;
  return CARGO_CARRIERS.find((c) => c.name.toLocaleLowerCase("tr") === n || c.aliases.some((a) => a.toLocaleLowerCase("tr") === n)) ?? null;
}

/** Public tracking page for a shipment, or null when the company or number is unknown. */
export function trackingUrl(cargoCompany: string | null | undefined, trackingNumber: string | null | undefined): string | null {
  const carrier = findCarrierByName(cargoCompany);
  const no = (trackingNumber ?? "").trim();
  if (!carrier || !no) return null;
  return carrier.track(encodeURIComponent(no));
}
