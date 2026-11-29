import { TURKEY_CITIES } from "@/lib/turkey-locations";

export const GELIVER_BASE_URL = "https://api.geliver.io/api/v1";

export type GeliverStrategy = "cheapest" | "specific" | "manual";

export type GeliverConfig = {
  apiToken: string;
  senderAddressId: string;
  strategy: GeliverStrategy;
  specificCarrier?: string | undefined;
  baseUrl?: string | undefined;
  contactEmail?: string | undefined;
  sourceIdentifier?: string | undefined;
};

export type GeliverAddress = {
  name: string;
  phone: string;
  address: string;
  city: string;
  district: string;
  email?: string | undefined;
  cityCode?: string | undefined;
  taxNumber?: string | undefined;
  taxOffice?: string | undefined;
};

export type GeliverParcel = {
  weightKg: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  description?: string;
};

export type GeliverOffer = {
  id: string;
  providerCode: string;
  providerServiceCode: string;
  amount: number;
  totalAmount: number;
  currency: string;
  estimatedDelivery?: string | undefined;
};

export type GeliverShipmentResult = {
  ok: true;
  trackingNumber: string;
  carrierCode: string;
  carrierName: string;
  barcodeUrl: string;
  price: number;
  currency: string;
};

export type GeliverShipmentError = {
  ok: false;
  error: string;
};

export type GeliverDispatchResult = GeliverShipmentResult | GeliverShipmentError;

/** Raw offer shape returned by Geliver (numeric fields are strings in the API). */
type GeliverOfferRaw = {
  id?: string | undefined;
  providerCode?: string | undefined;
  providerServiceCode?: string | undefined;
  amount?: string | number | undefined;
  totalAmount?: string | number | undefined;
  currency?: string | undefined;
  averageEstimatedTimeHumanReadible?: string | undefined;
};

type GeliverOffersRaw = {
  percentageCompleted?: number | undefined;
  list?: GeliverOfferRaw[] | undefined;
  cheapest?: GeliverOfferRaw | null | undefined;
  fastest?: GeliverOfferRaw | null | undefined;
};

/** Shipment object returned by `POST /shipments` and inside `POST /transactions`. */
export type GeliverShipmentData = {
  id?: string | undefined;
  statusCode?: string | undefined;
  barcode?: string | null | undefined;
  labelURL?: string | null | undefined;
  trackingNumber?: string | null | undefined;
  trackingUrl?: string | null | undefined;
  providerCode?: string | null | undefined;
  providerServiceCode?: string | null | undefined;
  amount?: string | number | null | undefined;
  totalAmount?: string | number | null | undefined;
  currency?: string | null | undefined;
  offers?: GeliverOffersRaw | null | undefined;
};

type GeliverTransactionData = {
  id?: string | undefined;
  amount?: string | number | null | undefined;
  totalAmount?: string | number | null | undefined;
  currency?: string | null | undefined;
  shipment?: GeliverShipmentData | null | undefined;
};

type GeliverEnvelope<T> = {
  result?: boolean | undefined;
  data?: T | undefined;
  code?: string | undefined;
  message?: string | undefined;
  additionalMessage?: string | undefined;
};

type GeliverCreateShipmentPayload = {
  test: boolean;
  senderAddressID: string;
  length: string;
  height: string;
  width: string;
  distanceUnit: "cm";
  weight: string;
  massUnit: "kg";
  items: Array<{ title: string; quantity: number }>;
  recipientAddress: {
    name: string;
    email: string;
    phone: string;
    address1: string;
    countryCode: "TR";
    cityCode: string;
    districtName: string;
    taxNumber?: string;
    taxOffice?: string;
  };
  productPaymentOnDelivery: boolean;
  order: {
    sourceCode: "API";
    sourceIdentifier: string;
    orderNumber: string;
    totalAmount: number;
    totalAmountCurrency: "TL";
  };
};

/** Maps store carrier codes (shipping_carriers.code) to Geliver provider codes. */
const CARRIER_PROVIDER_CODES: Record<string, readonly string[]> = {
  yurtici: ["YURTICI"],
  aras: ["ARAS"],
  mng_dhl: ["MNG", "DHL"],
  surat: ["SURAT"],
  ptt: ["PTT"],
  hepsijet: ["HEPSIJET"],
};

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  YURTICI: "Yurtiçi Kargo",
  ARAS: "Aras Kargo",
  MNG: "MNG/DHL",
  DHL: "MNG/DHL",
  SURAT: "Sürat Kargo",
  PTT: "PTT Kargo",
  HEPSIJET: "HepsiJET",
  GELIVER: "Geliver Kargo",
  KOLAYGELSIN: "Kolay Gelsin",
  PAKETTAXI: "Paket Taxi",
};

