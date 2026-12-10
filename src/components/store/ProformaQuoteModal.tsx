import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgePercent, Copy, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getAdminStatus } from "@/lib/admin-auth";
import { normalizeBankAccounts, formatIban, type BankAccount } from "@/lib/bank-accounts";
import { cartSubtotal, type CartLine } from "@/lib/cart-math";
import { formatTRY } from "@/lib/format";
import { normalizeHomepage } from "@/lib/homepage";
import {
  calculateInvoiceBreakdown,
  type InvoiceBreakdown,
} from "@/lib/invoice-math";
import { vatRateFromSpecifications } from "@/lib/product-meta";
import {
  proformaConfigFromTheme,
  proformaPrimaryColor,
  type ProformaConfig,
} from "@/lib/proforma-config";
import {
  calculateShippingCost,
  extractShippingConfig,
} from "@/lib/shipping-calculator";
import { productsQuery, useStoreSettings, type StoreProduct, type StoreVariant } from "@/lib/store-data";
import type { PublicStoreSettings } from "@/lib/store-data";

const PRINT_ROOT_ID = "proforma-quote-print-root";
const EMPTY_PRODUCTS: StoreProduct[] = [];

type ProformaCustomerDefaults = {
  companyName?: string;
  taxOffice?: string;
  taxNumber?: string;
  contactName?: string;
  contact?: string;
};

type ProformaQuoteModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: CartLine[];
  /** Sepet ara toplamı (indirim öncesi, KDV dahil). */
  subtotal?: number;
  /** Sepet kampanya / kupon indirimi toplamı. */
  totalDiscount?: number;
  /** Ödeme ekranında hesaplanmış kargo tutarı. Verilmezse modal kendisi hesaplar. */
  shipping?: number;
  /** Opsiyonel teslimat il / ilçe (canlı kargo API'si için). */
  city?: string;
  district?: string;
  initialCustomer?: ProformaCustomerDefaults;
};

type CustomerForm = {
  companyName: string;
  taxOffice: string;
  taxNumber: string;
  contactName: string;
  contact: string;
  note: string;
  validityDays: string;
};

type ExtraDiscountType = "percent" | "amount";

type SellerInfo = {
  storeName: string;
  address: string;
  phone: string;
  email: string;
  taxOffice: string;
  taxNumber: string;
  logoUrl: string | null;
};

type QuoteRow = {
  title: string;
  sku: string;
  variantLabel: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  lineTotal: number;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Mağaza ayarlarındaki opsiyonel vergi alanlarını (homepage_config / theme_config) okur. */
function readSellerTax(settings: PublicStoreSettings | null | undefined): {
  taxOffice: string;
  taxNumber: string;
} {
  const theme = asRecord(settings?.theme_config);
  const homepage = asRecord(settings?.homepage_config);
  const company = asRecord(theme["company_info"] ?? theme["company"]);

  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = asText(homepage[key]) || asText(theme[key]) || asText(company[key]);
      if (value) return value;
    }
    return "";
  };

  return {
    taxOffice: pick("company_tax_office", "tax_office", "vergi_dairesi"),
    taxNumber: pick("company_tax_number", "tax_number", "vergi_no", "vkn"),
  };
}

/** Teklif numarası üretir: PRF-2026-0001 biçiminde, cihaz başına artan sıra. */
function nextQuoteNumber(): string {
  const year = new Date().getFullYear();
  if (typeof window === "undefined") return `PRF-${year}-0001`;
  const key = `proforma_quote_seq_${year}`;
  const current = Number(window.localStorage.getItem(key) ?? "0");
  const seq = Number.isFinite(current) && current > 0 ? Math.floor(current) + 1 : 1;
  try {
    window.localStorage.setItem(key, String(seq));
  } catch {
    // Depolama kapalıysa teklif numarası yine de üretilir.
  }
  return `PRF-${year}-${String(seq % 10000).padStart(4, "0")}`;
}

const formatDate = (date: Date) =>
  date.toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });

const round2 = (value: number) => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;

