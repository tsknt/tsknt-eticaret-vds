export const BANK_CURRENCIES = ["TL", "USD", "EUR"] as const;
export type BankCurrency = (typeof BANK_CURRENCIES)[number];

export type BankAccount = {
  bank_name: string;
  branch_name: string;
  branch_code: string;
  account_number: string;
  iban: string;
  swift_code: string;
  account_holder: string;
  currency: BankCurrency;
};

export const CURRENCY_LABELS: Record<BankCurrency, string> = { TL: "Türk Lirası", USD: "ABD Doları", EUR: "Euro" };

export function formatIban(iban: string): string {
  return iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();
}

/** Turkish IBAN: TR + 24 digits (26 chars). */
export function isValidTrIban(iban: string): boolean {
  return /^TR\d{24}$/.test(iban.replace(/\s+/g, "").toUpperCase());
}

/** Generic IBAN shape (country code, check digits, BBAN). Used for non-TL accounts. */
export function isValidIbanShape(iban: string): boolean {
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban.replace(/\s+/g, "").toUpperCase());
}

/** SWIFT/BIC: 8 or 11 characters. */
export function isValidSwift(code: string): boolean {
  return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(code.replace(/\s+/g, "").toUpperCase());
}

/** Returns a Turkish error message for an account that cannot be shown to customers, or null when valid. */
export function bankAccountError(a: BankAccount): string | null {
  if (!a.bank_name.trim()) return "Banka adı zorunlu";
  if (!a.account_holder.trim()) return `${a.bank_name}: hesap sahibi zorunlu`;
  if (a.currency === "TL" && !isValidTrIban(a.iban)) return `Geçersiz IBAN: ${a.iban} (TR ile başlayan 26 karakter olmalı)`;
  if (a.currency !== "TL" && !isValidIbanShape(a.iban)) return `Geçersiz IBAN: ${a.iban}`;
  if (a.swift_code && !isValidSwift(a.swift_code)) return `Geçersiz SWIFT kodu: ${a.swift_code}`;
  return null;
}

const CURRENCY_SET = new Set<string>(BANK_CURRENCIES);

/** Normalizes stored JSON into typed accounts. Legacy `branch` maps to `branch_name`; missing currency defaults to TL. */
export function normalizeBankAccounts(value: unknown): BankAccount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (!v || typeof v !== "object") return [];
    const o = v as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim() : "");
    const iban = s("iban").replace(/\s+/g, "").toUpperCase();
    if (!iban) return [];
    const currency = s("currency").toUpperCase();
    return [{
      bank_name: s("bank_name"),
      branch_name: s("branch_name") || s("branch"),
      branch_code: s("branch_code"),
      account_number: s("account_number"),
      iban,
      swift_code: s("swift_code").replace(/\s+/g, "").toUpperCase(),
      account_holder: s("account_holder"),
      currency: CURRENCY_SET.has(currency) ? (currency as BankCurrency) : "TL",
    }];
  });
}

/** Trims and canonicalizes admin input before validation and storage. */
export function cleanBankAccount(a: BankAccount): BankAccount {
  return {
    bank_name: a.bank_name.trim(),
    branch_name: a.branch_name.trim(),
    branch_code: a.branch_code.trim(),
    account_number: a.account_number.trim(),
    iban: a.iban.replace(/\s+/g, "").toUpperCase(),
    swift_code: a.swift_code.replace(/\s+/g, "").toUpperCase(),
    account_holder: a.account_holder.trim(),
    currency: a.currency,
  };
}

/** A row where the admin typed nothing (the default currency does not count). */
export function isBlankBankAccount(a: BankAccount): boolean {
  return [a.bank_name, a.branch_name, a.branch_code, a.account_number, a.iban, a.swift_code, a.account_holder].every((v) => !v.trim());
}

export const emptyBankAccount = (): BankAccount => ({
  bank_name: "", branch_name: "", branch_code: "", account_number: "", iban: "",
  swift_code: "", account_holder: "", currency: "TL",
});
