// Pure credential resolution (no I/O). The server loader lives in credentials.server.ts.
export type PaymentProvider = "iyzico" | "paytr";

export type ProviderRow = {
  merchant_id: string;
  merchant_key: string;
  merchant_salt: string;
  is_3d_required: boolean;
  is_test_mode: boolean;
};

export type ProviderCredentials = {
  merchantId: string;
  merchantKey: string;
  merchantSalt: string;
  is3dRequired: boolean;
  isTestMode: boolean;
  /** Where each secret came from, for diagnostics. Never contains values. */
  source: { merchantId: "panel" | "env" | "none"; merchantKey: "panel" | "env" | "none"; merchantSalt: "panel" | "env" | "none" };
};

type EnvMap = Record<string, string | undefined>;

/** Environment fallbacks per provider. iyzico maps API key / secret key onto merchant id / key. */
export const PROVIDER_ENV: Record<PaymentProvider, { merchantId: string; merchantKey: string; merchantSalt: string | null }> = {
  iyzico: { merchantId: "IYZICO_API_KEY", merchantKey: "IYZICO_SECRET_KEY", merchantSalt: null },
  paytr: { merchantId: "PAYTR_MERCHANT_ID", merchantKey: "PAYTR_MERCHANT_KEY", merchantSalt: "PAYTR_MERCHANT_SALT" },
};

/**
 * Panel values win; an empty panel field falls back to the environment variable.
 * Test mode comes from the panel row when it exists, otherwise from the legacy store-level flag.
 */
export function resolveProviderCredentials(
  provider: PaymentProvider,
  row: ProviderRow | null,
  env: EnvMap,
  storeTestMode: boolean,
): ProviderCredentials {
  const names = PROVIDER_ENV[provider];
  const pick = (panel: string | undefined, envName: string | null): { value: string; source: "panel" | "env" | "none" } => {
    const fromPanel = (panel ?? "").trim();
    if (fromPanel) return { value: fromPanel, source: "panel" };
    const fromEnv = envName ? (env[envName] ?? "").trim() : "";
    if (fromEnv) return { value: fromEnv, source: "env" };
    return { value: "", source: "none" };
  };
  const id = pick(row?.merchant_id, names.merchantId);
  const key = pick(row?.merchant_key, names.merchantKey);
  const salt = pick(row?.merchant_salt, names.merchantSalt);
  return {
    merchantId: id.value,
    merchantKey: key.value,
    merchantSalt: salt.value,
    is3dRequired: row ? row.is_3d_required : true,
    isTestMode: row ? row.is_test_mode : storeTestMode,
    source: { merchantId: id.source, merchantKey: key.source, merchantSalt: salt.source },
  };
}

/** Names of required secrets that are still missing. PayTR needs a salt; iyzico does not. */
export function missingCredentials(provider: PaymentProvider, c: ProviderCredentials): string[] {
  const missing: string[] = [];
  if (!c.merchantId) missing.push("merchant_id");
  if (!c.merchantKey) missing.push("merchant_key");
  if (provider === "paytr" && !c.merchantSalt) missing.push("merchant_salt");
  return missing;
}
