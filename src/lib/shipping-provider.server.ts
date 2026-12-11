import type { Tables } from "@/integrations/supabase/types";
import {
  DEFAULT_GELIVER_BASE_URL,
  geliverCarrierCode,
  isSenderWarehouseReady,
  normalizeLiveShippingProvider,
  normalizePreferredCarrier,
  normalizeSenderWarehouse,
  preferredCarrierLabel,
  roundShipmentMoney,
  SHIPPING_API_TIMEOUT_MS,
  type CreateShipmentLabelResult,
  type FetchLiveShippingRatesInput,
  type LiveShippingProviderId,
  type LiveShippingRate,
  type PreferredCarrier,
  type SenderWarehouse,
  type ShippingProviderStatus,
  type TestShippingProviderResult,
} from "@/lib/shipping-provider";

const PROVIDER_LABELS: Record<Exclude<LiveShippingProviderId, "manual_table">, string> = {
  geliver: "Geliver",
  kargonomi: "Kargonomi",
  custom_webhook: "Kargo Webhook",
};

type RuntimeShippingConfig = {
  provider: LiveShippingProviderId;
  pricing_mode: string;
  security_margin_percent: number;
  preferred_carrier: PreferredCarrier;
  sender_warehouse: SenderWarehouse;
  contact_email: string;
  store_name: string;
  geliver_sender_address_id: string;
  geliver_strategy: string;
  geliver_specific_carrier: string;
  api_key: string;
  base_url: string;
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const numberOr = (value: unknown, fallback: number): number => {
  const parsed = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Eski kayıtlarla uyumlu ücretlendirme modu normalizasyonu. */
function normalizePricingMode(value: unknown): "fixed" | "manual_desi" | "live_api" {
  const v = text(value).toLocaleLowerCase("tr");
  if (v === "live_api" || v === "api" || v === "live") return "live_api";
  if (v === "manual_desi" || v === "manual_table" || v === "table") return "manual_desi";
  return "fixed";
}

function shippingEnv(): { apiKey: string; baseUrl: string } {
  const apiKey = text(process.env["SHIPPING_API_KEY"]);
  const baseUrl = text(process.env["SHIPPING_API_BASE_URL"]).replace(/\/+$/, "");
  return { apiKey, baseUrl };
}

/**
 * Sunucu tarafında mağaza kargo ayarlarını okur. Kimlik bilgileri asla
 * `theme_config` içinden okunmaz; yalnızca süreç ortam değişkenlerinden gelir.
 */
async function readRuntimeShippingConfig(): Promise<RuntimeShippingConfig | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("store_settings")
    .select(
      "theme_config, store_name, contact_email, contact_phone, sender_address, geliver_sender_address_id, geliver_strategy, geliver_specific_carrier",
    )
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const theme = record(data.theme_config);
  const shipping = record(theme["shipping_config"]);
  const warehouse = normalizeSenderWarehouse({
    ...shipping,
    ...record(shipping["sender_warehouse"]),
  });
  const storeName = text(data.store_name);
  const contactPhone = text(data.contact_phone);
  const contactEmail = text(data.contact_email);
  const legacyAddress = text(data.sender_address);

  const provider =
    normalizeLiveShippingProvider(shipping["provider"]) ?? "manual_table";
  const env = shippingEnv();
  const baseUrl =
    env.baseUrl || (provider === "geliver" ? DEFAULT_GELIVER_BASE_URL : "");

  return {
    provider,
    pricing_mode: normalizePricingMode(shipping["pricing_mode"]),
    security_margin_percent: clamp(
      numberOr(shipping["security_margin_percent"], 10),
      0,
      100,
    ),
    preferred_carrier: normalizePreferredCarrier(
      shipping["preferred_carrier"] ?? shipping["preferredCarrier"],
    ),
    sender_warehouse: {
      ...warehouse,
      name: warehouse.name || storeName,
      phone: warehouse.phone || contactPhone,
      address: warehouse.address || legacyAddress,
    },
    contact_email: contactEmail,
    store_name: storeName,
    geliver_sender_address_id: text(data.geliver_sender_address_id),
    geliver_strategy: text(data.geliver_strategy) || "cheapest",
    geliver_specific_carrier: text(data.geliver_specific_carrier),
    api_key: env.apiKey,
    base_url: baseUrl,
  };
}

function rateEndpoint(config: RuntimeShippingConfig): string {
  return config.provider === "custom_webhook"
    ? config.base_url
    : `${config.base_url}/rates`;
}

function shipmentEndpoint(config: RuntimeShippingConfig): string {
  return config.provider === "custom_webhook"
    ? config.base_url
    : `${config.base_url}/shipments`;
}

async function postJson(
  url: string,
  body: unknown,
  apiKey: string,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${apiKey}`,
        "x-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: unknown = null;
    if (raw.trim()) {
      try {
        payload = JSON.parse(raw) as unknown;
      } catch {
        payload = null;
      }
    }
    if (!response.ok) {
      const detail = raw.trim().slice(0, 180);
      throw new Error(
        `Kargo sağlayıcısı HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
      );
    }
    if (payload === null) throw new Error("Kargo sağlayıcısı geçersiz yanıt döndü");
    return payload;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function pickNumber(value: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const raw = value[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const parsed = typeof raw === "string" ? Number(raw.replace(",", ".")) : Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function pickText(value: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const raw = value[key];
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return "";
}

function offerArrays(payload: unknown): Record<string, unknown>[] {
  const root = record(payload);
  const results: Record<string, unknown>[] = [];
  const sources = [
    root["offers"],
    root["rates"],
    root["quotes"],
    root["shipping_rates"],
    root["data"],
  ];
  for (const source of sources) {
    if (Array.isArray(source)) {
      results.push(...source.map(record));
      continue;
    }
    const nested = record(source);
    for (const key of ["offers", "rates", "quotes", "shipping_rates", "data"]) {
      const value = nested[key];
      if (Array.isArray(value)) results.push(...value.map(record));
    }
  }
  return results;
}

type ExtractedRate = {
  price: number;
  carrier: string;
  carrierCode: string;
  currency: string;
  estimatedDelivery: string | null;
};

function extractBestRate(payload: unknown): ExtractedRate | null {
  const offers = offerArrays(payload);
  const root = record(payload);
  const flatCandidates = [root, record(root["data"])];

  let best: ExtractedRate | null = null;

  for (const offer of offers) {
    const price = pickNumber(offer, [
      "total",
      "total_amount",
      "totalAmount",
      "price",
      "amount",
      "shipping_cost",
      "shippingCost",
      "cost",
    ]);
    if (price === null || price <= 0) continue;
    const carrier =
      pickText(offer, [
        "carrier_name",
        "carrierName",
        "carrier",
        "provider_name",
        "providerName",
        "provider_code",
        "providerCode",
        "company",
        "name",
      ]) || "Kargo";
    const carrierCode = pickText(offer, [
      "provider_code",
      "providerCode",
      "carrier_code",
      "carrierCode",
      "code",
    ]);
    const currency = pickText(offer, ["currency", "currency_code", "currencyCode"]) || "TRY";
    const estimatedDelivery =
      pickText(offer, [
        "estimated_delivery",
        "estimatedDelivery",
        "eta",
        "delivery_time",
        "deliveryTime",
        "averageEstimatedTimeHumanReadible",
      ]) || null;
    if (!best || price < best.price) {
      best = { price, carrier, carrierCode, currency, estimatedDelivery };
    }
  }

  if (best) return best;

  for (const candidate of flatCandidates) {
    const price = pickNumber(candidate, [
      "price",
      "amount",
      "shipping_cost",
      "shippingCost",
      "total",
      "totalAmount",
      "total_amount",
    ]);
    if (price === null || price <= 0) continue;
    return {
      price,
      carrier:
        pickText(candidate, ["carrier_name", "carrierName", "carrier", "provider_name"]) ||
        "Kargo",
      carrierCode: pickText(candidate, [
        "provider_code",
        "providerCode",
        "carrier_code",
        "carrierCode",
      ]),
      currency: pickText(candidate, ["currency", "currency_code"]) || "TRY",
      estimatedDelivery:
        pickText(candidate, [
          "estimated_delivery",
          "estimatedDelivery",
          "eta",
          "delivery_time",
        ]) || null,
    };
  }

  return null;
}

async function requestRates(
  config: RuntimeShippingConfig,
  input: FetchLiveShippingRatesInput,
): Promise<ExtractedRate> {
  const payload = await postJson(
    rateEndpoint(config),
    {
      type: "rate",
      provider: config.provider,
      store_name: config.store_name,
      preferred_carrier: config.preferred_carrier,
      sender: config.sender_warehouse,
      items: input.items,
      city: input.city,
      district: input.district,
      total_desi: input.totalDesi,
      total_weight: input.totalWeight,
      currency: "TRY",
    },
    config.api_key,
    SHIPPING_API_TIMEOUT_MS,
  );
  const best = extractBestRate(payload);
  if (!best) throw new Error("Sağlayıcı geçerli bir kargo fiyatı döndürmedi");
  return best;
}

/**
 * Canlı API teklifini döndürür. Anahtar tanımlı değilse, sağlayıcı canlı modda
 * değilse veya istek 3 saniyede yanıt vermezse `null` döner; çağıran taraf
 * mevcut desi kademe tablosuna düşer.
 */
export async function fetchBestLiveShippingRate(
  input: FetchLiveShippingRatesInput,
): Promise<LiveShippingRate | null> {
  let config: RuntimeShippingConfig | null = null;
  try {
    config = await readRuntimeShippingConfig();
  } catch (error) {
    console.error(
      "[shipping-provider] kargo ayarları okunamadı:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
  if (!config) return null;
  if (config.pricing_mode !== "live_api") return null;
  if (config.provider === "manual_table") return null;
  if (!config.api_key || !config.base_url) return null;
  const provider = config.provider;

  try {
    const best = await requestRates(config, input);
    return {
      provider,
      carrier_name: best.carrier,
      carrier_code: best.carrierCode,
      base_price: roundShipmentMoney(best.price),
      price: roundShipmentMoney(
        best.price * (1 + config.security_margin_percent / 100),
      ),
      currency: best.currency,
      estimated_delivery: best.estimatedDelivery,
    };
  } catch (error) {
    console.error(
      "[shipping-provider] canlı kargo teklifi alınamadı:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

export async function getShippingProviderStatusServer(): Promise<ShippingProviderStatus> {
  const config = await readRuntimeShippingConfig();
  const env = shippingEnv();
  return {
    provider: config?.provider ?? "manual_table",
    pricing_mode: config?.pricing_mode ?? "fixed",
    preferred_carrier: config?.preferred_carrier ?? "auto_cheapest",
    configured: Boolean(env.apiKey),
    has_api_key: Boolean(env.apiKey),
    has_base_url: Boolean(env.baseUrl),
    sender_warehouse_ready: config
      ? isSenderWarehouseReady(config.sender_warehouse)
      : false,
  };
}

/**
 * Geliver'e kimlik doğrulamalı, yan etkisiz bir GET isteği atarak bağlantıyı
 * ve API anahtarını doğrular. 401/403 dışındaki HTTP yanıtları bağlantının
 * kurulduğunu gösterir (404 dahil).
 */
async function probeGeliverConnection(
  config: RuntimeShippingConfig,
): Promise<TestShippingProviderResult> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 5000);
  const url = `${config.base_url}/shipments/00000000-0000-0000-0000-000000000000`;
  try {
    const response = await globalThis.fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${config.api_key}`,
      },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        error: `Geliver kimlik doğrulaması başarısız (HTTP ${response.status})`,
      };
    }
    return {
      ok: true,
      message: `Geliver bağlantısı kuruldu (HTTP ${response.status})`,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Geliver bağlantı hatası: ${error.message}`
          : "Geliver bağlantısı kurulamadı",
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function testShippingConnectionServer(): Promise<TestShippingProviderResult> {
  const config = await readRuntimeShippingConfig();
  if (!config) return { ok: false, error: "Mağaza kargo ayarları okunamadı" };
  if (config.provider === "manual_table") {
    return { ok: false, error: "Canlı API için Geliver veya özel webhook seçin" };
  }
  if (!config.api_key) {
    return { ok: false, error: "SHIPPING_API_KEY ortam değişkeni tanımlı değil" };
  }
  if (!config.base_url) {
    return { ok: false, error: "SHIPPING_API_BASE_URL ortam değişkeni tanımlı değil" };
  }

  if (config.provider === "geliver") {
    return probeGeliverConnection(config);
  }

  try {
    const best = await requestRates(config, {
      items: [{ title: "Bağlantı testi", sku: "TEST-1", quantity: 1, desi: 1, weight_kg: 1 }],
      city: "İstanbul",
      district: "Kadıköy",
      totalDesi: 1,
      totalWeight: 1,
    });
    return {
      ok: true,
      message: `Bağlantı başarılı · ${best.carrier} ${roundShipmentMoney(best.price)} ${best.currency}`,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Kargo sağlayıcısına bağlanılamadı",
    };
  }
}

type ShipmentLabelData = {
  trackingNumber: string;
  cargoCompany: string;
  barcodeUrl: string;
  trackingUrl: string | null;
};

function extractShipmentLabel(
  payload: unknown,
  provider: string,
  fallbackCarrierName: string,
): ShipmentLabelData | null {
  const root = record(payload);
  const data = record(root["data"]);
  const candidates = [
    root,
    data,
    record(root["shipment"]),
    record(data["shipment"]),
    record(root["transaction"]),
    record(data["transaction"]),
  ];

  for (const candidate of candidates) {
    const label = record(candidate["label"]);
    const trackingNumber = pickText(candidate, [
      "tracking_number",
      "trackingNumber",
      "tracking_no",
      "trackingNo",
      "barcode",
    ]);
    if (!trackingNumber) continue;
    const cargoCompany =
      pickText(candidate, [
        "cargo_company",
        "cargoCompany",
        "carrier_name",
        "carrierName",
        "carrier",
        "provider_name",
        "providerName",
      ]) ||
      fallbackCarrierName ||
      PROVIDER_LABELS[provider as Exclude<LiveShippingProviderId, "manual_table">] ||
      "Kargo";
    const barcodeUrl =
      pickText(candidate, [
        "barcode_url",
        "barcodeUrl",
        "label_url",
        "labelUrl",
        "pdf_url",
        "pdfUrl",
        "label_pdf",
      ]) ||
      pickText(label, ["url", "pdf_url", "pdfUrl", "barcode_url", "href"]);
    const trackingUrl =
      pickText(candidate, ["tracking_url", "trackingUrl", "track_url", "trackUrl"]) ||
      null;
    return { trackingNumber, cargoCompany, barcodeUrl, trackingUrl };
  }

  return null;
}

function orderDistrict(order: {
  shipping_address: string | null;
  city: string | null;
}): string {
  const city = text(order.city);
  const cityParts = city
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  if (cityParts.length >= 2) return cityParts[0] ?? "";

  const address = text(order.shipping_address);
  if (!address) return "";
  // Adresin ilk satırı çoğunlukla "İlçe / Mahalle" biçimindedir.
  const firstLine = address.split(/\r?\n/)[0]?.trim() ?? "";
  return firstLine.length <= 80 ? firstLine : "";
}

async function createGeliverLabel(
  config: RuntimeShippingConfig,
  order: {
    id: string;
    order_number: string;
    customer_name: string;
    customer_email: string | null;
    customer_phone: string | null;
    shipping_address: string | null;
    city: string | null;
    total_amount: number;
    invoice_type: string;
    tax_office: string | null;
    tax_number: string | null;
  },
  preferredCarrier: PreferredCarrier,
): Promise<CreateShipmentLabelResult> {
  const {
    dispatchGeliverShipment,
    normalizeGeliverPhone,
    resolveGeliverAddress,
  } = await import("@/lib/geliver.server");

  const resolved = resolveGeliverAddress(order.city, order.shipping_address);
  if (!resolved) {
    return {
      ok: false,
      error: `Siparişin il bilgisi tanınamadı (${order.city ?? "boş"})`,
    };
  }

  if (config.geliver_strategy === "manual") {
    return {
      ok: false,
      error:
        "Geliver manuel strateji seçili. Kargo sekmesinden otomatik strateji seçin veya manuel etiket kullanın.",
    };
  }
  // Sipariş detayındaki taşıyıcı seçimi mağaza stratejisini geçersiz kılar:
  // belirli firma seçilmişse o firma, "otomatik" ise en ucuz teklif kullanılır.
  const preferredCode = geliverCarrierCode(preferredCarrier);
  const specificCarrier = preferredCode ?? undefined;

  const phone = normalizeGeliverPhone(order.customer_phone ?? "");
  if (!phone) return { ok: false, error: "Alıcı telefon numarası gerekli" };
  const email = text(order.customer_email) || config.contact_email;
  if (!email) return { ok: false, error: "Alıcı e-posta adresi gerekli" };

  const senderAddressId =
    config.sender_warehouse.geliver_address_id || config.geliver_sender_address_id;
  if (!senderAddressId) {
    return {
      ok: false,
      error:
        "Geliver gönderici adres ID'si tanımlı değil (Kargo sekmesindeki Geliver alanı veya ortam değişkeni)",
    };
  }

  const result = await dispatchGeliverShipment(
    {
      apiToken: config.api_key,
      baseUrl: config.base_url,
      senderAddressId,
      strategy: specificCarrier ? "specific" : "cheapest",
      specificCarrier: specificCarrier || undefined,
      contactEmail: config.contact_email || undefined,
    },
    {
      orderReference: order.order_number,
      recipient: {
        name: order.customer_name,
        phone,
        address: order.shipping_address ?? "",
        city: resolved.cityName,
        district: resolved.districtName,
        cityCode: resolved.cityCode,
        email,
        taxNumber: text(order.tax_number) || "11111111111",
        taxOffice:
          order.invoice_type === "corporate"
            ? text(order.tax_office) || undefined
            : undefined,
      },
      parcels: [{ weightKg: 1, description: `Sipariş ${order.order_number}` }],
      contentValue: Number(order.total_amount) || 0,
    },
  );

  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    tracking_number: result.trackingNumber,
    cargo_company: result.carrierName,
    barcode_url: result.barcodeUrl,
    tracking_url: null,
    provider: "geliver",
  };
}

async function createWebhookLabel(
  config: RuntimeShippingConfig,
  order: {
    id: string;
    order_number: string;
    customer_name: string;
    customer_email: string | null;
    customer_phone: string | null;
    shipping_address: string | null;
    city: string | null;
    total_amount: number;
    payment_method: string;
    invoice_type: string;
    tax_office: string | null;
    tax_number: string | null;
  },
  items: Array<{ title: string; quantity: number; unit_price: number }>,
  preferredCarrier: PreferredCarrier,
): Promise<CreateShipmentLabelResult> {
  if (config.provider === "manual_table") {
    return { ok: false, error: "Manuel tablo modunda otomatik barkod oluşturulamaz" };
  }
  const provider = config.provider;

  const recipientPhone = text(order.customer_phone);
  if (!recipientPhone) return { ok: false, error: "Alıcı telefon numarası gerekli" };
  const recipientCity = text(order.city);
  if (!recipientCity) return { ok: false, error: "Alıcı il bilgisi gerekli" };

  const totalQuantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const payload = {
    type: "shipment",
    provider,
    store_name: config.store_name,
    preferred_carrier: preferredCarrier,
    carrier_filter: geliverCarrierCode(preferredCarrier),
    order: {
      id: order.id,
      number: order.order_number,
      total_amount: Number(order.total_amount) || 0,
      payment_method: order.payment_method,
    },
    sender: config.sender_warehouse,
    recipient: {
      name: order.customer_name,
      phone: recipientPhone,
      email: text(order.customer_email),
      address: order.shipping_address ?? "",
      city: recipientCity,
      district: orderDistrict(order),
      tax_number: text(order.tax_number),
      tax_office: text(order.tax_office),
      invoice_type: order.invoice_type,
    },
    items: items.map((item) => ({
      title: item.title,
      quantity: Number(item.quantity) || 0,
      unit_price: Number(item.unit_price) || 0,
    })),
    parcels: [
      {
        weight_kg: 1,
        description: `Sipariş ${order.order_number}`,
        quantity: Math.max(1, totalQuantity),
      },
    ],
    total_desi: Math.max(1, totalQuantity),
    total_weight: Math.max(1, totalQuantity),
    currency: "TRY",
  };

  const response = await postJson(
    shipmentEndpoint(config),
    payload,
    config.api_key,
    15000,
  );
  const label = extractShipmentLabel(
    response,
    provider,
    preferredCarrier === "auto_cheapest" ? "" : preferredCarrierLabel(preferredCarrier),
  );
  if (!label) {
    return {
      ok: false,
      error: "Kargo sağlayıcısı takip numarası veya geçerli gönderi yanıtı döndürmedi",
    };
  }
  return {
    ok: true,
    tracking_number: label.trackingNumber,
    cargo_company: label.cargoCompany,
    barcode_url: label.barcodeUrl,
    tracking_url: label.trackingUrl,
    provider,
  };
}

export async function createShipmentLabelForOrder(
  orderId: string,
  preferredCarrierInput?: PreferredCarrier,
): Promise<CreateShipmentLabelResult> {
  if (typeof orderId !== "string" || !orderId.trim()) {
    return { ok: false, error: "Sipariş kimliği gerekli" };
  }

  const config = await readRuntimeShippingConfig();
  if (!config) return { ok: false, error: "Mağaza kargo ayarları okunamadı" };
  if (config.provider === "manual_table") {
    return {
      ok: false,
      error: "Manuel tablo modunda otomatik barkod oluşturulamaz",
    };
  }
  const provider = config.provider;
  if (!config.api_key) {
    return { ok: false, error: "SHIPPING_API_KEY ortam değişkeni tanımlı değil" };
  }
  if (!config.base_url) {
    return { ok: false, error: "SHIPPING_API_BASE_URL ortam değişkeni tanımlı değil" };
  }

  const preferredCarrier = normalizePreferredCarrier(
    preferredCarrierInput ?? config.preferred_carrier,
  );

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select(
      "id, order_number, status, customer_name, customer_email, customer_phone, shipping_address, city, total_amount, payment_method, invoice_type, tax_office, tax_number",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) return { ok: false, error: "Sipariş bulunamadı" };
  if (order.status === "cancelled" || order.status === "refunded") {
    return {
      ok: false,
      error: "İptal veya iade edilmiş sipariş için kargo barkodu oluşturulamaz",
    };
  }

  const { data: itemRows, error: itemsError } = await supabaseAdmin
    .from("order_items")
    .select("title, quantity, unit_price")
    .eq("order_id", order.id);
  if (itemsError) throw itemsError;
  const items = (itemRows ?? []).map((item) => ({
    title: item.title,
    quantity: item.quantity,
    unit_price: Number(item.unit_price) || 0,
  }));

  let label: CreateShipmentLabelResult;
  try {
    label =
      provider === "geliver"
        ? await createGeliverLabel(config, order, preferredCarrier)
        : await createWebhookLabel(config, order, items, preferredCarrier);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Kargo gönderisi oluşturulamadı",
    };
  }

  if (!label.ok) return label;

  const update: Tables<"orders">["Update"] = {
    cargo_company: label.cargo_company,
    tracking_number: label.tracking_number,
  };
  if (label.barcode_url) update.barcode_url = label.barcode_url;
  if (!["delivered", "cancelled", "refunded"].includes(order.status)) {
    update.status = "shipped";
  }

  const { error: updateError } = await supabaseAdmin
    .from("orders")
    .update(update)
    .eq("id", order.id);
  if (updateError) throw updateError;

  try {
    const { notifyShipment } = await import("@/lib/order-emails.server");
    await notifyShipment(order.id);
  } catch (emailError) {
    console.error(
      "[email] shipment notification dispatch failed:",
      emailError instanceof Error ? emailError.message : String(emailError),
    );
  }

  return label;
}
