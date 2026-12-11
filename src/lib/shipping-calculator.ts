import { supabase } from "@/integrations/supabase/client";
import type { StoreProduct, StoreVariant, Spec } from "@/lib/store-data";
import type { CartLine } from "@/lib/cart-math";
import { fetchLiveShippingRates } from "@/lib/shipping-provider.functions";

/** Shipping provider types from admin settings */
export type ShippingProvider =
  | "geliver"
  | "kargonomi"
  | "navlungo"
  | "shipentegra"
  | "custom_webhook"
  | "manual"
  | "manual_table";

/** Shipping pricing mode types */
export type ShippingPricingMode = "fixed" | "manual_desi" | "live_api";

/** Desi kademe table entry from shipping_carriers table / shipping_config */
export interface DesiTier {
  min_desi: number;
  max_desi: number | null;
  price: number;
}

/**
 * White-label varsayılan desi kademeleri. Yönetici panelinden
 * `shipping_config.desi_tiers` olarak özelleştirilebilir; kayıt yoksa
 * `manual_desi` modunda bu tablo kullanılır.
 */
export const DEFAULT_DESI_TIERS: readonly DesiTier[] = [
  { min_desi: 0, max_desi: 1, price: 79.9 },
  { min_desi: 1, max_desi: 3, price: 109.9 },
  { min_desi: 3, max_desi: 5, price: 139.9 },
  { min_desi: 5, max_desi: 10, price: 189.9 },
  { min_desi: 10, max_desi: 20, price: 259.9 },
  { min_desi: 20, max_desi: 30, price: 339.9 },
  { min_desi: 30, max_desi: null, price: 429.9 },
];

/** Shipping configuration from store_settings.theme_config.shipping_config */
export interface ShippingConfig {
  provider: ShippingProvider;
  pricing_mode: ShippingPricingMode;
  security_margin_percent: number;
  packaging_buffer_try: number;
  free_shipping_max_desi: number;
  /** Manuel desi kademe tablosu (opsiyonel, yoksa varsayılan tablo). */
  desi_tiers?: DesiTier[];
  /** Canlı API modunda kullanılacak opsiyonel uç nokta/anahtar. */
  live_api_url?: string;
  live_api_key?: string;
}

/** Default shipping config fallback */
export const DEFAULT_SHIPPING_CONFIG: ShippingConfig = {
  provider: "geliver",
  pricing_mode: "fixed",
  security_margin_percent: 10,
  packaging_buffer_try: 25,
  free_shipping_max_desi: 30,
  desi_tiers: [...DEFAULT_DESI_TIERS],
};

/** Carrier with desi tiers for manual desi pricing */
export interface CarrierWithTiers {
  code: string;
  name: string;
  fixed_fee: number;
  free_shipping_threshold: number;
  is_active: boolean;
  is_default: boolean;
  desi_tiers?: DesiTier[];
}

/** Result of shipping calculation */
export interface ShippingCalculationResult {
  shipping_cost: number;
  total_desi: number;
  is_free_shipping: boolean;
  free_shipping_reason?: string;
  calculation_details: {
    base_cost: number;
    security_margin: number;
    packaging_buffer: number;
    applied_mode: ShippingPricingMode;
    fallback_used: boolean;
  };
}

/** Extract desi from product specifications */
export function getProductDesi(product: StoreProduct | { specifications: Spec[] } | null | undefined): number {
  if (!product?.specifications?.length) return 1;

  // First check for explicit desi value
  const desiSpec = product.specifications.find(
    (s) => s.key.trim().toLocaleLowerCase("tr") === "desi"
  );
  if (desiSpec && desiSpec.value.trim()) {
    const desi = Number(desiSpec.value.replace(",", "."));
    if (Number.isFinite(desi) && desi > 0) return Math.ceil(desi);
  }

  // Calculate from dimensions if available
  const enSpec = product.specifications.find(
    (s) => s.key.trim().toLocaleLowerCase("tr") === "en_cm"
  );
  const boySpec = product.specifications.find(
    (s) => s.key.trim().toLocaleLowerCase("tr") === "boy_cm"
  );
  const yukseklikSpec = product.specifications.find(
    (s) => s.key.trim().toLocaleLowerCase("tr") === "yukseklik_cm"
  );

  if (enSpec && boySpec && yukseklikSpec) {
    const en = Number(enSpec.value.replace(",", "."));
    const boy = Number(boySpec.value.replace(",", "."));
    const yukseklik = Number(yukseklikSpec.value.replace(",", "."));
    if (Number.isFinite(en) && Number.isFinite(boy) && Number.isFinite(yukseklik) && en > 0 && boy > 0 && yukseklik > 0) {
      const calculatedDesi = Math.ceil((en * boy * yukseklik) / 3000);
      return Math.max(1, calculatedDesi);
    }
  }

  return 1;
}

