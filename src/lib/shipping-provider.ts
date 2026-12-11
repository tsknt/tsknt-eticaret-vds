/**
 * White-label canlı kargo sağlayıcı sözleşmesi.
 *
 * Bu dosya yalnızca tipler ve saf normalizasyon yardımcıları içerir; sunucu
 * sırları veya ağ çağrıları burada yer almaz. Böylece aynı sözleşme hem
 * istemci hem de sunucu tarafında güvenle kullanılabilir.
 */

export type LiveShippingProviderId =
  | "geliver"
  | "kargonomi"
  | "custom_webhook"
  | "manual_table";

export const LIVE_SHIPPING_PROVIDERS: ReadonlyArray<{
  value: Exclude<LiveShippingProviderId, "manual_table">;
  label: string;
}> = [
  { value: "geliver", label: "Geliver" },
  { value: "kargonomi", label: "Kargonomi" },
  { value: "custom_webhook", label: "Özel REST Webhook" },
];

/** Canlı API isteği için makul bir sessiz fallback süresi. */
export const SHIPPING_API_TIMEOUT_MS = 3000;

export type SenderWarehouse = {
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
  /** Sağlayıcıdan gelen, güvenlik marjı eklenmemiş fiyat. */
  base_price: number;
  /** Güvenlik marjı eklenmiş nihai fiyat. */
  price: number;
  currency: string;
  estimated_delivery: string | null;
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

export function normalizeSenderWarehouse(raw: unknown): SenderWarehouse {
  const value = record(raw);
  return {
    name: text(value["name"]) || text(value["sender_name"]),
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