const PROVINCE_ALIASES: Record<string, readonly string[]> = {
  Afyonkarahisar: ["Afyon"],
  Hakkari: ["Hakkâri"],
  Mersin: ["İçel", "Icel"],
  İstanbul: ["Istanbul"],
  İzmir: ["Izmir"],
  Kahramanmaraş: ["Maraş", "Maras"],
  Şanlıurfa: ["Urfa"],
};

const TURKISH_PROVINCES: ReadonlyArray<{
  name: string;
  code: string;
  aliases?: readonly string[];
}> = TURKEY_CITIES.map((c) => ({
  name: c.name,
  code: c.code,
  ...(PROVINCE_ALIASES[c.name] ? { aliases: PROVINCE_ALIASES[c.name] } : {}),
}));

function normalizeTr(value: string): string {
  return value
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function findProvince(text: string): { name: string; code: string } | null {
  const normalized = normalizeTr(text);
  if (!normalized) return null;
  const candidates = TURKISH_PROVINCES.flatMap((p) => [
    { name: p.name, code: p.code, match: normalizeTr(p.name) },
    ...(p.aliases ?? []).map((a) => ({ name: p.name, code: p.code, match: normalizeTr(a) })),
  ]).sort((a, b) => b.match.length - a.match.length);
  for (const candidate of candidates) {
    if (new RegExp(`(^| )${candidate.match}( |$)`).test(normalized)) {
      return { name: candidate.name, code: candidate.code };
    }
  }
  return null;
}

function findDistrict(text: string): { districtName: string; cityName: string } | null {
  const normalized = normalizeTr(text);
  if (!normalized) return null;
  const candidates: Array<{ districtName: string; cityName: string; match: string }> = [];
  for (const city of TURKEY_CITIES) {
    for (const district of city.districts) {
      const match = normalizeTr(district);
      if (match && match !== "merkez")
        candidates.push({ districtName: district, cityName: city.name, match });
    }
  }
  candidates.sort((a, b) => b.match.length - a.match.length);
  for (const candidate of candidates) {
    if (new RegExp(`(^| )${candidate.match}( |$)`).test(normalized)) {
      return { districtName: candidate.districtName, cityName: candidate.cityName };
    }
  }
  return null;
}

/**
 * Resolves the free-text store address (`"İlçe / İl"` or just `"İl"`) into the
 * province plate code and district name that Geliver requires.
 */
export function resolveGeliverAddress(
  city: string | null | undefined,
  address: string | null | undefined,
): { cityCode: string; cityName: string; districtName: string } | null {
  const cityRaw = (city ?? "").trim();
  const parts = cityRaw
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  let district = "";
  let cityName = "";
  if (parts.length >= 2) {
    district = parts[0]!;
    cityName = parts[parts.length - 1]!;
  } else if (parts.length === 1) {
    cityName = parts[0]!;
  }

  let province = findProvince(cityName) ?? findProvince(cityRaw) ?? findProvince(address ?? "");

  // Fallback: tek başına gelen büyükşehir ilçesi ("Ümraniye", "Çankaya"…) üzerinden
  // ili eşleştir; ilçe adını da standart yazıma oturt.
  if (!province) {
    const fromDistrict = findDistrict(cityName || cityRaw) ?? findDistrict(address ?? "");
    if (!fromDistrict) return null;
    province = findProvince(fromDistrict.cityName);
    if (!province) return null;
    district = fromDistrict.districtName;
  } else if (district) {
    // "İlçe / İl" formatında ilçe yazımını standart listeyle eşleştir (ör. "umraniye" → "Ümraniye").
    const known = findDistrict(district);
    if (known && known.cityName === province.name) district = known.districtName;
  }

  if (!district) {
    const lines = (address ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    district = lines.length > 1 ? (lines[lines.length - 2] ?? "") : "";
  }

  return { cityCode: province.code, cityName: province.name, districtName: district || "Merkez" };
}

function toNumber(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value ?? "0"));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Geliver telefonu "+905XXXXXXXXX" (E.164 TR) formatında ister. Boşluk,
 * parantez ve tire gibi karakterleri temizler; yerel yazımları +90'lı hale
 * getirir:
 * - "05XXXXXXXXX" (11 hane, 0 ile)  → "+90" + kalan 10 hane
 * - "5XXXXXXXXX"  (10 hane, 5 ile)  → "+90" + numara
 * - "905XXXXXXXXX" (12 hane, 90 ile) → "+" + numara
 * Zaten "+" ile başlayan veya tanınmayan formatlar dokunulmadan döner.
 */
export function normalizeGeliverPhone(rawPhone: string): string {
  const trimmed = (rawPhone ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("+")) {
    // "+90 (532) 123 45 67" → "+905321234567"
    return `+${trimmed.slice(1).replace(/\D/g, "")}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (/^0\d{10}$/.test(digits)) return `+90${digits.slice(1)}`;
  if (/^5\d{9}$/.test(digits)) return `+90${digits}`;
  if (/^90\d{10}$/.test(digits)) return `+${digits}`;
  return digits;
}

function providerCodesForCarrier(code: string): readonly string[] {
  const normalized = code.trim().toLowerCase();
  if (CARRIER_PROVIDER_CODES[normalized]) return CARRIER_PROVIDER_CODES[normalized];
  return [code.trim().toUpperCase()];
}

/** Human-readable carrier name for a Geliver provider code (exported for server functions). */
export function providerDisplayName(code: string): string {
  const normalized = code.trim().toUpperCase();
  return PROVIDER_DISPLAY_NAMES[normalized] ?? code;
}

function normalizeOffer(raw: GeliverOfferRaw): GeliverOffer {
  return {
    id: raw.id ?? "",
    providerCode: (raw.providerCode ?? "").toUpperCase(),
    providerServiceCode: raw.providerServiceCode ?? "",
    amount: toNumber(raw.amount),
    totalAmount: toNumber(raw.totalAmount ?? raw.amount),
    currency: raw.currency ?? "TRY",
    estimatedDelivery: raw.averageEstimatedTimeHumanReadible,
  };
}

function offerList(offers: GeliverOffersRaw | null | undefined): GeliverOffer[] {
  if (!offers) return [];
  const raw = offers.list?.length
    ? offers.list
    : [offers.cheapest, offers.fastest].filter((o): o is GeliverOfferRaw => Boolean(o));
  const seen = new Set<string>();
  const result: GeliverOffer[] = [];
  for (const item of raw) {
    const offer = normalizeOffer(item);
    if (!offer.id || seen.has(offer.id)) continue;
    seen.add(offer.id);
    result.push(offer);
  }
  return result;
}

function formatGeliverError(
  method: string,
  url: string,
  status: number,
  body: string,
  parsed: GeliverEnvelope<unknown> | null,
): string {
  const code = parsed?.code ? ` (${parsed.code})` : "";
  const parts = [parsed?.message, parsed?.additionalMessage].filter(
    (m): m is string => typeof m === "string" && m.trim().length > 0,
  );
  // Geliver hata gövdesindeki tüm detayları (hangi alanın/adresin hatalı
  // olduğu genelde additionalMessage'ta yazar) olduğu gibi koru; parse
  // edilemeyen durumlarda ham yanıt gövdesini göster.
  const detail = parts.length ? parts.join(" — ") : body.trim() || "boş yanıt";
  const raw = parsed && parts.length && body.trim() && body.trim() !== detail ? ` | ham yanıt: ${body.trim()}` : "";
  return `Geliver API hatası${code} [${method} ${url}] HTTP ${status}: ${detail}${raw}`;
}

/** Reads Geliver settings from the single store_settings row (server-only). */
export async function getGeliverConfig(): Promise<GeliverConfig | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("store_settings")
    .select(
      "geliver_api_token, geliver_sender_address_id, geliver_strategy, geliver_specific_carrier, contact_email",
    )
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.geliver_api_token?.trim()) return null;
  return {
    apiToken: data.geliver_api_token,
    senderAddressId: data.geliver_sender_address_id ?? "",
    strategy: (data.geliver_strategy as GeliverStrategy) || "manual",
    specificCarrier: data.geliver_specific_carrier ?? undefined,
    contactEmail: data.contact_email ?? undefined,
    sourceIdentifier: process.env["PUBLIC_SITE_URL"] || process.env["SITE_URL"] || undefined,
  };
}

export class GeliverClient {
  private apiToken: string;
  private baseUrl: string;
  private fetcher: typeof fetch;

  constructor(config: {
    apiToken: string;
    baseUrl?: string | undefined;
    fetcher?: typeof fetch | undefined;
  }) {
    this.apiToken = config.apiToken;
    this.baseUrl = (config.baseUrl ?? GELIVER_BASE_URL).replace(/\/$/, "");
    // Cloudflare Workers throws "Illegal invocation" when the global fetch is
    // detached from globalThis and later called as a method. Keep a wrapper so
    // the correct `this` (globalThis) is always used.
    this.fetcher = config.fetcher ?? ((...args) => globalThis.fetch(...args));
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const method = options.method ?? "GET";
    const url = `${this.baseUrl}${path}`;
    const init: RequestInit = {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiToken}`,
      },
    };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);

    const res = await this.fetcher(url, init);
    const text = await res.text();
    let parsed: GeliverEnvelope<T> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as GeliverEnvelope<T>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      console.error(`[geliver] ${method} ${url} -> HTTP ${res.status}: ${text || "(boş yanıt)"}`);
      throw new Error(formatGeliverError(method, url, res.status, text, parsed));
    }

    if (parsed && parsed.result === false) {
      console.error(`[geliver] ${method} ${url} -> ${text}`);
      throw new Error(formatGeliverError(method, url, res.status, text, parsed));
    }

    return (parsed?.data ?? (parsed as T)) as T;
  }

  /** `POST /shipments` — creates the shipment and returns the carrier offers. */
  async createShipment(payload: GeliverCreateShipmentPayload): Promise<GeliverShipmentData> {
    return this.request<GeliverShipmentData>("/shipments", { method: "POST", body: payload });
  }

  /** `GET /shipments/{id}` — used to poll offers when they are not ready yet. */
  async getShipment(shipmentId: string): Promise<GeliverShipmentData> {
    return this.request<GeliverShipmentData>(`/shipments/${encodeURIComponent(shipmentId)}`);
  }

  /** `POST /transactions` — accepts an offer and buys the label/barcode. */
  async acceptOffer(offerID: string): Promise<GeliverTransactionData> {
    return this.request<GeliverTransactionData>("/transactions", {
      method: "POST",
      body: { offerID },
    });
  }
}