/** Extract desi from variant specifications (falls back to product-level) */
export function getVariantDesi(variant: StoreVariant, product: StoreProduct): number {
  if (!variant.attributes) return getProductDesi(product);

  // Check variant-level attributes for dimensions
  const attrs = variant.attributes;

  const desiAttr = Object.entries(attrs).find(
    ([key]) => key.trim().toLocaleLowerCase("tr") === "desi"
  );
  if (desiAttr && desiAttr[1].trim()) {
    const desi = Number(desiAttr[1].replace(",", "."));
    if (Number.isFinite(desi) && desi > 0) return Math.ceil(desi);
  }

  const enAttr = Object.entries(attrs).find(
    ([key]) => key.trim().toLocaleLowerCase("tr") === "en_cm"
  );
  const boyAttr = Object.entries(attrs).find(
    ([key]) => key.trim().toLocaleLowerCase("tr") === "boy_cm"
  );
  const yukseklikAttr = Object.entries(attrs).find(
    ([key]) => key.trim().toLocaleLowerCase("tr") === "yukseklik_cm"
  );

  if (enAttr && boyAttr && yukseklikAttr) {
    const en = Number(enAttr[1].replace(",", "."));
    const boy = Number(boyAttr[1].replace(",", "."));
    const yukseklik = Number(yukseklikAttr[1].replace(",", "."));
    if (Number.isFinite(en) && Number.isFinite(boy) && Number.isFinite(yukseklik) && en > 0 && boy > 0 && yukseklik > 0) {
      return Math.max(1, Math.ceil((en * boy * yukseklik) / 3000));
    }
  }

  return getProductDesi(product);
}

/** Calculate a single cart line's per-unit desi. */
function getLineUnitDesi(
  line: CartLine,
  getProduct: (productId: string) => StoreProduct | undefined,
  getVariant: (variantId: string) => StoreVariant | undefined
): number {
  if (line.variantId) {
    const variant = getVariant(line.variantId);
    const product = getProduct(line.productId);
    if (variant && product) return getVariantDesi(variant, product);
    if (product) return getProductDesi(product);
    return 1;
  }
  const product = getProduct(line.productId);
  return product ? getProductDesi(product) : 1;
}

/** Calculate total order desi from cart lines */
export function calculateTotalOrderDesi(
  lines: CartLine[],
  getProduct: (productId: string) => StoreProduct | undefined,
  getVariant: (variantId: string) => StoreVariant | undefined
): number {
  let totalDesi = 0;
  for (const line of lines) {
    totalDesi += getLineUnitDesi(line, getProduct, getVariant) * line.quantity;
  }
  return totalDesi;
}

/** Canlı API isteği için sepetteki satırları sağlayıcı sözleşmesine çevirir. */
function buildLiveRateItems(
  lines: CartLine[],
  getProduct: (productId: string) => StoreProduct | undefined,
  getVariant: (variantId: string) => StoreVariant | undefined
): { items: Array<{ title: string; sku: string; quantity: number; desi: number; weight_kg: number }>; totalWeight: number } {
  let totalWeight = 0;
  const items = lines.map((line) => {
    const unitDesi = getLineUnitDesi(line, getProduct, getVariant);
    const quantity = Number(line.quantity) || 0;
    const weight = unitDesi * quantity;
    totalWeight += weight;
    return {
      title: line.title,
      sku: "",
      quantity,
      desi: unitDesi,
      weight_kg: unitDesi,
    };
  });
  return { items, totalWeight };
}

