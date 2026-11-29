export type InvoiceType = "individual" | "corporate";

export type InvoiceDetails = {
  invoiceType: InvoiceType;
  companyName: string;
  taxOffice: string;
  taxNumber: string;
};

export const digitsOnly = (value: string) => value.replace(/\D/g, "");

/** True when every digit is the same (e.g. 11111111111, 0000000000). */
export function isRepeatedDigits(value: string): boolean {
  return /^(\d)\1+$/.test(value);
}

/** Standard 11-digit Turkish ID (TCKN) checksum algorithm. */
export function isValidTckn(value: string): boolean {
  const tckn = digitsOnly(value);
  if (!/^[1-9]\d{10}$/.test(tckn)) return false;
  const d = tckn.split("").map(Number);
  const oddSum = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const evenSum = d[1]! + d[3]! + d[5]! + d[7]!;
  const tenth = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  if (tenth !== d[9]) return false;
  const eleventh = d.slice(0, 10).reduce((sum, n) => sum + n, 0) % 10;
  return eleventh === d[10];
}

/** Standard 10-digit Turkish tax number (VKN) checksum algorithm. */
export function isValidVkn(value: string): boolean {
  const vkn = digitsOnly(value);
  if (!/^\d{10}$/.test(vkn)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const tmp = (Number(vkn[i]) + (9 - i)) % 10;
    if (tmp === 0) continue;
    let result = (tmp * 2 ** (9 - i)) % 9;
    if (result === 0) result = 9;
    sum += result;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(vkn[9]);
}

export const INDIVIDUAL_TCKN_ERROR =
  "Geçerli bir 11 haneli T.C. Kimlik Numarası giriniz (veya 11111111111 kullanınız).";

export const CORPORATE_TAX_NUMBER_ERROR =
  "Kurumsal siparişlerde geçerli bir Vergi Numarası (10 hane) veya Şahıs Şirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.";

/** Returns a Turkish validation message, or null when the invoice details are valid. */
export function invoiceValidationError(details: InvoiceDetails): string | null {
  const taxNumber = digitsOnly(details.taxNumber);

  if (details.invoiceType === "corporate") {
    if (!details.companyName.trim()) return "Kurumsal fatura için firma unvanı zorunludur.";
    if (details.taxOffice.trim().length < 2) {
      return "Kurumsal fatura için vergi dairesi zorunludur (en az 2 karakter).";
    }
    if (!taxNumber) return CORPORATE_TAX_NUMBER_ERROR;
    if (isRepeatedDigits(taxNumber)) return CORPORATE_TAX_NUMBER_ERROR;
    if (taxNumber.length === 10 && isValidVkn(taxNumber)) return null;
    if (taxNumber.length === 11 && isValidTckn(taxNumber)) return null;
    return CORPORATE_TAX_NUMBER_ERROR;
  }

  if (!taxNumber) return INDIVIDUAL_TCKN_ERROR;
  if (taxNumber === "11111111111") return null;
  if (!isValidTckn(taxNumber)) return INDIVIDUAL_TCKN_ERROR;
  return null;
}