/** Picks the lowest-priced Geliver offer. */
export function selectCheapestOffer(offers: ReadonlyArray<GeliverOffer>): GeliverOffer | null {
  if (!offers.length) return null;
  return [...offers].sort((a, b) => a.totalAmount - b.totalAmount)[0]!;
}

/** Filters offers to only the requested store carrier codes. */
export function filterOffersByCarriers(
  offers: ReadonlyArray<GeliverOffer>,
  carriers: ReadonlyArray<{ code: string }>,
): GeliverOffer[] {
  const allowed = new Set<string>();
  for (const carrier of carriers) {
    for (const providerCode of providerCodesForCarrier(carrier.code)) allowed.add(providerCode);
  }
  if (!allowed.size) return [...offers];
  return offers.filter((o) => allowed.has(o.providerCode.toUpperCase()));
}

/** Finds the offer matching the configured specific carrier. */
export function findOfferForCarrier(
  offers: ReadonlyArray<GeliverOffer>,
  carrierCode: string,
): GeliverOffer | null {
  const allowed = new Set(providerCodesForCarrier(carrierCode));
  return offers.find((o) => allowed.has(o.providerCode.toUpperCase())) ?? null;
}

function buildShipmentRequest(
  config: GeliverConfig,
  recipient: GeliverAddress,
  parcels: GeliverParcel[],
  contentValue: number,
  orderReference?: string,
): GeliverCreateShipmentPayload {
  const first = parcels[0];
  const totalWeight = parcels.reduce(
    (sum, p) => sum + (Number.isFinite(p.weightKg) ? p.weightKg : 0),
    0,
  );
  const items = parcels.length
    ? parcels.map((p, i) => ({
        title: p.description?.trim() || `Ürün ${i + 1}`,
        quantity: 1,
      }))
    : [{ title: orderReference ? `Sipariş ${orderReference}` : "Ürün", quantity: 1 }];

  return {
    test: false,
    senderAddressID: config.senderAddressId,
    length: String(first?.lengthCm ?? 10),
    width: String(first?.widthCm ?? 10),
    height: String(first?.heightCm ?? 10),
    distanceUnit: "cm",
    weight: String(totalWeight > 0 ? totalWeight : 1),
    massUnit: "kg",
    items,
    recipientAddress: {
      name: recipient.name,
      email: recipient.email ?? config.contactEmail ?? "",
      phone: normalizeGeliverPhone(recipient.phone),
      address1: recipient.address,
      countryCode: "TR",
      cityCode: recipient.cityCode ?? "",
      districtName: recipient.district,
      ...(recipient.taxNumber ? { taxNumber: recipient.taxNumber } : {}),
      ...(recipient.taxOffice ? { taxOffice: recipient.taxOffice } : {}),
    },
    productPaymentOnDelivery: false,
    order: {
      sourceCode: "API",
      sourceIdentifier: config.sourceIdentifier ?? "https://geliver.io",
      orderNumber: orderReference ?? "",
      totalAmount: Math.round(contentValue),
      totalAmountCurrency: "TL",
    },
  };
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms));

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Creates the Geliver shipment and returns the collected carrier offers (no purchase). */
export async function fetchOffersForShipment(
  config: GeliverConfig,
  input: {
    recipient: GeliverAddress;
    parcels: GeliverParcel[];
    contentValue: number;
    orderReference?: string | undefined;
    fetcher?: typeof fetch | undefined;
    sleep?: ((ms: number) => Promise<void>) | undefined;
  },
): Promise<{ ok: true; offers: GeliverOffer[] } | { ok: false; error: string }> {
  if (!config.apiToken.trim()) {
    return { ok: false, error: "Geliver API token tanımlı değil" };
  }
  if (!config.senderAddressId.trim() || !uuidRegex.test(config.senderAddressId.trim())) {
    return {
      ok: false,
      error:
        "Geliver Gönderici Adres ID (UUID) geçersiz. Lütfen Ayarlar > Kargo & Teslimat sekmesinden Geliver panelindeki adres UUID değerini girin.",
    };
  }
  if (!input.recipient.cityCode?.trim()) {
    return { ok: false, error: "Alıcı il bilgisi (Geliver cityCode) eksik" };
  }
  if (!input.recipient.email?.trim() && !config.contactEmail?.trim()) {
    return { ok: false, error: "Geliver gönderisi için alıcı e-posta adresi gerekli" };
  }

  const client = new GeliverClient({
    apiToken: config.apiToken,
    baseUrl: config.baseUrl,
    fetcher: input.fetcher,
  });
  const sleep = input.sleep ?? defaultSleep;

  try {
    const payload = buildShipmentRequest(
      config,
      input.recipient,
      input.parcels,
      input.contentValue,
      input.orderReference,
    );
    let shipment = await client.createShipment(payload);
    for (let attempt = 0; attempt < 4 && offerList(shipment.offers).length === 0; attempt++) {
      if (!shipment.id) break;
      await sleep(1000);
      shipment = await client.getShipment(shipment.id);
    }
    const offers = offerList(shipment.offers);
    if (!offers.length) {
      return { ok: false, error: "Geliver bu gönderi için teklif döndürmedi" };
    }
    return { ok: true, offers };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Geliver teklifleri alınamadı",
    };
  }
}