export function ProformaQuoteModal({
  open,
  onOpenChange,
  lines,
  subtotal,
  totalDiscount = 0,
  shipping,
  city = "",
  district = "",
  initialCustomer,
}: ProformaQuoteModalProps) {
  const { data: settings } = useStoreSettings();
  const { data: productsData, isLoading: productsLoading } = useQuery({
    ...productsQuery,
    enabled: open,
  });
  const allProducts = productsData ?? EMPTY_PRODUCTS;

  const productMap = useMemo(
    () => new Map<string, StoreProduct>(allProducts.map((product) => [product.id, product] as const)),
    [allProducts],
  );
  const variantMap = useMemo(() => {
    const map = new Map<string, StoreVariant>();
    for (const product of allProducts) {
      for (const variant of product.variants) map.set(variant.id, variant);
    }
    return map;
  }, [allProducts]);

  const proformaConfig = useMemo(
    () => proformaConfigFromTheme(settings?.theme_config),
    [settings?.theme_config],
  );
  const primaryColor = useMemo(
    () => proformaPrimaryColor(settings?.theme_config),
    [settings?.theme_config],
  );

  const pricedSubtotal = subtotal ?? cartSubtotal(lines);
  const [quoteNumber, setQuoteNumber] = useState("");
  const [form, setForm] = useState<CustomerForm>({
    companyName: "",
    taxOffice: "",
    taxNumber: "",
    contactName: "",
    contact: "",
    note: "",
    validityDays: "7",
  });
  const [isAdmin, setIsAdmin] = useState(false);
  const [discountType, setDiscountType] = useState<ExtraDiscountType>("percent");
  const [discountInput, setDiscountInput] = useState("");
  const [calculatedShipping, setCalculatedShipping] = useState<number | null>(null);
  const [shippingPending, setShippingPending] = useState(false);

  const previousOpen = useRef(false);

  useEffect(() => {
    if (open && !previousOpen.current) {
      setForm({
        companyName: initialCustomer?.companyName ?? "",
        taxOffice: initialCustomer?.taxOffice ?? "",
        taxNumber: initialCustomer?.taxNumber ?? "",
        contactName: initialCustomer?.contactName ?? "",
        contact: initialCustomer?.contact ?? "",
        note: "",
        validityDays: String(proformaConfig.validity_days),
      });
      setDiscountType("percent");
      setDiscountInput("");
      setQuoteNumber(nextQuoteNumber());
    }
    previousOpen.current = open;
  }, [open, initialCustomer, proformaConfig.validity_days]);

  // Yönetici oturumunda ekstra teklif iskontosu alanı gösterilir.
  useEffect(() => {
    if (!open) {
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    void getAdminStatus()
      .then((status) => {
        if (!cancelled) setIsAdmin(status.isAdmin);
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Ödeme ekranından kargo verilmediyse desi tabanlı hesaplamayı modal içinde yap.
  useEffect(() => {
    if (!open || shipping != null) {
      setShippingPending(false);
      return;
    }
    if (!settings || lines.length === 0) {
      setCalculatedShipping(null);
      setShippingPending(false);
      return;
    }
    if (productsLoading) {
      // Desi hesabı ürün ölçülerine dayanır; ürünler yüklenene kadar bekle.
      setCalculatedShipping(null);
      setShippingPending(true);
      return;
    }

    let cancelled = false;
    setCalculatedShipping(null);
    setShippingPending(true);
    void calculateShippingCost({
      lines,
      subtotal: pricedSubtotal,
      freeShippingThreshold: Number(settings.free_shipping_threshold ?? 0),
      fixedShippingFee: Number(settings.shipping_fee ?? 79.9),
      shippingConfig: extractShippingConfig(settings.theme_config),
      city,
      district,
      getProduct: (productId) => productMap.get(productId),
      getVariant: (variantId) => variantMap.get(variantId),
    })
      .then((result) => {
        if (!cancelled) setCalculatedShipping(result.shipping_cost);
      })
      .catch((error) => {
        console.error(
          "[proforma] kargo hesaplanamadı:",
          error instanceof Error ? error.message : String(error),
        );
        if (!cancelled) setCalculatedShipping(null);
      })
      .finally(() => {
        if (!cancelled) setShippingPending(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, shipping, settings, lines, pricedSubtotal, city, district, productMap, variantMap, productsLoading]);

  const fallbackShipping =
    settings && pricedSubtotal >= Number(settings.free_shipping_threshold ?? 0)
      ? 0
      : Number(settings.shipping_fee ?? 0);

  const effectiveShipping = shipping ?? calculatedShipping ?? fallbackShipping;
  const waitingForShipping = shipping == null && shippingPending;

  const lineInputs = useMemo(
    () =>
      lines.map((line) => ({
        title: line.title,
        quantity: line.quantity,
        unit_price: line.price,
        vat_rate: vatRateFromSpecifications(productMap.get(line.productId)?.specifications),
      })),
    [lines, productMap],
  );

  const baseBreakdown = useMemo(
    () => calculateInvoiceBreakdown(lineInputs, totalDiscount, effectiveShipping),
    [lineInputs, totalDiscount, effectiveShipping],
  );

  const discountBase = Math.max(0, baseBreakdown.totals.gross - baseBreakdown.totals.discount);
  const parsedDiscount = Number(String(discountInput).replace(",", "."));
  const extraDiscountAmount =
    isAdmin && Number.isFinite(parsedDiscount) && parsedDiscount > 0
      ? discountType === "percent"
        ? round2(discountBase * (Math.min(100, parsedDiscount) / 100))
        : Math.min(round2(parsedDiscount), discountBase)
      : 0;
  const discountWithExtra = round2(totalDiscount + extraDiscountAmount);

  const breakdown = useMemo(
    () => calculateInvoiceBreakdown(lineInputs, discountWithExtra, effectiveShipping),
    [lineInputs, discountWithExtra, effectiveShipping],
  );

  const rows = useMemo<QuoteRow[]>(
    () =>
      breakdown.lines.map((line, index) => {
        const cartLine = lines[index];
        const product = cartLine ? productMap.get(cartLine.productId) : undefined;
        const variant = cartLine?.variantId ? variantMap.get(cartLine.variantId) : undefined;
        const variantLabel =
          cartLine?.variantLabel ??
          [cartLine?.colorName, cartLine?.size].filter(Boolean).join(" / ");
        return {
          title: line.title || cartLine?.title || "",
          sku: variant?.sku?.trim() || product?.sku?.trim() || "",
          variantLabel: variantLabel ?? "",
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          vatRate: line.vatRate,
          lineTotal: line.netGross,
        };
      }),
    [breakdown.lines, lines, productMap, variantMap],
  );

  const seller = useMemo<SellerInfo>(() => {
    const homepage = normalizeHomepage(settings?.homepage_config);
    const tax = readSellerTax(settings);
    return {
      storeName: settings?.store_name?.trim() || "Mağaza",
      address: homepage.company_address?.trim() || settings?.sender_address?.trim() || "",
      phone: settings?.contact_phone?.trim() || "",
      email: settings?.contact_email?.trim() || "",
      taxOffice: tax.taxOffice,
      taxNumber: tax.taxNumber,
      logoUrl: settings?.logo_url ?? null,
    };
  }, [settings]);

  const bankAccounts = useMemo<BankAccount[]>(
    () => normalizeBankAccounts(settings?.bank_accounts),
    [settings?.bank_accounts],
  );

  const validityDays = Math.min(365, Math.max(1, Math.floor(Number(form.validityDays) || 7)));
  const quoteDate = new Date();
  const validUntil = new Date(quoteDate);
  validUntil.setDate(validUntil.getDate() + validityDays);

  const documentData = {
    quoteNumber,
    quoteDate,
    validUntil,
    validityDays,
    seller,
    customer: form,
    rows,
    breakdown,
    shipping: effectiveShipping,
    bankAccounts,
    config: proformaConfig,
    primaryColor,
    couponDiscount: Math.min(totalDiscount, breakdown.totals.discount),
    extraDiscount: extraDiscountAmount,
  };

  const copyText = buildQuoteText(documentData);

  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(copyText);
      toast.success("Teklif metni panoya kopyalandı");
    } catch {
      toast.error("Teklif metni kopyalanamadı");
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" style={{ color: primaryColor }} /> {proformaConfig.document_title}
            </DialogTitle>
            <DialogDescription>
              Teklif numarası <b className="text-foreground">{quoteNumber || "oluşturuluyor…"}</b> ·
              Teklif tarihi: {formatDate(quoteDate)}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Firma bilgileri (opsiyonel)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Firma Unvanı" htmlFor="proforma-company">
                  <Input
                    id="proforma-company"
                    value={form.companyName}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, companyName: event.target.value }))
                    }
                    placeholder="Örn. ABC Ticaret A.Ş."
                    className="h-11 rounded-none"
                  />
                </Field>
                <Field label="Yetkili Ad Soyad" htmlFor="proforma-contact-name">
                  <Input
                    id="proforma-contact-name"
                    value={form.contactName}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, contactName: event.target.value }))
                    }
                    placeholder="Ad Soyad"
                    className="h-11 rounded-none"
                  />
                </Field>
                <Field label="Vergi Dairesi" htmlFor="proforma-tax-office">
                  <Input
                    id="proforma-tax-office"
                    value={form.taxOffice}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, taxOffice: event.target.value }))
                    }
                    placeholder="Vergi dairesi"
                    className="h-11 rounded-none"
                  />
                </Field>
                <Field label="Vergi No / TCKN" htmlFor="proforma-tax-number">
                  <Input
                    id="proforma-tax-number"
                    inputMode="numeric"
                    maxLength={11}
                    value={form.taxNumber}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        taxNumber: event.target.value.replace(/\D/g, "").slice(0, 11),
                      }))
                    }
                    placeholder="VKN veya TCKN"
                    className="h-11 rounded-none"
                  />
                </Field>
                <Field label="E-posta / Telefon" htmlFor="proforma-contact">
                  <Input
                    id="proforma-contact"
                    value={form.contact}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, contact: event.target.value }))
                    }
                    placeholder="ornek@firma.com / 05xx xxx xx xx"
                    className="h-11 rounded-none"
                  />
                </Field>
                <Field label="Teklif Geçerlilik Süresi (gün)" htmlFor="proforma-validity">
                  <Input
                    id="proforma-validity"
                    type="number"
                    min={1}
                    max={365}
                    value={form.validityDays}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, validityDays: event.target.value }))
                    }
                    className="h-11 rounded-none"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Teklif Notu / Özel Fiyat Talebi" htmlFor="proforma-note">
                    <Textarea
                      id="proforma-note"
                      rows={3}
                      value={form.note}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, note: event.target.value }))
                      }
                      placeholder="Adet, teslimat veya özel fiyat beklentilerinizi yazabilirsiniz."
                    />
                  </Field>
                </div>
              </div>

              {isAdmin && (
                <div className="space-y-3 border border-dashed p-3">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <BadgePercent className="h-4 w-4" /> Ekstra Teklif İskontosu (yalnızca yönetici)
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-28">
                      <Field label="Tür" htmlFor="proforma-discount-type">
                        <Select
                          value={discountType}
                          onValueChange={(value) => setDiscountType(value as ExtraDiscountType)}
                        >
                          <SelectTrigger id="proforma-discount-type" className="h-11 rounded-none">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="percent">Yüzde (%)</SelectItem>
                            <SelectItem value="amount">Tutar (₺)</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                    <div className="w-36">
                      <Field label="Değer" htmlFor="proforma-discount-value">
                        <Input
                          id="proforma-discount-value"
                          inputMode="decimal"
                          value={discountInput}
                          onChange={(event) => setDiscountInput(event.target.value)}
                          placeholder={discountType === "percent" ? "0" : "0,00"}
                          className="h-11 rounded-none"
                        />
                      </Field>
                    </div>
                    <p className="pb-3 text-xs text-muted-foreground">
                      Uygulanan iskonto:{" "}
                      <b className="text-foreground">{formatTRY(extraDiscountAmount)}</b>
                    </p>
                  </div>
                </div>
              )}
            </div>

            <aside
              className="space-y-3 border bg-stone p-4 text-sm"
              style={{ borderTopColor: primaryColor, borderTopWidth: 3 }}
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Teklif özeti
              </p>
              <div className="flex justify-between gap-3">
                <span>Ara toplam</span>
                <span>{formatTRY(breakdown.totals.gross)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between gap-3 text-sale">
                  <span>Sepet / kupon indirimi</span>
                  <span>−{formatTRY(Math.min(totalDiscount, breakdown.totals.discount))}</span>
                </div>
              )}
              {extraDiscountAmount > 0 && (
                <div className="flex justify-between gap-3 text-sale">
                  <span>Ekstra teklif iskontosu</span>
                  <span>−{formatTRY(extraDiscountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span>Kargo</span>
                <span>
                  {waitingForShipping
                    ? "Hesaplanıyor…"
                    : effectiveShipping === 0
                      ? "Ücretsiz"
                      : formatTRY(effectiveShipping)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <span>Genel toplam</span>
                <span>{formatTRY(breakdown.totals.total)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>KDV hariç toplam</span>
                <span>{formatTRY(breakdown.totals.netBase)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>KDV toplamı</span>
                <span>{formatTRY(breakdown.totals.vatAmount)}</span>
              </div>
              <p className="text-[11px] leading-4 text-muted-foreground">
                Geçerlilik: {validityDays} gün · {formatDate(validUntil)}
              </p>
              {proformaConfig.show_bank_accounts && bankAccounts.length > 0 && (
                <div className="space-y-1 border-t pt-2 text-[11px] text-muted-foreground">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Banka / IBAN
                  </p>
                  {bankAccounts.map((account) => (
                    <p key={account.iban} className="break-all">
                      {account.bank_name || "Banka"} · {formatIban(account.iban)}
                    </p>
                  ))}
                </div>
              )}
            </aside>
          </div>

          <QuoteItemsTable rows={rows} breakdown={breakdown} />

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={copyToClipboard}
              disabled={waitingForShipping}
              className="rounded-none uppercase tracking-wider"
            >
              <Copy className="h-4 w-4" /> Teklif Metnini Kopyala (WhatsApp / E-posta)
            </Button>
            <Button
              type="button"
              onClick={() => window.print()}
              disabled={waitingForShipping}
              className="rounded-none uppercase tracking-wider"
            >
              <Printer className="h-4 w-4" /> PDF İndir / Yazdır
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div id={PRINT_ROOT_ID} className="hidden bg-white print:block">
            <style>{`@page { size: A4; margin: 12mm; } @media print { body > *:not(#${PRINT_ROOT_ID}) { display: none !important; } #${PRINT_ROOT_ID} { display: block !important; position: static !important; background: #fff !important; } #${PRINT_ROOT_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
            <ProformaDocument {...documentData} />
          </div>,
          document.body,
        )}
    </>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function QuoteItemsTable({ rows, breakdown }: { rows: QuoteRow[]; breakdown: InvoiceBreakdown }) {
  return (
    <div className="overflow-x-auto border">
      <table className="w-full min-w-[560px] border-collapse text-left text-sm">
        <thead className="bg-stone text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="p-3 font-semibold">Ürün</th>
            <th className="p-3 font-semibold">SKU</th>
            <th className="p-3 text-right font-semibold">Adet</th>
            <th className="p-3 text-right font-semibold">Birim Fiyat</th>
            <th className="p-3 text-right font-semibold">KDV</th>
            <th className="p-3 text-right font-semibold">Satır Toplamı</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.sku}-${index}`} className="border-t align-top">
              <td className="p-3">
                <p className="font-medium">{row.title}</p>
                {row.variantLabel && (
                  <p className="text-xs text-muted-foreground">{row.variantLabel}</p>
                )}
              </td>
              <td className="p-3 text-xs text-muted-foreground">{row.sku || "—"}</td>
              <td className="p-3 text-right">{row.quantity}</td>
              <td className="p-3 text-right">{formatTRY(row.unitPrice)}</td>
              <td className="p-3 text-right">%{row.vatRate}</td>
              <td className="p-3 text-right font-medium">{formatTRY(row.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-1 border-t bg-stone/60 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <span>Ara toplam</span>
          <span>{formatTRY(breakdown.totals.gross)}</span>
        </div>
        {breakdown.totals.discount > 0 && (
          <div className="flex justify-between gap-3 text-sale">
            <span>İndirim (satırlara yansıtıldı)</span>
            <span>−{formatTRY(breakdown.totals.discount)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <span>Kargo</span>
          <span>{breakdown.shipping.gross === 0 ? "Ücretsiz" : formatTRY(breakdown.shipping.gross)}</span>
        </div>
        <div className="flex justify-between gap-3 border-t pt-1 text-base font-semibold">
          <span>Genel toplam</span>
          <span>{formatTRY(breakdown.totals.total)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">KDV dökümü:</span>
        {breakdown.vatGroups.map((group) => (
          <span key={group.vatRate}>
            %{group.vatRate} · Matrah {formatTRY(group.netBase)} · KDV {formatTRY(group.vatAmount)}
          </span>
        ))}
      </div>
    </div>
  );
}

type ProformaDocumentData = {
  quoteNumber: string;
  quoteDate: Date;
  validUntil: Date;
  validityDays: number;
  seller: SellerInfo;
  customer: CustomerForm;
  rows: QuoteRow[];
  breakdown: InvoiceBreakdown;
  shipping: number;
  bankAccounts: BankAccount[];
  config: ProformaConfig;
  primaryColor: string;
  couponDiscount: number;
  extraDiscount: number;
};

function ProformaDocument({
  quoteNumber,
  quoteDate,
  validUntil,
  validityDays,
  seller,
  customer,
  rows,
  breakdown,
  bankAccounts,
  config,
  primaryColor,
  couponDiscount,
  extraDiscount,
}: ProformaDocumentData) {
  const customerTitle = customer.companyName.trim() || customer.contactName.trim() || "Müşteri";

  return (
    <article
      className="bg-white text-[12px] leading-5 text-black"
      style={{ fontFamily: "Arial, Helvetica, sans-serif", minHeight: "250mm", padding: "4mm" }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 24,
          borderBottom: `2px solid ${primaryColor}`,
          paddingBottom: 16,
        }}
      >
        <div style={{ minWidth: 0 }}>
          {seller.logoUrl ? (
            <img
              src={seller.logoUrl}
              alt={seller.storeName}
              style={{ maxHeight: 52, maxWidth: 220, objectFit: "contain", marginBottom: 8 }}
            />
          ) : null}
          <p style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{seller.storeName}</p>
          {seller.address && <p style={{ margin: "4px 0 0", whiteSpace: "pre-line" }}>{seller.address}</p>}
          <p style={{ margin: "4px 0 0" }}>
            {seller.phone && <span>Tel: {seller.phone}</span>}
            {seller.phone && seller.email && <span> · </span>}
            {seller.email && <span>E-posta: {seller.email}</span>}
          </p>
          {(seller.taxOffice || seller.taxNumber) && (
            <p style={{ margin: "4px 0 0" }}>
              {seller.taxOffice && <span>Vergi Dairesi: {seller.taxOffice}</span>}
              {seller.taxOffice && seller.taxNumber && <span> · </span>}
              {seller.taxNumber && <span>Vergi No: {seller.taxNumber}</span>}
            </p>
          )}
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <p style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1, margin: 0, color: primaryColor }}>{config.document_title}</p>
          <p style={{ margin: "8px 0 0" }}>
            <b>Teklif No:</b> {quoteNumber || "—"}
          </p>
          <p style={{ margin: "2px 0 0" }}>
            <b>Tarih:</b> {formatDate(quoteDate)}
          </p>
          <p style={{ margin: "2px 0 0" }}>
            <b>Geçerlilik:</b> {formatDate(validUntil)} ({validityDays} gün)
          </p>
        </div>
      </header>

      <section style={{ display: "flex", gap: 24, marginTop: 18 }}>
        <div style={{ flex: 1, border: "1px solid #d4d4d4", padding: 12 }}>
          <p style={{ fontWeight: 700, margin: 0, marginBottom: 6 }}>Sayın</p>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>{customerTitle}</p>
          {customer.companyName.trim() && customer.contactName.trim() && (
            <p style={{ margin: "3px 0 0" }}>Yetkili: {customer.contactName}</p>
          )}
          {(customer.taxOffice || customer.taxNumber) && (
            <p style={{ margin: "3px 0 0" }}>
              {customer.taxOffice && <span>Vergi Dairesi: {customer.taxOffice}</span>}
              {customer.taxOffice && customer.taxNumber && <span> · </span>}
              {customer.taxNumber && <span>VKN / TCKN: {customer.taxNumber}</span>}
            </p>
          )}
          {customer.contact.trim() && <p style={{ margin: "3px 0 0" }}>{customer.contact}</p>}
          {customer.note.trim() && (
            <p style={{ margin: "6px 0 0", whiteSpace: "pre-line" }}>
              <b>Not:</b> {customer.note.trim()}
            </p>
          )}
        </div>
        <div style={{ flex: 1, border: "1px solid #d4d4d4", padding: 12 }}>
          <p style={{ fontWeight: 700, margin: 0, marginBottom: 6 }}>Teklif Bilgileri</p>
          <p style={{ margin: 0 }}>Para birimi: TL</p>
          <p style={{ margin: "3px 0 0" }}>Kargo: {breakdown.shipping.gross === 0 ? "Ücretsiz" : formatTRY(breakdown.shipping.gross)}</p>
          <p style={{ margin: "3px 0 0" }}>Fiyatlar KDV dahildir.</p>
        </div>
      </section>

      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 18, fontSize: 11 }}>
        <thead>
          <tr style={{ backgroundColor: "#f0efec", textAlign: "left", borderBottom: `1px solid ${primaryColor}` }}>
            <th style={thStyle}>Ürün</th>
            <th style={thStyle}>SKU</th>
            <th style={rightThStyle}>Adet</th>
            <th style={rightThStyle}>Birim Fiyat</th>
            <th style={rightThStyle}>KDV</th>
            <th style={rightThStyle}>Satır Toplamı</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.sku}-${index}`} style={{ borderBottom: "1px solid #e5e5e5" }}>
              <td style={tdStyle}>
                <span style={{ fontWeight: 600 }}>{row.title}</span>
                {row.variantLabel && (
                  <span style={{ display: "block", color: "#666", fontSize: 10 }}>{row.variantLabel}</span>
                )}
              </td>
              <td style={{ ...tdStyle, color: "#555" }}>{row.sku || "—"}</td>
              <td style={rightTdStyle}>{row.quantity}</td>
              <td style={rightTdStyle}>{formatTRY(row.unitPrice)}</td>
              <td style={rightTdStyle}>%{row.vatRate}</td>
              <td style={{ ...rightTdStyle, fontWeight: 600 }}>{formatTRY(row.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section style={{ display: "flex", gap: 24, marginTop: 18, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontWeight: 700, margin: 0, marginBottom: 6 }}>KDV Dökümü</p>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #111" }}>
                <th style={thStyle}>Oran</th>
                <th style={rightThStyle}>KDV Hariç</th>
                <th style={rightThStyle}>KDV</th>
                <th style={rightThStyle}>Toplam</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.vatGroups.map((group) => (
                <tr key={group.vatRate} style={{ borderBottom: "1px solid #e5e5e5" }}>
                  <td style={tdStyle}>%{group.vatRate}</td>
                  <td style={rightTdStyle}>{formatTRY(group.netBase)}</td>
                  <td style={rightTdStyle}>{formatTRY(group.vatAmount)}</td>
                  <td style={{ ...rightTdStyle, fontWeight: 600 }}>{formatTRY(group.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ color: "#666", fontSize: 10, marginTop: 6 }}>
            Kargo bedelinin KDV'si %20 dilimine dahil edilmiştir.
          </p>
        </div>

        <div style={{ width: 280, flexShrink: 0, border: "1px solid #d4d4d4", padding: 12 }}>
          <TotalRow label="Ara toplam" value={formatTRY(breakdown.totals.gross)} />
          {couponDiscount > 0 && (
            <TotalRow label="Sepet / kupon indirimi" value={`−${formatTRY(couponDiscount)}`} />
          )}
          {extraDiscount > 0 && (
            <TotalRow label="Ekstra teklif iskontosu" value={`−${formatTRY(extraDiscount)}`} />
          )}
          <TotalRow
            label="Kargo"
            value={breakdown.shipping.gross === 0 ? "Ücretsiz" : formatTRY(breakdown.shipping.gross)}
          />
          <div style={{ borderTop: "1px solid #111", marginTop: 6, paddingTop: 6 }}>
            <TotalRow label="Genel Toplam" value={formatTRY(breakdown.totals.total)} strong />
          </div>
          <TotalRow label="KDV Hariç Toplam" value={formatTRY(breakdown.totals.netBase)} muted />
          <TotalRow label="KDV Toplamı" value={formatTRY(breakdown.totals.vatAmount)} muted />
        </div>
      </section>

      {config.show_bank_accounts && (
        <section style={{ marginTop: 18, borderTop: "1px solid #d4d4d4", paddingTop: 12 }}>
          <p style={{ fontWeight: 700, margin: 0, marginBottom: 6 }}>Banka / IBAN Bilgileri</p>
          {bankAccounts.length > 0 ? (
            <div style={{ display: "grid", gap: 4 }}>
              {bankAccounts.map((account) => (
                <p key={account.iban} style={{ margin: 0 }}>
                  <b>{account.bank_name || "Banka"}</b>
                  {account.account_holder && <span> · {account.account_holder}</span>}
                  <span> · IBAN: {formatIban(account.iban)}</span>
                  {account.currency !== "TL" && <span> ({account.currency})</span>}
                </p>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0 }}>Banka hesap bilgileri mağaza tarafından ayrıca iletilecektir.</p>
          )}
        </section>
      )}

      {config.terms_text.trim() && (
        <section style={{ marginTop: 16, borderTop: "1px solid #d4d4d4", paddingTop: 10 }}>
          <p style={{ fontWeight: 700, margin: 0, marginBottom: 4 }}>Teklif Şartları</p>
          <p style={{ margin: 0, whiteSpace: "pre-line", color: "#333" }}>{config.terms_text}</p>
        </section>
      )}

      {config.stamp_image_url && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <img
            src={config.stamp_image_url}
            alt="Kaşe / İmza"
            style={{ maxHeight: 96, maxWidth: 200, objectFit: "contain" }}
          />
        </div>
      )}

      <footer style={{ marginTop: 22, borderTop: "1px solid #d4d4d4", paddingTop: 10, color: "#666", fontSize: 10 }}>
        <p style={{ margin: 0 }}>
          Bu belge bir proforma tekliftir; fatura yerine geçmez. Teklif {validityDays} gün geçerlidir ve
          stok / fiyat değişikliklerine tabidir.
        </p>
        <p style={{ margin: "4px 0 0" }}>
          {seller.storeName} · {formatDate(quoteDate)} · Teklif No: {quoteNumber}
        </p>
      </footer>
    </article>
  );
}

const thStyle: CSSProperties = { padding: "7px 8px", borderBottom: "1px solid #111" };
const rightThStyle: CSSProperties = { ...thStyle, textAlign: "right" };
const tdStyle: CSSProperties = { padding: "7px 8px", verticalAlign: "top" };
const rightTdStyle: CSSProperties = { ...tdStyle, textAlign: "right" };

function TotalRow({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        margin: "2px 0",
        fontWeight: strong ? 700 : 400,
        fontSize: strong ? 13 : 11,
        color: muted ? "#666" : "#111",
      }}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function buildQuoteText(data: ProformaDocumentData): string {
  const {
    seller,
    customer,
    rows,
    breakdown,
    bankAccounts,
    quoteNumber,
    quoteDate,
    validUntil,
    validityDays,
    config,
    couponDiscount,
    extraDiscount,
  } = data;
  const lines: string[] = [];

  lines.push(`${seller.storeName} — ${config.document_title}`);
  if (seller.address) lines.push(seller.address);
  const sellerContact = [
    seller.phone ? `Tel: ${seller.phone}` : "",
    seller.email ? `E-posta: ${seller.email}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (sellerContact) lines.push(sellerContact);
  if (seller.taxOffice || seller.taxNumber) {
    lines.push(
      [seller.taxOffice ? `Vergi Dairesi: ${seller.taxOffice}` : "", seller.taxNumber ? `Vergi No: ${seller.taxNumber}` : ""]
        .filter(Boolean)
        .join(" · "),
    );
  }
  lines.push(`Teklif No: ${quoteNumber}`);
  lines.push(`Tarih: ${formatDate(quoteDate)}`);
  lines.push(`Geçerlilik: ${formatDate(validUntil)} (${validityDays} gün)`);
  lines.push("");

  const customerName = customer.companyName.trim() || customer.contactName.trim();
  if (customerName) lines.push(`Sayın: ${customerName}`);
  if (customer.companyName.trim() && customer.contactName.trim()) {
    lines.push(`Yetkili: ${customer.contactName}`);
  }
  if (customer.taxOffice) lines.push(`Vergi Dairesi: ${customer.taxOffice}`);
  if (customer.taxNumber) lines.push(`VKN / TCKN: ${customer.taxNumber}`);
  if (customer.contact) lines.push(`İletişim: ${customer.contact}`);
  if (customer.note.trim()) lines.push(`Not: ${customer.note.trim()}`);
  if (customerName) lines.push("");

  lines.push("ÜRÜNLER");
  rows.forEach((row, index) => {
    lines.push(
      `${index + 1}. ${row.title}${row.variantLabel ? ` (${row.variantLabel})` : ""}` +
        `${row.sku ? ` · SKU: ${row.sku}` : ""}`,
    );
    lines.push(
      `   ${row.quantity} adet × ${formatTRY(row.unitPrice)} · KDV %${row.vatRate} · Satır: ${formatTRY(row.lineTotal)}`,
    );
  });
  lines.push("");

  lines.push(`Ara toplam: ${formatTRY(breakdown.totals.gross)}`);
  if (couponDiscount > 0) {
    lines.push(`Sepet / kupon indirimi: −${formatTRY(couponDiscount)}`);
  }
  if (extraDiscount > 0) {
    lines.push(`Ekstra teklif iskontosu: −${formatTRY(extraDiscount)}`);
  }
  lines.push(
    `Kargo: ${breakdown.shipping.gross === 0 ? "Ücretsiz" : formatTRY(breakdown.shipping.gross)}`,
  );
  lines.push(`GENEL TOPLAM: ${formatTRY(breakdown.totals.total)}`);
  lines.push(`KDV hariç toplam: ${formatTRY(breakdown.totals.netBase)}`);
  lines.push(`KDV toplamı: ${formatTRY(breakdown.totals.vatAmount)}`);
  lines.push("");

  lines.push("KDV DÖKÜMÜ");
  breakdown.vatGroups.forEach((group) => {
    lines.push(
      `%${group.vatRate}: Matrah ${formatTRY(group.netBase)} + KDV ${formatTRY(group.vatAmount)} = ${formatTRY(group.gross)}`,
    );
  });
  lines.push("");

  if (config.show_bank_accounts && bankAccounts.length > 0) {
    lines.push("BANKA / IBAN");
    bankAccounts.forEach((account) => {
      lines.push(
        `- ${account.bank_name || "Banka"}${account.account_holder ? ` · ${account.account_holder}` : ""} · IBAN: ${formatIban(account.iban)}${account.currency !== "TL" ? ` (${account.currency})` : ""}`,
      );
    });
    lines.push("");
  }

  if (config.terms_text.trim()) {
    lines.push("TEKLİF ŞARTLARI");
    lines.push(config.terms_text.trim());
    lines.push("");
  }

  lines.push("Bu belge bir proforma tekliftir; fatura yerine geçmez.");
  return lines.join("\n");
}
