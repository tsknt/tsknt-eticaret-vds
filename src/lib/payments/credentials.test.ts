import { describe, expect, it } from "vitest";
import { missingCredentials, resolveProviderCredentials, type ProviderRow } from "./credentials";

const panel: ProviderRow = {
  merchant_id: "P-ID", merchant_key: "P-KEY", merchant_salt: "P-SALT", is_3d_required: false, is_test_mode: false,
};
const env = { PAYTR_MERCHANT_ID: "E-ID", PAYTR_MERCHANT_KEY: "E-KEY", PAYTR_MERCHANT_SALT: "E-SALT", IYZICO_API_KEY: "I-API", IYZICO_SECRET_KEY: "I-SECRET" };

describe("payment credentials", () => {
  it("prefers panel values over environment variables", () => {
    const c = resolveProviderCredentials("paytr", panel, env, true);
    expect(c).toMatchObject({ merchantId: "P-ID", merchantKey: "P-KEY", merchantSalt: "P-SALT", is3dRequired: false, isTestMode: false });
    expect(c.source).toEqual({ merchantId: "panel", merchantKey: "panel", merchantSalt: "panel" });
  });

  it("falls back per field when the panel field is empty", () => {
    const c = resolveProviderCredentials("paytr", { ...panel, merchant_key: "  ", merchant_salt: "" }, env, true);
    expect(c.merchantId).toBe("P-ID");
    expect(c.merchantKey).toBe("E-KEY");
    expect(c.merchantSalt).toBe("E-SALT");
    expect(c.source.merchantKey).toBe("env");
  });

  it("uses environment only when no panel row exists, with the legacy store test flag", () => {
    const c = resolveProviderCredentials("paytr", null, env, false);
    expect(c).toMatchObject({ merchantId: "E-ID", merchantKey: "E-KEY", merchantSalt: "E-SALT", is3dRequired: true, isTestMode: false });
  });

  it("maps iyzico API key and secret onto merchant id and key, without salt", () => {
    const c = resolveProviderCredentials("iyzico", null, env, true);
    expect(c.merchantId).toBe("I-API");
    expect(c.merchantKey).toBe("I-SECRET");
    expect(c.merchantSalt).toBe("");
    expect(missingCredentials("iyzico", c)).toEqual([]);
  });

  it("reports missing secrets per provider", () => {
    const none = resolveProviderCredentials("paytr", null, {}, true);
    expect(missingCredentials("paytr", none)).toEqual(["merchant_id", "merchant_key", "merchant_salt"]);
    expect(missingCredentials("paytr", resolveProviderCredentials("paytr", panel, {}, true))).toEqual([]);
  });

  it("never reports a source for an empty value", () => {
    const c = resolveProviderCredentials("iyzico", null, {}, true);
    expect(c.source.merchantId).toBe("none");
  });
});