/** Buys the label for a previously seen Geliver offer via POST /transactions. */
export async function acceptShipmentOffer(
  config: GeliverConfig,
  offerID: string,
  input: { fetcher?: typeof fetch | undefined } = {},
): Promise<GeliverDispatchResult> {
  if (!config.apiToken.trim()) {
    return { ok: false, error: "Geliver API token tanımlı değil" };
  }
  const client = new GeliverClient({
    apiToken: config.apiToken,
    baseUrl: config.baseUrl,
    fetcher: input.fetcher,
  });
  try {
    const transaction = await client.acceptOffer(offerID);
    const shipment = transaction.shipment ?? {};
    const offers = offerList(shipment.offers);
    const offer: GeliverOffer = offers[0] ?? {
      id: offerID,
      providerCode: shipment.providerCode ?? "",
      providerServiceCode: shipment.providerServiceCode ?? "",
      amount: toNumber(shipment.amount ?? transaction.amount),
      totalAmount: toNumber(shipment.totalAmount ?? transaction.totalAmount),
      currency: shipment.currency ?? transaction.currency ?? "TRY",
      estimatedDelivery: undefined,
    };
    return toResult(shipment, offer, transaction);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Geliver teklifi onaylanamadı",
    };
  }
}

/** Dispatches a shipment through Geliver according to the configured strategy. */
export async function dispatchGeliverShipment(
  config: GeliverConfig,
  input: {
    recipient: GeliverAddress;
    parcels: GeliverParcel[];
    contentValue: number;
    orderReference?: string | undefined;
    activeCarriers?: ReadonlyArray<{ code: string; name: string }> | undefined;
    fetcher?: typeof fetch | undefined;
    sleep?: ((ms: number) => Promise<void>) | undefined;
  },
): Promise<GeliverDispatchResult> {
  if (!config.apiToken.trim()) {
    return { ok: false, error: "Geliver API token tanımlı değil" };
  }
  if (!config.senderAddressId.trim() || !uuidRegex.test(config.senderAddressId.trim())) {
    return {
      ok: false,
      error:
        "Geliver Gönderici Adres ID (UUID) geçersiz. Lütfen Ayarlar > Kargo & Teslimat sekmesinden Geliver panelindeki adres UUID değerini girin.",
    };
  }
  if (config.strategy === "manual") {
    return { ok: false, error: "Manuel strateji ile Geliver gönderisi oluşturulamaz" };
  }
  if (!input.recipient.cityCode?.trim()) {
    return { ok: false, error: "Alıcı il bilgisi (Geliver cityCode) eksik" };
  }
  if (!input.recipient.email?.trim() && !config.contactEmail?.trim()) {
    return { ok: false, error: "Geliver gönderisi için alıcı e-posta adresi gerekli" };
  }

  const client = new GeliverClient({
    apiToken: config.apiToken,
    baseUrl: config.baseUrl,
    fetcher: input.fetcher,
  });
  const sleep = input.sleep ?? defaultSleep;

  try {
    const payload = buildShipmentRequest(
      config,
      input.recipient,
      input.parcels,
      input.contentValue,
      input.orderReference,
    );

    let shipment = await client.createShipment(payload);

    // Offers are usually returned synchronously; poll briefly when Geliver is
    // still collecting them so the label step does not fail with "no offers".
    for (let attempt = 0; attempt < 4 && offerList(shipment.offers).length === 0; attempt++) {
      if (!shipment.id) break;
      await sleep(1000);
      shipment = await client.getShipment(shipment.id);
    }

    const offers = offerList(shipment.offers);
    if (!offers.length) {
      return { ok: false, error: "Geliver bu gönderi için teklif döndürmedi" };
    }

    let chosen: GeliverOffer | null = null;
    if (config.strategy === "specific") {
      const carrierCode = config.specificCarrier;
      if (!carrierCode) {
        return { ok: false, error: "Belirli firma stratejisi için kargo firması seçilmedi" };
      }
      chosen = findOfferForCarrier(offers, carrierCode);
      if (!chosen) {
        return {
          ok: false,
          error: `Seçili kargo firması (${carrierCode}) için Geliver teklifi bulunamadı`,
        };
      }
    } else {
      const candidates = input.activeCarriers?.length
        ? filterOffersByCarriers(offers, input.activeCarriers)
        : offers;
      chosen = selectCheapestOffer(candidates);
      if (!chosen) {
        return { ok: false, error: "Aktif firmalardan Geliver teklifi alınamadı" };
      }
    }

    const transaction = await client.acceptOffer(chosen.id);
    const finalShipment = transaction.shipment ?? shipment;
    return toResult(finalShipment, chosen, transaction);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Geliver gönderisi oluşturulamadı",
    };
  }
}

function toResult(
  shipment: GeliverShipmentData,
  offer: GeliverOffer,
  transaction: GeliverTransactionData,
): GeliverDispatchResult {
  const trackingNumber = (shipment.trackingNumber ?? shipment.barcode ?? "").trim();
  const barcodeUrl = shipment.labelURL ?? "";
  if (!trackingNumber && !barcodeUrl) {
    return { ok: false, error: "Geliver etiket veya takip numarası döndürmedi" };
  }

  const providerCode = (shipment.providerCode ?? offer.providerCode ?? "").toUpperCase();
  return {
    ok: true,
    trackingNumber,
    carrierCode: providerCode,
    carrierName: providerDisplayName(providerCode || offer.providerCode),
    barcodeUrl,
    price: toNumber(shipment.totalAmount ?? transaction.totalAmount ?? offer.totalAmount),
    currency: shipment.currency ?? transaction.currency ?? offer.currency ?? "TRY",
  };
}
