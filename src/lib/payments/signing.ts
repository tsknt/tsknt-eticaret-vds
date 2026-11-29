// Pure Web Crypto helpers (run on Workers and in tests). No secrets live here.
const enc = new TextEncoder();

async function hmac(key: string, msg: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
export const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const utf8B64 = (s: string) => toB64(enc.encode(s));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Constant-time string compare. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** iyzico IYZWSv2 Authorization header for a JSON body on uriPath. */
export async function iyzicoAuth(apiKey: string, secret: string, uriPath: string, body: string, randomKey: string) {
  const signature = toHex(await hmac(secret, randomKey + uriPath + body));
  return "IYZWSv2 " + utf8B64(`apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`);
}

export type PaytrTokenInput = {
  merchantId: string; userIp: string; merchantOid: string; email: string; paymentAmount: number;
  userBasket: string; noInstallment: number; maxInstallment: number; currency: string; testMode: number;
};
/** paytr_token for the iFrame get-token call. */
export async function paytrToken(i: PaytrTokenInput, key: string, salt: string) {
  const s = `${i.merchantId}${i.userIp}${i.merchantOid}${i.email}${i.paymentAmount}${i.userBasket}${i.noInstallment}${i.maxInstallment}${i.currency}${i.testMode}`;
  return toB64(await hmac(key, s + salt));
}
/** Expected hash of a PayTR notification POST. */
export async function paytrCallbackHash(merchantOid: string, status: string, totalAmount: string, key: string, salt: string) {
  return toB64(await hmac(key, merchantOid + salt + status + totalAmount));
}

/** PayTR needs an alphanumeric merchant_oid. */
export const paytrOid = (orderNumber: string) => orderNumber.replace(/[^A-Za-z0-9]/g, "");
/** Lira amount -> kuruş integer. */
export const toKurus = (tl: number) => Math.round(tl * 100);
