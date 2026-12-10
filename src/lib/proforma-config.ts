/**
 * White-label proforma teklif ayarları.
 *
 * Veritabanı şeması değiştirilmeden `store_settings.theme_config.proforma_config`
 * altında saklanır. Tüm alanlar opsiyoneldir; eksik/geçersiz değerlerde
 * güvenli varsayılanlar kullanılır.
 */
export type ProformaConfig = {
  document_title: string;
  validity_days: number;
  terms_text: string;
  stamp_image_url: string;
  show_bank_accounts: boolean;
};

export const DEFAULT_PROFORMA_CONFIG: ProformaConfig = {
  document_title: "PROFORMA TEKLİF",
  validity_days: 7,
  terms_text: "",
  stamp_image_url: "",
  show_bank_accounts: true,
};

export const PROFORMA_DEFAULT_PRIMARY_COLOR = "#262626";

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Kullanıcı 1-365 gün arasında bir geçerlilik süresi girebilir; varsayılan 7 gündür. */
export function normalizeProformaValidityDays(value: unknown): number {
  const raw = typeof value === "string" ? value.replace(",", ".") : value;
  const days = Math.floor(Number(raw));
  if (!Number.isFinite(days) || days < 1) return DEFAULT_PROFORMA_CONFIG.validity_days;
  return Math.min(365, days);
}

export function normalizeProformaConfig(raw: unknown): ProformaConfig {
  const value = record(raw);
  return {
    document_title:
      text(value["document_title"]) || DEFAULT_PROFORMA_CONFIG.document_title,
    validity_days: normalizeProformaValidityDays(value["validity_days"]),
    terms_text: text(value["terms_text"]),
    stamp_image_url: text(value["stamp_image_url"]),
    show_bank_accounts: value["show_bank_accounts"] !== false,
  };
}

/** `store_settings.theme_config` içindeki proforma ayarlarını okur. */
export function proformaConfigFromTheme(themeConfig: unknown): ProformaConfig {
  return normalizeProformaConfig(record(themeConfig)["proforma_config"]);
}

const normalizeHex = (value: string): string | null => {
  const hex = value.trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex) ? hex.toUpperCase() : null;
};

/** Aktif temanın ana rengi (`theme_config.colors.primary`). */
export function proformaPrimaryColor(themeConfig: unknown): string {
  const theme = record(themeConfig);
  const colors = record(theme["colors"]);
  return (
    normalizeHex(text(colors["primary"])) ??
    normalizeHex(text(theme["primary_color"])) ??
    PROFORMA_DEFAULT_PRIMARY_COLOR
  );
}
