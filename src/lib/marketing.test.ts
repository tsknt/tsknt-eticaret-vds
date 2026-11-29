import { describe, expect, it } from "vitest";
import { normalizeGa4MeasurementId, normalizeMetaPixelId } from "./marketing";

describe("pazarlama kimlikleri", () => {
  it("GA4 kimliğini kabul eder ve normalize eder", () => {
    expect(normalizeGa4MeasurementId(" g-ab12cd89ef ")).toBe("G-AB12CD89EF");
  });

  it("GA4 alanına kod veya başka servis kimliği enjekte edilemez", () => {
    expect(normalizeGa4MeasurementId("G-ABC;alert(1)")).toBe("");
    expect(normalizeGa4MeasurementId("123456789")).toBe("");
    expect(normalizeGa4MeasurementId("")).toBe("");
  });

  it("Meta Pixel yalnız sayısal kimlik kabul eder", () => {
    expect(normalizeMetaPixelId(" 123456789012345 ")).toBe("123456789012345");
    expect(normalizeMetaPixelId("1234")).toBe("");
    expect(normalizeMetaPixelId("12345<script>")).toBe("");
  });
});
