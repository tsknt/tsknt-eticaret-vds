import { describe, expect, it } from "vitest";
import {
  CORPORATE_TAX_NUMBER_ERROR,
  INDIVIDUAL_TCKN_ERROR,
  invoiceValidationError,
  isValidTckn,
  isValidVkn,
} from "./invoice";

const validTckn = "10000000146";
const validVkn = "1234567890";

const corporate = {
  invoiceType: "corporate" as const,
  companyName: "Taşkent Ltd.",
  taxOffice: "Çankaya",
  taxNumber: validVkn,
};

describe("invoice rules", () => {
  it("validates the TCKN and VKN checksum algorithms", () => {
    expect(isValidTckn(validTckn)).toBe(true);
    expect(isValidTckn("11111111111")).toBe(false);
    expect(isValidTckn("12345678901")).toBe(false);
    expect(isValidVkn(validVkn)).toBe(true);
    expect(isValidVkn("1234567891")).toBe(false);
  });

  it("requires all corporate fields and a valid VKN or TCKN", () => {
    expect(invoiceValidationError(corporate)).toBeNull();
    expect(invoiceValidationError({ ...corporate, companyName: "" })).toContain("firma unvanı");
    expect(invoiceValidationError({ ...corporate, taxOffice: "" })).toContain("vergi dairesi");
    expect(invoiceValidationError({ ...corporate, taxOffice: "A" })).toContain("vergi dairesi");
    expect(invoiceValidationError({ ...corporate, taxNumber: "1234567891" })).toBe(
      CORPORATE_TAX_NUMBER_ERROR,
    );
    expect(invoiceValidationError({ ...corporate, taxNumber: "12345678901" })).toBe(
      CORPORATE_TAX_NUMBER_ERROR,
    );
  });

  it("accepts a valid 11-digit TCKN for sole proprietors but rejects test numbers", () => {
    expect(invoiceValidationError({ ...corporate, taxNumber: validTckn })).toBeNull();
    expect(invoiceValidationError({ ...corporate, taxNumber: "11111111111" })).toBe(
      CORPORATE_TAX_NUMBER_ERROR,
    );
    expect(invoiceValidationError({ ...corporate, taxNumber: "1111111111" })).toBe(
      CORPORATE_TAX_NUMBER_ERROR,
    );
    expect(invoiceValidationError({ ...corporate, taxNumber: "0000000000" })).toBe(
      CORPORATE_TAX_NUMBER_ERROR,
    );
  });

  it("requires an individual TCKN but allows the e-Arşiv 11111111111 code", () => {
    const individual = {
      invoiceType: "individual" as const,
      companyName: "",
      taxOffice: "",
      taxNumber: "",
    };
    expect(invoiceValidationError(individual)).toBe(INDIVIDUAL_TCKN_ERROR);
    expect(invoiceValidationError({ ...individual, taxNumber: validTckn })).toBeNull();
    expect(invoiceValidationError({ ...individual, taxNumber: "11111111111" })).toBeNull();
    expect(invoiceValidationError({ ...individual, taxNumber: "12345678901" })).toBe(
      INDIVIDUAL_TCKN_ERROR,
    );
    expect(invoiceValidationError({ ...individual, taxNumber: validVkn })).toBe(
      INDIVIDUAL_TCKN_ERROR,
    );
  });
});
