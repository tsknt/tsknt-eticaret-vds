/**
 * White-label canlı kargo sağlayıcı sözleşmesi.
 *
 * Bu dosya yalnızca tipler ve saf normalizasyon yardımcıları içerir; sunucu
 * sırları veya ağ çağrıları burada yer almaz. Böylece aynı sözleşme hem
 * istemci hem de sunucu tarafında güvenle kullanılabilir.
 */

export type LiveShippingProviderId =
  | "geliver"
  | "custom_webhook"
  | "kargonomi"
  | "manual_table";

/** Tercih edilen taşıyıcı filtresi. `auto_cheapest` en ucuz teklifi seçer. */
export type PreferredCarrier =
  | "auto_cheapest"
  | "yurtici"
  | "aras"
  | "dhl_ecommerce"
  | "hepsijet"
  | "kolaygelsin";

/**
 * Admin panelinde ve sipariş detayında kullanılan taşıyıcı tercihleri.
 * `geliverCode`, Geliver'in `providerCode` filtresiyle eşleşen mağaza kodudur.
 */
export const PREFERRED_CARRIERS: ReadonlyArray<{
  value: PreferredCarrier;
  label: string;
  geliverCode: string | null;
}> = [
  { value: "auto_cheapest", label: "Otomatik En Uygun Fiyat", geliverCode: null },
  { value: "yurtici", label: "Yurtiçi Kargo", geliverCode: "yurtici" },
  { value: "aras", label: "Aras Kargo", geliverCode: "aras" },
  { value: "dhl_ecommerce", label: "DHL eCommerce (MNG)", geliverCode: "mng_dhl" },
  { value: "hepsijet", label: "HepsiJET", geliverCode: "hepsijet" },
  { value: "kolaygelsin", label: "Kolay Gelsin", geliverCode: "kolaygelsin" },
];

export const LIVE_SHIPPING_PROVIDERS: ReadonlyArray<{
  value: Exclude<LiveShippingProviderId, "manual_table" | "kargonomi">;
  label: string;
}> = [
  {
    value: "geliver",
    label: "Geliver — Yurtiçi, Aras, DHL eCommerce, HepsiJET, Kolay Gelsin",
  },
  { value: "custom_webhook", label: "Özel REST Webhook" },
];

/** Canlı API isteği için makul bir sessiz fallback süresi. */
export const SHIPPING_API_TIMEOUT_MS = 3000;

/** Geliver'in varsayılan REST tabanı (SHIPPING_API_BASE_URL tanımlı değilse). */
export const DEFAULT_GELIVER_BASE_URL = "https://api.geliver.io/api/v1";

export type SenderWarehouse = {
  /** Gönderici adı / ünvanı. */
  name: string;
  phone: string;
  city: string;
  district: string;
  address: string;
  /** Geliver gibi adres ID'si isteyen sağlayıcılar için opsiyonel alan. */
  geliver_address_id: string;
};

export type LiveShippingRateItem = {
  title: string;
  sku: string;
  quantity: number;
  desi: number;
  weight_kg: number;
};

export type FetchLiveShippingRatesInput = {
  items: LiveShippingRateItem[];
  city: string;
  district: string;
  totalDesi: number;
  totalWeight: number;
};

export type LiveShippingRate = {
  provider: Exclude<LiveShippingProviderId, "manual_table">;
  carrier_name: string;
  carrier_code: string;
  /** Sağlayıcıdan gelen, güvenlik marjı eklenmemiş fiyat. */
  base_price: number;
  /** Güvenlik marjı eklenmiş nihai fiyat. */
  price: number;
  currency: string;
  estimated_delivery: string | null;
};

export type CreateShipmentLabelInput = {
  orderId: string;
  preferredCarrier?: PreferredCarrier | undefined;
};

export type CreateShipmentLabelResult =
  | {
      ok: true;
      tracking_number: string;
      cargo_company: string;
      barcode_url: string;
      tracking_url: string | null;
      provider: Exclude<LiveShippingProviderId, "manual_table">;
    }
  | { ok: false; error: string };

export type ShippingProviderStatus = {
  provider: LiveShippingProviderId;
  pricing_mode: string;
  preferred_carrier: PreferredCarrier;
  configured: boolean;
  has_api_key: boolean;
  has_base_url: boolean;
  sender_warehouse_ready: boolean;
};

export type TestShippingProviderResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * Yalnızca canlı API sözleşmesini destekleyen sağlayıcıları tanır.
 * Eski `manual`, `navlungo`, `shipentegra` gibi değerler `null` döner; böylece
 * bilinmeyen sağlayıcı adına istek atılmaz ve desi tablosu fallback'i korunur.
 */
export function normalizeLiveShippingProvider(value: unknown): LiveShippingProviderId | null {
  const v = text(value).toLocaleLowerCase("tr");
  if (v === "manual" || v === "manual_table" || v === "manual_desi" || v === "table") {
    return "manual_table";
  }
  if (v === "geliver") return "geliver";
  if (v === "kargonomi") return "kargonomi";
  if (v === "custom_webhook" || v === "webhook" || v === "custom") return "custom_webhook";
  return null;
}

export function normalizePreferredCarrier(value: unknown): PreferredCarrier {
  const v = text(value).toLocaleLowerCase("tr");
  const match = PREFERRED_CARRIERS.find((carrier) => carrier.value === v);
  return match?.value ?? "auto_cheapest";
}

export function preferredCarrierLabel(value: PreferredCarrier): string {
  return PREFERRED_CARRIERS.find((carrier) => carrier.value === value)?.label ?? "Otomatik En Uygun Fiyat";
}

export function geliverCarrierCode(value: PreferredCarrier): string | null {
  return PREFERRED_CARRIERS.find((carrier) => carrier.value === value)?.geliverCode ?? null;
}

export function normalizeSenderWarehouse(raw: unknown): SenderWarehouse {
  const value = record(raw);
  return {
    name: text(value["name"]) || text(value["sender_name"]) || text(value["company_name"]),
    phone: text(value["phone"]) || text(value["sender_phone"]),
    city: text(value["city"]) || text(value["sender_city"]),
    district: text(value["district"]) || text(value["sender_district"]),
    address: text(value["address"]) || text(value["sender_address"]),
    geliver_address_id:
      text(value["geliver_address_id"]) || text(value["sender_address_id"]),
  };
}

export function isSenderWarehouseReady(warehouse: SenderWarehouse): boolean {
  return Boolean(
    warehouse.name && warehouse.phone && warehouse.city && warehouse.address,
  );
}

export function roundShipmentMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}
