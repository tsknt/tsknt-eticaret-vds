import { describe, expect, it } from "vitest";
import {
  bankAccountError,
  cleanBankAccount,
  emptyBankAccount,
  formatIban,
  isBlankBankAccount,
  isValidSwift,
  isValidTrIban,
  normalizeBankAccounts,
} from "./bank-accounts";

describe("bank accounts", () => {
  it("formats IBAN in groups of four", () => {
    expect(formatIban("tr330006100519786457841326")).toBe("TR33 0006 1005 1978 6457 8413 26");
  });
  it("accepts only TR + 24 digits", () => {
    expect(isValidTrIban("TR33 0006 1005 1978 6457 8413 26")).toBe(true);
    expect(isValidTrIban("TR33000610051978645784132")).toBe(false);
    expect(isValidTrIban("DE89370400440532013000")).toBe(false);
  });
  it("drops entries without IBAN and bad shapes", () => {
    expect(normalizeBankAccounts([{ bank_name: " Ziraat ", iban: "tr33 0006" }, { bank_name: "X" }, 5, null])).toEqual([
      {
        bank_name: "Ziraat", branch_name: "", branch_code: "", account_number: "", iban: "TR330006",
        swift_code: "", account_holder: "", currency: "TL",
      },
    ]);
    expect(normalizeBankAccounts(null)).toEqual([]);
  });
  it("maps legacy branch to branch_name and keeps detailed fields", () => {
    const [a] = normalizeBankAccounts([{
      bank_name: "Garanti", branch: "Kadıköy", branch_code: "123", account_number: "987", iban: "TR330006100519786457841326",
      swift_code: "tgbt tr2a", account_holder: "Mağaza A.Ş.", currency: "usd",
    }]);
    expect(a).toEqual({
      bank_name: "Garanti", branch_name: "Kadıköy", branch_code: "123", account_number: "987",
      iban: "TR330006100519786457841326", swift_code: "TGBTTR2A", account_holder: "Mağaza A.Ş.", currency: "USD",
    });
  });
  it("falls back to TL for unknown currencies", () => {
    const [a] = normalizeBankAccounts([{ iban: "TR330006100519786457841326", currency: "GBP" }]);
    expect(a?.currency).toBe("TL");
  });
  it("validates SWIFT codes", () => {
    expect(isValidSwift("TGBTTR2A")).toBe(true);
    expect(isValidSwift("TGBTTR2AXXX")).toBe(true);
    expect(isValidSwift("TGB")).toBe(false);
  });
  it("cleans admin input and recognizes blank rows", () => {
    const raw = { ...emptyBankAccount(), bank_name: "  Ziraat ", iban: " tr33 0006 1005 1978 6457 8413 26 ", swift_code: "ty b b tr2a" };
    expect(cleanBankAccount(raw)).toMatchObject({ bank_name: "Ziraat", iban: "TR330006100519786457841326", swift_code: "TYBBTR2A" });
    expect(isBlankBankAccount(emptyBankAccount())).toBe(true);
    expect(isBlankBankAccount({ ...emptyBankAccount(), account_number: "1" })).toBe(false);
  });
  it("reports the first problem with an account", () => {
    const base = { ...emptyBankAccount(), bank_name: "Ziraat", account_holder: "Mağaza", iban: "TR330006100519786457841326" };
    expect(bankAccountError(base)).toBeNull();
    expect(bankAccountError({ ...base, iban: "TR1" })).toMatch(/Geçersiz IBAN/);
    expect(bankAccountError({ ...base, currency: "EUR", iban: "DE89370400440532013000" })).toBeNull();
    expect(bankAccountError({ ...base, currency: "EUR", iban: "bad" })).toMatch(/Geçersiz IBAN/);
    expect(bankAccountError({ ...base, swift_code: "ZZ" })).toMatch(/SWIFT/);
    expect(bankAccountError({ ...base, account_holder: " " })).toMatch(/hesap sahibi/);
  });
});
