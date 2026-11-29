import { describe, expect, it } from "vitest";
import { iyzicoAuth, paytrCallbackHash, paytrOid, paytrToken, safeEqual, toKurus } from "./signing";

describe("payment signing", () => {
  it("converts lira to kuruş", () => { expect(toKurus(135.9)).toBe(13590); expect(toKurus(0.1 + 0.2)).toBe(30); });
  it("makes alphanumeric PayTR order ids", () => expect(paytrOid("SP-261120-06f997")).toBe("SP26112006f997"));
  it("builds an IYZWSv2 header carrying the api key", async () => {
    const h = await iyzicoAuth("key1", "sec", "/p", "{}", "r1");
    expect(h.startsWith("IYZWSv2 ")).toBe(true);
    const decoded = atob(h.slice(8));
    expect(decoded).toMatch(/^apiKey:key1&randomKey:r1&signature:[0-9a-f]{64}$/);
  });
  it("PayTR callback hash verifies only the same payload", async () => {
    const a = await paytrCallbackHash("SP1", "success", "13590", "k", "s");
    expect(safeEqual(a, await paytrCallbackHash("SP1", "success", "13590", "k", "s"))).toBe(true);
    expect(safeEqual(a, await paytrCallbackHash("SP1", "success", "99999", "k", "s"))).toBe(false);
  });
  it("PayTR token changes with amount", async () => {
    const base = { merchantId: "1", userIp: "1.1.1.1", merchantOid: "A", email: "a@b.c", paymentAmount: 100, userBasket: "x", noInstallment: 0, maxInstallment: 0, currency: "TL", testMode: 1 };
    expect(await paytrToken(base, "k", "s")).not.toBe(await paytrToken({ ...base, paymentAmount: 101 }, "k", "s"));
  });
});