/** Sessizce canlı teklif ister; sunucu/ortam hazır değilse `null` döner. */
async function requestLiveShippingRate(params: {
  lines: CartLine[];
  city: string;
  district: string;
  totalDesi: number;
  getProduct: (productId: string) => StoreProduct | undefined;
  getVariant: (variantId: string) => StoreVariant | undefined;
}): Promise<number | null> {
  try {
    const { items, totalWeight } = buildLiveRateItems(
      params.lines,
      params.getProduct,
      params.getVariant
    );
    const rate = await fetchLiveShippingRates({
      data: {
        items,
        city: params.city,
        district: params.district,
        totalDesi: params.totalDesi,
        totalWeight,
      },
    });
    if (!rate || !(rate.price > 0)) return null;
    return rate.price;
  } catch (error) {
    console.error(
      "[Shipping] Canlı kargo teklifi alınamadı:",
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
}

/** Get active carriers with their desi tiers from database */
export async function getCarriersWithTiers(): Promise<CarrierWithTiers[]> {
  const { data, error } = await supabase
    .from("shipping_carriers")
    .select("*")
    .eq("is_active", true)
    .order("sort_order");

  if (error) throw error;
  return (data ?? []) as CarrierWithTiers[];
}

/** Calculate shipping cost using manual desi tier table */
export function calculateManualDesiShipping(
  totalDesi: number,
  carriers: CarrierWithTiers[],
  defaultCarrierCode?: string,
  configTiers?: DesiTier[]
): number {
  // Find default carrier or first active
  let carrier = defaultCarrierCode
    ? carriers.find((c) => c.code === defaultCarrierCode)
    : carriers.find((c) => c.is_default);

  if (!carrier) carrier = carriers[0];

  // 1) Veritabanı kargo firması kademeleri (varsa)
  const carrierTiers = carrier?.desi_tiers?.filter(isValidDesiTier) ?? [];
  if (carrierTiers.length > 0) {
    return matchDesiTier(totalDesi, carrierTiers);
  }

  // 2) Yönetici panelinden kaydedilen kademe tablosu
  const configuredTiers = configTiers?.filter(isValidDesiTier) ?? [];
  if (configuredTiers.length > 0) {
    return matchDesiTier(totalDesi, configuredTiers);
  }

  // 3) Varsayılan kademe tablosu
  const price = matchDesiTier(totalDesi, [...DEFAULT_DESI_TIERS]);
  if (price > 0) return price;

  // 4) Son çare: taşıyıcı sabit ücreti
  return carrier?.fixed_fee ?? 0;
}

function isValidDesiTier(tier: DesiTier): boolean {
  return (
    Number.isFinite(Number(tier?.min_desi)) &&
    Number.isFinite(Number(tier?.price)) &&
    Number(tier.price) >= 0 &&
    (tier.max_desi == null || Number.isFinite(Number(tier.max_desi)))
  );
}

/** Eski/otomatik kayıtları da destekleyen ücretlendirme modu normalize edici. */
export function normalizePricingMode(mode: unknown): ShippingPricingMode {
  const value = String(mode ?? "").trim();
  if (value === "manual_desi" || value === "manual_table") return "manual_desi";
  if (value === "live_api" || value === "api") return "live_api";
  return "fixed";
}

/** Kargo firması tablosunu güvenli biçimde okur; hata olursa kademe tablosuna düşer. */
async function manualDesiCost(
  totalDesi: number,
  config: ShippingConfig,
  defaultCarrierCode: string | undefined,
  onCarrierError: () => void
): Promise<number> {
  let carriers: CarrierWithTiers[] = [];
  try {
    carriers = await getCarriersWithTiers();
  } catch (error) {
    console.error(
      "[Shipping] Kargo firması tablosu okunamadı:",
      error instanceof Error ? error.message : String(error)
    );
    onCarrierError();
  }
  return calculateManualDesiShipping(totalDesi, carriers, defaultCarrierCode, config.desi_tiers);
}

/** Toplam desiye karşılık gelen kademe fiyatını döndürür. */
function matchDesiTier(totalDesi: number, tiers: DesiTier[]): number {
  const sortedTiers = [...tiers].sort((a, b) => Number(a.min_desi) - Number(b.min_desi));
  for (const tier of sortedTiers) {
    const minDesi = Number(tier.min_desi);
    const maxDesi = tier.max_desi == null ? Number.MAX_SAFE_INTEGER : Number(tier.max_desi);
    if (totalDesi >= minDesi && totalDesi <= maxDesi) {
      return Number(tier.price);
    }
  }
  // En üst kademeyi aşan desilerde son kademe fiyatı uygulanır.
  const highestTier = sortedTiers[sortedTiers.length - 1];
  return highestTier ? Number(highestTier.price) : 0;
}

/** Live API shipping quote - falls back safely when the provider is not configured */
export async function getLiveApiShippingQuote(
  provider: ShippingProvider,
  totalDesi: number,
  city: string,
  district: string,
  config: ShippingConfig
): Promise<{ price: number; success: boolean; error?: string }> {
  // Sağlayıcıya özel SDK çağrıları yerine yapılandırılabilir bir uç nokta kullanılır.
  // URL/anahtar tanımlı değilse istek atılmaz; çağıran taraf güvenli fallback uygular.
  const url = config.live_api_url?.trim();
  const apiKey = config.live_api_key?.trim();
  if (!url || !apiKey) {
    return { price: 0, success: false, error: "Live API credentials not configured" };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        provider,
        desi: totalDesi,
        city,
        district,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return { price: 0, success: false, error: `Live API HTTP ${response.status}` };
    }

    const payload = (await response.json()) as {
      price?: unknown;
      amount?: unknown;
      shipping_cost?: unknown;
    };
    const rawPrice = payload.price ?? payload.amount ?? payload.shipping_cost;
    const price = Number(rawPrice);
    if (Number.isFinite(price) && price > 0) {
      return { price, success: true };
    }
    return { price: 0, success: false, error: "Live API returned no valid price" };
  } catch (error) {
    return {
      price: 0,
      success: false,
      error: error instanceof Error ? error.message : "Live API request failed",
    };
  }
}

/** Main shipping calculation function */
export async function calculateShippingCost(params: {
  lines: CartLine[];
  subtotal: number;
  freeShippingThreshold: number;
  fixedShippingFee: number;
  shippingConfig: ShippingConfig;
  city: string;
  district: string;
  getProduct: (productId: string) => StoreProduct | undefined;
  getVariant: (variantId: string) => StoreVariant | undefined;
  defaultCarrierCode?: string;
}): Promise<ShippingCalculationResult> {
  const {
    lines,
    subtotal,
    freeShippingThreshold,
    fixedShippingFee,
    shippingConfig,
    city,
    district,
    getProduct,
    getVariant,
    defaultCarrierCode,
  } = params;

  // 1. Calculate total order desi
  const totalDesi = calculateTotalOrderDesi(lines, getProduct, getVariant);

  // 2. Determine base shipping cost based on pricing mode
  let baseCost = 0;
  let appliedMode = normalizePricingMode(shippingConfig.pricing_mode);
  let fallbackUsed = false;
  let liveMarginIncluded = false;

  if (appliedMode === "fixed") {
    baseCost = fixedShippingFee;
  } else if (appliedMode === "manual_desi") {
    baseCost = await manualDesiCost(totalDesi, shippingConfig, defaultCarrierCode, () => {
      fallbackUsed = true;
    });
  } else if (appliedMode === "live_api") {
    // Sunucu tarafı canlı API teklifi (güvenlik marjı sunucuda uygulanır).
    const livePrice = await requestLiveShippingRate({
      lines,
      city,
      district,
      totalDesi,
      getProduct,
      getVariant,
    });
    if (livePrice !== null && livePrice > 0) {
      baseCost = livePrice;
      liveMarginIncluded = true;
    } else {
      // Fallback to manual desi table, then fixed fee
      baseCost = await manualDesiCost(totalDesi, shippingConfig, defaultCarrierCode, () => {
        fallbackUsed = true;
      });
      if (!(baseCost > 0)) baseCost = fixedShippingFee;
      fallbackUsed = true;
      appliedMode = "manual_desi";
    }
  } else {
    baseCost = fixedShippingFee;
  }

  // 3. Apply security margin (%) — canlı API fiyatında sunucu marjı zaten eklenmiştir.
  const securityMargin = liveMarginIncluded
    ? 0
    : Math.round(baseCost * (shippingConfig.security_margin_percent / 100) * 100) / 100;

  // 4. Add packaging buffer (fixed ₺)
  const packagingBuffer = shippingConfig.packaging_buffer_try;

  // 5. Calculate final cost before free shipping check
  let finalCost = baseCost + securityMargin + packagingBuffer;

  // 6. Free shipping logic
  let isFreeShipping = false;
  let freeShippingReason: string | undefined;

  if (subtotal >= freeShippingThreshold) {
    if (totalDesi <= shippingConfig.free_shipping_max_desi) {
      isFreeShipping = true;
      freeShippingReason = `Sepet tutarı ${freeShippingThreshold}₺ üzeri ve toplam desi (${totalDesi}) ücretsiz kargo desi sınırı (${shippingConfig.free_shipping_max_desi}) içinde`;
    } else {
      freeShippingReason = `Sepet tutarı ${freeShippingThreshold}₺ üzeri ancak toplam desi (${totalDesi}) ücretsiz kargo desi sınırını (${shippingConfig.free_shipping_max_desi}) aşıyor`;
    }
  } else {
    freeShippingReason = `Sepet tutarı ücretsiz kargo barajının (${freeShippingThreshold}₺) altında`;
  }

  if (isFreeShipping) {
    finalCost = 0;
  }

  return {
    shipping_cost: Math.round(finalCost * 100) / 100,
    total_desi: totalDesi,
    is_free_shipping: isFreeShipping,
    free_shipping_reason: freeShippingReason,
    calculation_details: {
      base_cost: Math.round(baseCost * 100) / 100,
      security_margin: Math.round(securityMargin * 100) / 100,
      packaging_buffer: Math.round(packagingBuffer * 100) / 100,
      applied_mode: appliedMode,
      fallback_used: fallbackUsed,
    },
  };
}

/** Helper to extract shipping config from store settings */
export function extractShippingConfig(themeConfig: unknown): ShippingConfig {
  if (!themeConfig || typeof themeConfig !== "object") return { ...DEFAULT_SHIPPING_CONFIG };
  const theme = themeConfig as Record<string, unknown>;
  const shippingConfig = theme["shipping_config"] as Record<string, unknown> | undefined;

  if (!shippingConfig) return { ...DEFAULT_SHIPPING_CONFIG };

  const provider = shippingConfig["provider"] as ShippingProvider | undefined;
  const security_margin_percent = Number(shippingConfig["security_margin_percent"] ?? 10);
  const packaging_buffer_try = Number(shippingConfig["packaging_buffer_try"] ?? 25);
  const free_shipping_max_desi = Number(shippingConfig["free_shipping_max_desi"] ?? 30);
  const desi_tiers = parseDesiTiers(shippingConfig["desi_tiers"]);
  const live_api_url = String(shippingConfig["live_api_url"] ?? "").trim();
  const live_api_key = String(shippingConfig["live_api_key"] ?? "").trim();

  return {
    provider: provider ?? DEFAULT_SHIPPING_CONFIG.provider,
    pricing_mode: normalizePricingMode(shippingConfig["pricing_mode"]),
    security_margin_percent: Number.isFinite(security_margin_percent) ? Math.max(0, Math.min(100, security_margin_percent)) : DEFAULT_SHIPPING_CONFIG.security_margin_percent,
    packaging_buffer_try: Number.isFinite(packaging_buffer_try) ? Math.max(0, packaging_buffer_try) : DEFAULT_SHIPPING_CONFIG.packaging_buffer_try,
    free_shipping_max_desi: Number.isFinite(free_shipping_max_desi) ? Math.max(0, free_shipping_max_desi) : DEFAULT_SHIPPING_CONFIG.free_shipping_max_desi,
    desi_tiers: desi_tiers.length > 0 ? desi_tiers : [...DEFAULT_DESI_TIERS],
    ...(live_api_url ? { live_api_url } : {}),
    ...(live_api_key ? { live_api_key } : {}),
  };
}

/** JSON/string biçimindeki desi kademelerini güvenli şekilde normalize eder. */
export function parseDesiTiers(raw: unknown): DesiTier[] {
  if (!Array.isArray(raw)) return [];
  const tiers: DesiTier[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const minRaw = row["min_desi"];
    const priceRaw = row["price"];
    if (minRaw === null || minRaw === undefined || String(minRaw).trim() === "") continue;
    if (priceRaw === null || priceRaw === undefined || String(priceRaw).trim() === "") continue;
    const min = Number(String(minRaw).replace(",", "."));
    const price = Number(String(priceRaw).replace(",", "."));
    const maxRaw = row["max_desi"];
    const max = maxRaw === null || maxRaw === undefined || String(maxRaw).trim() === "" ? null : Number(String(maxRaw).replace(",", "."));
    if (!Number.isFinite(min) || min < 0) continue;
    if (!Number.isFinite(price) || price < 0) continue;
    if (max !== null && (!Number.isFinite(max) || max < min)) continue;
    tiers.push({
      min_desi: min,
      max_desi: max,
      price: Math.round(price * 100) / 100,
    });
  }
  return tiers.sort((a, b) => a.min_desi - b.min_desi);
}