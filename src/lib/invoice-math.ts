import { normalizeVatRate, type VatRate } from "@/lib/product-meta";

/**
 * Fatura kesim özeti için KDV ayrıştırma yardımcıları.
 *
 * Sipariş kalemlerindeki `unit_price` KDV dahildir. Toplam sepet indirimi
 * (`campaign_discount + discount_amount`) satır brüt tutarlarına orantılı
 * dağıtılır; yuvarlama farkı son satırda denkleştirilir. Kargo %20 KDV ile
 * ayrıştırılır. Tüm tutarlar 2 ondalığa yuvarlanır.
 */

export const SHIPPING_VAT_RATE: VatRate = 20;

export type InvoiceLineInput = {
  title?: string;
  quantity: number;
  /** KDV dahil birim fiyat. */
  unit_price: number;
  /** Ürün KDV oranı: 20 | 10 | 1 | 0. */
  vat_rate: number;
};

export type InvoiceLineBreakdown = {
  title: string;
  quantity: number;
  unitPrice: number;
  vatRate: VatRate;
  /** unitPrice * quantity (KDV dahil). */
  gross: number;
  /** Satıra düşen toplam indirim. */
  discount: number;
  /** gross - discount (KDV dahil). */
  netGross: number;
  /** KDV hariç matrah. */
  netBase: number;
  vatAmount: number;
};

export type InvoiceVatGroup = {
  vatRate: VatRate;
  /** KDV hariç matrah toplamı. */
  netBase: number;
  vatAmount: number;
  /** KDV dahil toplam (indirim sonrası). */
  gross: number;
};

export type InvoiceShippingBreakdown = {
  /** KDV dahil kargo. */
  gross: number;
  vatRate: VatRate;
  netBase: number;
  vatAmount: number;
};

export type InvoiceBreakdown = {
  lines: InvoiceLineBreakdown[];
  /** KDV oranına göre matrah + KDV özeti (kargo %20 grubuna eklenir). */
  vatGroups: InvoiceVatGroup[];
  shipping: InvoiceShippingBreakdown;
  totals: {
    gross: number;
    discount: number;
    netGross: number;
    netBase: number;
    vatAmount: number;
    shipping: number;
    total: number;
  };
};

const round2 = (value: number) => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
const money = (value: number) => round2(Math.max(0, Number.isFinite(value) ? value : 0));

export function calculateInvoiceBreakdown(
  lines: readonly InvoiceLineInput[],
  totalDiscount: number,
  shipping: number,
): InvoiceBreakdown {
  const prepared = lines.map((line) => {
    const quantity = Math.max(0, Math.floor(Number(line.quantity) || 0));
    const unitPrice = money(Number(line.unit_price) || 0);
    return {
      title: line.title ?? "",
      quantity,
      unitPrice,
      vatRate: normalizeVatRate(line.vat_rate),
      gross: round2(unitPrice * quantity),
    };
  });

  const grossTotal = round2(prepared.reduce((sum, line) => sum + line.gross, 0));
  // İndirim brüt toplamı aşamaz; aksi halde negatif satırlar oluşurdu.
  const discountTotal = round2(Math.min(Math.max(0, Number(totalDiscount) || 0), grossTotal));

  let allocated = 0;
  const lineBreakdown: InvoiceLineBreakdown[] = prepared.map((line, index) => {
    let discount: number;
    if (index === prepared.length - 1) {
      // Yuvarlama farkı kalmaması için son satır kalanı alır.
      discount = round2(discountTotal - allocated);
    } else {
      const remaining = round2(Math.max(0, discountTotal - allocated));
      const proportional = grossTotal > 0 ? (line.gross / grossTotal) * discountTotal : 0;
      discount = Math.min(round2(proportional), remaining, line.gross);
      allocated = round2(allocated + discount);
    }

    const netGross = round2(line.gross - discount);
    const vatAmount = round2(netGross - netGross / (1 + line.vatRate / 100));
    const netBase = round2(netGross - vatAmount);

    return {
      title: line.title,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      vatRate: line.vatRate,
      gross: line.gross,
      discount,
      netGross,
      netBase,
      vatAmount,
    };
  });

  const shippingGross = money(Number(shipping) || 0);
  const shippingVat = round2(shippingGross - shippingGross / (1 + SHIPPING_VAT_RATE / 100));
  const shippingBase = round2(shippingGross - shippingVat);
  const shippingBreakdown: InvoiceShippingBreakdown = {
    gross: shippingGross,
    vatRate: SHIPPING_VAT_RATE,
    netBase: shippingBase,
    vatAmount: shippingVat,
  };

  const groupMap = new Map<VatRate, InvoiceVatGroup>();
  for (const line of lineBreakdown) {
    const group = groupMap.get(line.vatRate) ?? {
      vatRate: line.vatRate,
      netBase: 0,
      vatAmount: 0,
      gross: 0,
    };
    group.netBase = round2(group.netBase + line.netBase);
    group.vatAmount = round2(group.vatAmount + line.vatAmount);
    group.gross = round2(group.gross + line.netGross);
    groupMap.set(line.vatRate, group);
  }
  if (shippingGross > 0) {
    const group = groupMap.get(SHIPPING_VAT_RATE) ?? {
      vatRate: SHIPPING_VAT_RATE,
      netBase: 0,
      vatAmount: 0,
      gross: 0,
    };
    group.netBase = round2(group.netBase + shippingBase);
    group.vatAmount = round2(group.vatAmount + shippingVat);
    group.gross = round2(group.gross + shippingGross);
    groupMap.set(SHIPPING_VAT_RATE, group);
  }
  const vatGroups = [...groupMap.values()].sort((a, b) => a.vatRate - b.vatRate);

  const netGrossTotal = round2(lineBreakdown.reduce((sum, line) => sum + line.netGross, 0));
  const netBaseTotal = round2(vatGroups.reduce((sum, group) => sum + group.netBase, 0));
  const vatTotal = round2(vatGroups.reduce((sum, group) => sum + group.vatAmount, 0));

  return {
    lines: lineBreakdown,
    vatGroups,
    shipping: shippingBreakdown,
    totals: {
      gross: grossTotal,
      discount: discountTotal,
      netGross: netGrossTotal,
      netBase: netBaseTotal,
      vatAmount: vatTotal,
      shipping: shippingGross,
      total: round2(netBaseTotal + vatTotal),
    },
  };
}
