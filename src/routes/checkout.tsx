import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Gift,
  Landmark,
  Link2,
  Loader2,
  ShieldCheck,
  Truck,
  User,
} from "lucide-react";
import { createPaymentSession } from "@/lib/payment.functions";
import { DEFAULT_PAYTR_LINK_DESCRIPTION } from "@/lib/payment-link";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { StoreLayout } from "@/components/store/StoreLayout";
import { useCart } from "@/lib/cart";
import { getCartDiscounts, getCartGifts, pageQuery, useStoreSettings } from "@/lib/store-data";
import { campaignDiscountLabel } from "@/lib/campaigns";
import { lineKey, orderItem } from "@/lib/cart-math";
import { formatTRY } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RichText } from "@/components/store/RichText";
import { CheckoutUpsellBox } from "@/components/store/CheckoutUpsellBox";
import { ProformaQuoteModal } from "@/components/store/ProformaQuoteModal";
import { BankAccountList } from "@/components/store/BankAccountList";
import { normalizeBankAccounts } from "@/lib/bank-accounts";
import { digitsOnly, invoiceValidationError, type InvoiceType } from "@/lib/invoice";
import { placeOrder } from "@/lib/checkout.functions";
import { getCheckoutSessionId, resetCheckoutSessionId } from "@/lib/abandoned-cart";
import { trackBeginCheckout, trackPurchase, type AnalyticsPurchase } from "@/lib/analytics";
import { sendMetaCapiPurchase } from "@/lib/analytics.functions";
import { TURKEY_CITIES, districtsOf, parseCityDistrict } from "@/lib/turkey-locations";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { calculateShippingCost, extractShippingConfig, type ShippingCalculationResult } from "@/lib/shipping-calculator";
import { calculateInvoiceBreakdown } from "@/lib/invoice-math";
import { vatRateFromSpecifications } from "@/lib/product-meta";
import { productsQuery } from "@/lib/store-data";
import type { StoreProduct, StoreVariant } from "@/lib/store-data";

export const Route = createFileRoute("/checkout")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
      meta: [
        { title: `Siparişi Tamamla | ${s}` },
        {
          name: "description",
          content: "Teslimat ve ödeme bilgilerinizi girerek siparişinizi tamamlayın.",
        },
        { property: "og:title", content: `Siparişi Tamamla | ${s}` },
        {
          property: "og:description",
          content: "Teslimat ve ödeme bilgilerinizi girerek siparişinizi tamamlayın.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  validateSearch: (s: Record<string, unknown>): { payment_error?: boolean } =>
    s["payment_error"] === true || s["payment_error"] === "true" ? { payment_error: true } : {},
  component: CheckoutPage,
});

const PAYMENTS = [
  {
    id: "card",
    label: "Kredi Kartı / Banka Kartı (3D Secure)",
    icon: CreditCard,
    text: "Güvenli ödeme sayfasında kartınızla ödeyin.",
  },
  {
    id: "paytr_link",
    label: "Kredi Kartı ile Ödeme (PayTR Güvenli Link)",
    icon: Link2,
    text: DEFAULT_PAYTR_LINK_DESCRIPTION,
  },
  { id: "cod", label: "Kapıda Ödeme", icon: Truck, text: "Teslimatta nakit veya kartla ödeyin." },
  {
    id: "transfer",
    label: "Havale / EFT",
    icon: Landmark,
    text: "Sipariş sonrası IBAN bilgileri iletilir.",
  },
] as const;
type PaymentId = (typeof PAYMENTS)[number]["id"];
type Address = Tables<"customer_addresses">;

function CheckoutPage() {
  const { lines, subtotal, clear } = useCart();
  const qc = useQueryClient();
  const { data: settings } = useStoreSettings();
  const [couponInput, setCouponInput] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [payment, setPayment] = useState<PaymentId>("cod");
  const [shippingResult, setShippingResult] = useState<ShippingCalculationResult | null>(null);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");

  // Fetch all products for desi calculation
  const { data: allProducts = [] } = useQuery(productsQuery);

  // Build product and variant lookups
  const productMap = useMemo(() => new Map(allProducts.map(p => [p.id, p])), [allProducts]);
  const variantMap = useMemo(() => {
    const map = new Map<string, StoreVariant>();
    for (const p of allProducts) {
      for (const v of p.variants) map.set(v.id, v);
    }
    return map;
  }, [allProducts]);

  // Stable lookup helpers keep the shipping effect from re-running on each render.
  const getProduct = useCallback(
    (productId: string) => productMap.get(productId),
    [productMap],
  );
  const getVariant = useCallback(
    (variantId: string) => variantMap.get(variantId),
    [variantMap],
  );

  const discountItems = useMemo(() => lines.map(orderItem), [lines]);
  const discountQuery = useQuery({
    queryKey: ["store", "cart-discounts", discountItems, couponCode, payment],
    queryFn: () => getCartDiscounts(discountItems, couponCode || null, payment),
    enabled: lines.length > 0,
    retry: false,
  });
  const { data: gifts = [] } = useQuery({
    queryKey: ["store", "cart-gifts", discountItems],
    queryFn: () => getCartGifts(discountItems),
    enabled: lines.length > 0,
    retry: false,
  });
  const discounts = discountQuery.data;
  const campaignLabel = campaignDiscountLabel(discounts?.campaign_types ?? []);
  const pricedSubtotal = discounts?.subtotal ?? subtotal;
  const campaignDiscount = discounts?.campaign_discount ?? 0;
  const couponDiscount = discounts?.coupon_discount ?? 0;

  // Calculate shipping using new calculator when city/district changes
  useEffect(() => {
    if (!city || !district || lines.length === 0 || !settings) {
      setShippingResult(null);
      return;
    }
    let cancelled = false;
    async function calc() {
      try {
        const shippingConfig = extractShippingConfig(settings.theme_config);
        const result = await calculateShippingCost({
          lines,
          subtotal: pricedSubtotal,
          freeShippingThreshold: Number(settings.free_shipping_threshold ?? 0),
          fixedShippingFee: Number(settings.shipping_fee ?? 79.9),
          shippingConfig,
          city,
          district,
          getProduct,
          getVariant,
        });
        if (!cancelled) setShippingResult(result);
      } catch (error) {
        console.error(
          "[checkout] kargo hesaplanamadı:",
          error instanceof Error ? error.message : String(error),
        );
        if (!cancelled) setShippingResult(null);
      }
    }
    calc();
    return () => { cancelled = true; };
  }, [city, district, lines, pricedSubtotal, settings, getProduct, getVariant]);

  const fallbackShipping =
    settings && pricedSubtotal < Number(settings.free_shipping_threshold ?? 0)
      ? Number(settings.shipping_fee ?? 79.9)
      : 0;
  const shipping = shippingResult?.shipping_cost ?? fallbackShipping;
  const totalDesi = shippingResult?.total_desi ?? 0;
  const isFreeShipping = shippingResult?.is_free_shipping ?? false;
  const freeShippingReason = shippingResult?.free_shipping_reason;
  const total = Math.max(0, pricedSubtotal - campaignDiscount - couponDiscount + shipping);

  // %20 KDV dahil fatura ayrıştırması: dinamik kargo ücreti de hesaba katılır.
  const invoiceBreakdown = useMemo(
    () =>
      calculateInvoiceBreakdown(
        lines.map((l) => ({
          title: l.title,
          quantity: l.quantity,
          unit_price: l.price,
          vat_rate: vatRateFromSpecifications(getProduct(l.productId)?.specifications),
        })),
        campaignDiscount + couponDiscount,
        shipping,
      ),
    [lines, campaignDiscount, couponDiscount, shipping, getProduct],
  );

  useEffect(() => {
    if (lines.length > 0) {
      trackBeginCheckout(
        lines.map((l) => ({ id: l.slug, name: l.title, price: l.price, quantity: l.quantity })),
        total,
        "TRY",
      );
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!discountQuery.error || !couponCode) return;
    toast.error(discountQuery.error.message);
    setCouponCode("");
  }, [discountQuery.error, couponCode]);

  function applyCoupon() {
    if (!couponInput.trim()) return;
    const code = couponInput.trim().toUpperCase();
    if (code === couponCode) void discountQuery.refetch();
    else setCouponCode(code);
  }

  const [f, setF] = useState({
    first: "",
    last: "",
    phone: "",
    email: "",
    address: "",
    note: "",
  });
  // Kayıtlı adresten eski serbest metin geldiğinde kullanıcıyı yeniden seçime yönlendir.
  const [legacyCity, setLegacyCity] = useState<string | null>(null);
  const cityDistrict = `${district} / ${city}`;
  const districts = city ? districtsOf(city) : [];
  const [invoice, setInvoice] = useState<{
    invoiceType: InvoiceType;
    companyName: string;
    taxOffice: string;
    taxNumber: string;
  }>({ invoiceType: "individual", companyName: "", taxOffice: "", taxNumber: "" });
  const { payment_error } = Route.useSearch();
  const navigate = useNavigate();
  const available = PAYMENTS.filter((p) =>
    p.id === "card"
      ? (settings?.payment_provider ?? "off") !== "off"
      : p.id === "paytr_link"
        ? settings?.paytr_link_enabled === true
        : p.id === "cod"
          ? settings?.cod_enabled !== false
          : settings?.transfer_enabled !== false,
  );
  const [iframe, setIframe] = useState<string | null>(null);
  useEffect(() => {
    if (settings && !available.some((p) => p.id === payment) && available[0])
      setPayment(available[0].id);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [proformaOpen, setProformaOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [legalSlug, setLegalSlug] = useState<string | null>(null);
  const banks = normalizeBankAccounts(settings?.bank_accounts);
  const [done, setDone] = useState<{ order_number: string; total: number } | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);

  const reportPurchase = (placed: { order_number: string; total: number }) => {
    const purchase: AnalyticsPurchase = {
      transactionId: placed.order_number,
      value: placed.total,
      currency: "TRY",
      tax: invoiceBreakdown.totals.vatAmount,
      shipping,
      items: lines.map((l) => ({
        id: l.slug,
        name: l.title,
        price: l.price,
        quantity: l.quantity,
      })),
      customer: {
        email: f.email || null,
        phone: f.phone || null,
        firstName: f.first || null,
        lastName: f.last || null,
        city: cityDistrict || null,
        country: "TR",
      },
    };
    const eventId = trackPurchase(purchase);
    sendMetaCapiPurchase({ data: { ...purchase, eventId } }).catch((err: Error) => {
      console.error("[analytics] CAPI purchase failed:", err.message);
    });
  };
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (a: Address) => {
    const parts = a.full_name.trim().split(/\s+/);
    const last = parts.length > 1 ? (parts.pop() ?? "") : "";
    setF((s) => ({
      ...s,
      first: parts.join(" "),
      last,
      phone: a.phone,
      address: a.address_line,
    }));
    const parsed = parseCityDistrict([a.district, a.city].filter(Boolean).join(" / "));
    setCity(parsed.city);
    setDistrict(parsed.city && parsed.district ? parsed.district : "");
    setLegacyCity(parsed.city ? null : [a.district, a.city].filter(Boolean).join(" / "));
    setInvoice({
      invoiceType: a.invoice_type as InvoiceType,
      companyName: a.company_name ?? "",
      taxOffice: a.tax_office ?? "",
      taxNumber: a.tax_number ?? "",
    });
    setPicked(a.id);
  };
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user) return;
      setF((s) => (s.email ? s : { ...s, email: user.email ?? "" }));
      const { data: list } = await supabase
        .from("customer_addresses")
        .select("*")
        .order("is_default", { ascending: false })
        .order("created_at");
      if (!list?.length) return;
      setAddresses(list);
      pick(list[0]!);
    });
  }, []);

  useEffect(() => {
    const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim());
    const validPhone = digitsOnly(f.phone).length >= 10;
    if (!lines.length || (!validEmail && !validPhone)) return;
    const timer = window.setTimeout(() => {
      void supabase
        .rpc("track_abandoned_cart", {
          _session_id: getCheckoutSessionId(),
          _customer: {
            email: f.email.trim(),
            phone: f.phone.trim(),
            name: `${f.first} ${f.last}`.trim(),
          },
          _items: discountItems,
        })
        .then(({ error }) => {
          if (error) console.error("Terk edilmiş sepet kaydedilemedi:", error.message);
        });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [f.email, f.phone, f.first, f.last, lines.length, discountItems]);

  const set =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!city || !district) {
      toast.error("Lütfen teslimat için il ve ilçe seçiniz.");
      return;
    }
    const invoiceError = invoiceValidationError(invoice);
    if (invoiceError) {
      toast.error(invoiceError);
      return;
    }
    if (!shippingResult) {
      toast.error("Kargo ücreti hesaplanıyor, lütfen birkaç saniye sonra tekrar deneyin.");
      return;
    }
    if (!consent) {
      toast.error("Siparişi tamamlamak için sözleşmeleri onaylamalısınız.");
      return;
    }
    setBusy(true);
    let placed: { order_id: string; order_number: string; total: number };
    try {
      placed = await placeOrder({
        data: {
          customer: {
            name: `${f.first} ${f.last}`.trim(),
            phone: f.phone,
            email: f.email,
            city: cityDistrict,
            address: f.address,
            note: f.note,
            payment_method: payment,
            coupon_code: couponCode,
            legal_consent: "true",
            cart_session_id: getCheckoutSessionId(),
            invoice_type: invoice.invoiceType,
            company_name: invoice.companyName,
            tax_office: invoice.taxOffice,
            tax_number: digitsOnly(invoice.taxNumber),
            shipping_info: JSON.stringify({
              shipping_cost: shipping,
              total_desi: totalDesi,
              pricing_mode: shippingResult.calculation_details.applied_mode,
              is_free_shipping: isFreeShipping,
            }),
          },
          items: discountItems,
        },
      });
    } catch (err) {
      setBusy(false);
      toast.error(err instanceof Error ? err.message : "Sipariş oluşturulamadı");
      return;
    }
    resetCheckoutSessionId();
    if (payment === "card") {
      try {
        const session = await createPaymentSession({ data: { orderId: placed.order_id } });
        if (session.provider === "iyzico") {
          setIframe(session.checkoutFormContent || session.paymentPageUrl);
          setBusy(false);
          window.scrollTo({ top: 0 });
          return;
        }
        if (session.provider === "paytr") {
          setIframe(session.iframeUrl);
          setBusy(false);
          window.scrollTo({ top: 0 });
          return;
        }
      } catch (err) {
        setBusy(false);
        toast.error(err instanceof Error ? err.message : "Ödeme başlatılamadı");
      }
      return;
    }
    setBusy(false);
    setDone(placed);
    reportPurchase(placed);
    clear();
    qc.invalidateQueries({ queryKey: ["store"] });
    window.scrollTo({ top: 0 });
  }

  if (done)
    return (
      <StoreLayout>
        <div className="container-store flex flex-col items-center py-28 text-center">
          <CheckCircle2 className="h-16 w-16 text-success" strokeWidth={1.2} />
          <h1 className="mt-6 text-3xl font-semibold">Siparişiniz alındı!</h1>
          <p className="mt-3 text-muted-foreground">
            Sipariş numaranız <b className="text-foreground">{done.order_number}</b> · Toplam{" "}
            {formatTRY(Number(done.total))}
          </p>
          {payment === "transfer" && (
            <div className="mt-7 w-full max-w-xl border border-primary/25 bg-stone p-5">
              <p className="mb-3 flex items-center gap-2 font-semibold">
                <Landmark className="h-5 w-5" /> Havale / EFT bilgileri
              </p>
              <BankAccountList accounts={banks} orderNumber={done.order_number} />
            </div>
          )}
          {payment === "paytr_link" && (
            <div className="mt-7 flex max-w-xl items-start gap-3 border border-primary/25 bg-stone p-5 text-left">
              <Link2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Ödemeniz için güvenli bağlantı iletilecek</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {settings?.paytr_link_description || DEFAULT_PAYTR_LINK_DESCRIPTION}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  Sipariş numaranız: <b className="text-foreground">{done.order_number}</b> · Ödeme
                  durumu: Ödeme Bekliyor
                </p>
              </div>
            </div>
          )}
          <Button asChild className="mt-8 h-12 rounded-none px-10 uppercase tracking-wider">
            <Link to="/shop">Alışverişe devam et</Link>
          </Button>
        </div>
      </StoreLayout>
    );

  if (iframe)
    return (
      <StoreLayout>
        <div className="container-store max-w-3xl py-12">
          <h1 className="mb-2 flex items-center gap-2 text-2xl font-semibold">
            <ShieldCheck className="h-6 w-6" /> Güvenli Ödeme
          </h1>
          <p className="mb-6 text-sm text-muted-foreground">
            Kart bilgileriniz güvenli ödeme sağlayıcısı üzerinden işlenir, mağazamızda saklanmaz.
          </p>
          {iframe.startsWith("http") ? (
            <iframe
              src={iframe}
              title="Güvenli ödeme"
              className="h-[640px] w-full rounded-xl border-0 bg-white shadow-sm"
              allow="payment"
            />
          ) : (
            <div className="rounded-xl border bg-white p-6 shadow-sm" dangerouslySetInnerHTML={{ __html: iframe }} />
          )}
        </div>
      </StoreLayout>
    );

  if (!lines.length)
    return (
      <StoreLayout>
        <div className="container-store py-28 text-center">
          <h1 className="text-3xl font-semibold">Sepetiniz boş</h1>
          <Button asChild className="mt-8 h-12 rounded-none px-10 uppercase tracking-wider">
            <Link to="/shop">Alışverişe başla</Link>
          </Button>
        </div>
      </StoreLayout>
    );

  return (
    <StoreLayout>
      <form
        onSubmit={submit}
        className="container-store grid gap-12 py-12 lg:grid-cols-[1fr_420px]"
      >
        <div className="space-y-10">
          <h1 className="text-3xl font-semibold">Siparişi Tamamla</h1>
          {payment_error && (
            <div
              role="alert"
              className="flex items-start gap-3 border border-destructive/40 bg-destructive/10 p-4 text-sm"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div className="flex-1">
                <p className="font-semibold">Ödeme tamamlanamadı</p>
                <p className="text-muted-foreground">
                  Kartınızdan ücret alınmadı ve sipariş iptal edildi. Sepetiniz duruyor; tekrar
                  deneyebilir veya başka bir ödeme yöntemi seçebilirsiniz.
                </p>
              </div>
              <button
                type="button"
                className="text-xs underline"
                onClick={() => navigate({ to: "/checkout", search: {}, replace: true })}
              >
                Kapat
              </button>
            </div>
          )}
          <section>
            <h2 className="mb-5 text-sm font-bold uppercase tracking-wider">İletişim & Teslimat</h2>
            {addresses.length > 0 && (
              <div className="mb-5 flex flex-wrap gap-2" aria-label="Kayıtlı adresler">
                {addresses.map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => pick(a)}
                    className={`rounded-theme border px-4 py-2 text-left text-sm transition-colors ${picked === a.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                  >
                    <span className="block font-semibold">{a.title}</span>
                    <span className="block text-xs opacity-80">
                      {a.district} / {a.city}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="first" label="Ad">
                <Input
                  id="first"
                  required
                  value={f.first}
                  onChange={set("first")}
                  className="h-12 rounded-none"
                />
              </Field>
              <Field id="last" label="Soyad">
                <Input
                  id="last"
                  required
                  value={f.last}
                  onChange={set("last")}
                  className="h-12 rounded-none"
                />
              </Field>
              <Field id="phone" label="Telefon">
                <Input
                  id="phone"
                  type="tel"
                  required
                  value={f.phone}
                  onChange={set("phone")}
                  placeholder="05xx xxx xx xx"
                  className="h-12 rounded-none"
                />
              </Field>
              <Field id="email" label="E-posta">
                <Input
                  id="email"
                  type="email"
                  required
                  value={f.email}
                  onChange={set("email")}
                  className="h-12 rounded-none"
                />
              </Field>
              <Field id="city" label="İl">
                <Select
                  value={city}
                  onValueChange={(v) => {
                    setCity(v);
                    setDistrict("");
                    setLegacyCity(null);
                  }}
                >
                  <SelectTrigger
                    id="city"
                    aria-required="true"
                    aria-invalid={!city}
                    className="h-12 rounded-none"
                  >
                    <SelectValue placeholder="İl seçiniz" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {TURKEY_CITIES.map((c) => (
                      <SelectItem key={c.code} value={c.name}>
                        {c.code} — {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {legacyCity && (
                  <p className="text-xs text-muted-foreground">
                    Kayıtlı adresinizdeki "{legacyCity}" bilgisi eski formatta; lütfen il ve ilçeyi
                    listeden seçin.
                  </p>
                )}
              </Field>
              <Field id="district" label="İlçe">
                <Select
                  value={district}
                  onValueChange={(v) => {
                    setDistrict(v);
                    setLegacyCity(null);
                  }}
                  disabled={!city}
                >
                  <SelectTrigger
                    id="district"
                    aria-required="true"
                    aria-invalid={!district}
                    className="h-12 rounded-none"
                  >
                    <SelectValue placeholder={city ? "İlçe seçiniz" : "Önce il seçiniz"} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {districts.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field id="address" label="Teslimat adresi">
                  <Textarea
                    id="address"
                    required
                    rows={3}
                    value={f.address}
                    onChange={set("address")}
                    className="rounded-none"
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field id="note" label="Sipariş notu (opsiyonel)">
                  <Input
                    id="note"
                    value={f.note}
                    onChange={set("note")}
                    className="h-12 rounded-none"
                  />
                </Field>
              </div>
            </div>
          </section>

          <section aria-labelledby="invoice-heading">
            <h2 id="invoice-heading" className="mb-5 text-sm font-bold uppercase tracking-wider">
              Fatura Bilgileri
            </h2>
            <div className="mb-4 grid grid-cols-2 gap-2" role="group" aria-label="Fatura tipi">
              <button
                type="button"
                aria-pressed={invoice.invoiceType === "individual"}
                onClick={() =>
                  setInvoice((current) => ({
                    ...current,
                    invoiceType: "individual",
                    companyName: "",
                    taxOffice: "",
                  }))
                }
                className={cn(
                  "flex items-center justify-center gap-2 border p-3 text-sm font-medium",
                  invoice.invoiceType === "individual"
                    ? "border-foreground bg-stone"
                    : "hover:border-foreground/50",
                )}
              >
                <User className="h-4 w-4" /> Bireysel Fatura
              </button>
              <button
                type="button"
                aria-pressed={invoice.invoiceType === "corporate"}
                onClick={() => setInvoice((current) => ({ ...current, invoiceType: "corporate" }))}
                className={cn(
                  "flex items-center justify-center gap-2 border p-3 text-sm font-medium",
                  invoice.invoiceType === "corporate"
                    ? "border-foreground bg-stone"
                    : "hover:border-foreground/50",
                )}
              >
                <Building2 className="h-4 w-4" /> Kurumsal Fatura
              </button>
            </div>
            {invoice.invoiceType === "corporate" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field id="company-name" label="Firma Unvanı">
                    <Input
                      id="company-name"
                      value={invoice.companyName}
                      onChange={(e) =>
                        setInvoice((current) => ({ ...current, companyName: e.target.value }))
                      }
                      className="h-12 rounded-none"
                    />
                  </Field>
                </div>
                <Field id="tax-office" label="Vergi Dairesi">
                  <Input
                    id="tax-office"
                    value={invoice.taxOffice}
                    onChange={(e) =>
                      setInvoice((current) => ({ ...current, taxOffice: e.target.value }))
                    }
                    className="h-12 rounded-none"
                  />
                </Field>
                <Field id="tax-number" label="Vergi Kimlik No (VKN / TCKN)">
                  <Input
                    id="tax-number"
                    inputMode="numeric"
                    maxLength={11}
                    value={invoice.taxNumber}
                    onChange={(e) =>
                      setInvoice((current) => ({
                        ...current,
                        taxNumber: digitsOnly(e.target.value).slice(0, 11),
                      }))
                    }
                    placeholder="10 haneli VKN veya 11 haneli TCKN"
                    className="h-12 rounded-none"
                  />
                </Field>
              </div>
            ) : (
              <Field id="identity-number" label="TCKN">
                <Input
                  id="identity-number"
                  inputMode="numeric"
                  maxLength={11}
                  value={invoice.taxNumber}
                  onChange={(e) =>
                    setInvoice((current) => ({
                      ...current,
                      taxNumber: digitsOnly(e.target.value).slice(0, 11),
                    }))
                  }
                  placeholder="11 haneli TCKN veya 11111111111"
                  className="h-12 rounded-none"
                />
              </Field>
            )}
          </section>

          <section>
            <h2 className="mb-5 text-sm font-bold uppercase tracking-wider">Ödeme yöntemi</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {available.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPayment(p.id)}
                  aria-pressed={payment === p.id}
                  className={cn(
                    "border p-4 text-left transition",
                    payment === p.id ? "border-foreground bg-stone" : "hover:border-foreground/50",
                  )}
                >
                  <p.icon className="h-5 w-5" strokeWidth={1.4} />
                  <p className="mt-3 text-sm font-semibold">{p.label}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.id === "paytr_link"
                      ? settings?.paytr_link_description || DEFAULT_PAYTR_LINK_DESCRIPTION
                      : p.text}
                  </p>
                </button>
              ))}
            </div>
            {payment === "transfer" && (
              <div className="mt-4 bg-stone p-4">
                <p className="mb-3 text-sm font-semibold">
                  Ödemeyi aşağıdaki hesaplardan birine yapabilirsiniz
                </p>
                <BankAccountList accounts={banks} />
              </div>
            )}
          </section>
        </div>
        <aside className="h-fit bg-stone p-7 lg:sticky lg:top-28">
          <CheckoutUpsellBox cartSubtotal={pricedSubtotal} variant="checkout" className="mb-5" />
          <h2 className="mb-5 text-sm font-bold uppercase tracking-wider">Sipariş özeti</h2>
          <ul className="space-y-4">
            {lines.map((l) => (
              <li key={lineKey(l)} className="flex gap-3">
                <div className="relative">
                  {l.image && (
                    <img
                      src={l.image}
                      alt=""
                      className="h-20 w-16 bg-[#F7F7F7] object-contain p-1"
                    />
                  )}
                  <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-[10px] font-bold text-background">
                    {l.quantity}
                  </span>
                </div>
                <div className="flex-1 text-sm">
                  <p className="font-medium">{l.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.variantLabel ?? [l.colorName, l.size].filter(Boolean).join(" / ")}
                  </p>
                  {l.checkoutUpsell && l.price < l.checkoutUpsell.listPrice ? (
                    <p className="text-xs text-sale">
                      Kasa önü fiyatı: {formatTRY(l.price)} · Liste:{" "}
                      <span className="line-through">{formatTRY(l.checkoutUpsell.listPrice)}</span>
                    </p>
                  ) : (
                    l.basePrice != null &&
                    l.price < l.basePrice && (
                      <p className="text-xs text-sale">
                        Toptan birim: {formatTRY(l.price)} · Liste:{" "}
                        <span className="line-through">{formatTRY(l.basePrice)}</span>
                      </p>
                    )
                  )}
                  {(l.moq ?? 1) > 1 && (
                    <p className="text-xs text-muted-foreground">Minimum sipariş: {l.moq} adet</p>
                  )}
                </div>
                <p className="text-sm font-medium">{formatTRY(l.price * l.quantity)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-6 space-y-2 border-t pt-5 text-sm">
            <div className="flex justify-between">
              <span>Ara toplam</span>
              <span>{formatTRY(pricedSubtotal)}</span>
            </div>
            <div className="flex gap-2 pb-3">
              <Input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Kupon kodu"
                aria-label="Kupon kodu"
                className="h-10 rounded-none bg-background"
              />
              <Button
                type="button"
                variant="outline"
                onClick={applyCoupon}
                disabled={discountQuery.isFetching}
                className="h-10 rounded-none"
              >
                {discountQuery.isFetching && <Loader2 className="animate-spin" />}Uygula
              </Button>
            </div>
            {campaignDiscount > 0 && (
              <div className="flex justify-between gap-3 text-sale">
                <span>
                  {campaignLabel} ({discounts?.campaign_name})
                </span>
                <span className="shrink-0">−{formatTRY(campaignDiscount)}</span>
              </div>
            )}
            {gifts.map((gift) => (
              <div
                key={`${gift.campaign_id}-${gift.product_id}`}
                className="flex items-center justify-between gap-2 text-sale"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Gift className="size-4 shrink-0" />
                  <span className="truncate" title={`${gift.campaign_name} · ${gift.title}`}>
                    Hediye: {gift.title}
                  </span>
                </span>
                <span className="shrink-0">0 TL</span>
              </div>
            ))}
            {couponDiscount > 0 && discounts?.coupon_code && (
              <div className="flex justify-between text-sale">
                <span>
                  Kupon ({discounts.coupon_code}){" "}
                  <button
                    type="button"
                    className="ml-1 text-xs text-muted-foreground underline"
                    onClick={() => {
                      setCouponCode("");
                      setCouponInput("");
                    }}
                  >
                    kaldır
                  </button>
                </span>
                <span>−{formatTRY(couponDiscount)}</span>
              </div>
            )}
            {discounts?.coupon_message && (
              <p className="text-xs text-muted-foreground">{discounts.coupon_message}</p>
            )}
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Kargo</span>
                <span>{shipping === 0 ? "Ücretsiz" : formatTRY(shipping)}</span>
              </div>
              {totalDesi > 0 && (
                <p className="text-xs text-muted-foreground">
                  Toplam desi: <span className="font-medium text-foreground">{totalDesi}</span>
                  {freeShippingReason && ` — ${freeShippingReason}`}
                </p>
              )}
              {shippingResult && !isFreeShipping && shipping > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Kargo hesaplama detayı</summary>
                  <div className="mt-1 space-y-1 ml-4">
                    <div>Taban maliyet: {formatTRY(shippingResult.calculation_details.base_cost)}</div>
                    <div>Güvenlik marjı: +{formatTRY(shippingResult.calculation_details.security_margin)}</div>
                    <div>Paketleme tamponu: +{formatTRY(shippingResult.calculation_details.packaging_buffer)}</div>
                    <div>Hesaplama modu: {shippingResult.calculation_details.applied_mode === "fixed" ? "Sabit" : shippingResult.calculation_details.applied_mode === "manual_desi" ? "Manuel Desi Tablosu" : "Canlı API"}{shippingResult.calculation_details.fallback_used ? " (Fallback)" : ""}</div>
                  </div>
                </details>
              )}
            </div>
            <div className="flex justify-between border-t pt-3 text-lg font-semibold">
              <span>Toplam</span>
              <span>{formatTRY(total)}</span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>KDV hariç toplam</span>
              <span>{formatTRY(invoiceBreakdown.totals.netBase)}</span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>KDV (dahil)</span>
              <span>{formatTRY(invoiceBreakdown.totals.vatAmount)}</span>
            </div>
          </div>
          <div className="mt-6 flex items-start gap-3 text-sm">
            <Checkbox
              id="legal-consent"
              checked={consent}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-0.5"
              aria-required="true"
            />
            <label htmlFor="legal-consent" className="leading-5">
              <button
                type="button"
                className="font-medium underline"
                onClick={() => setLegalSlug("on-bilgilendirme-formu")}
              >
                Ön Bilgilendirme Formu
              </button>
              'nu ve{" "}
              <button
                type="button"
                className="font-medium underline"
                onClick={() => setLegalSlug("mesafeli-satis-sozlesmesi")}
              >
                Mesafeli Satış Sözleşmesi
              </button>
              'ni okudum, onaylıyorum.
            </label>
          </div>
          <Button
            type="submit"
            disabled={busy || !consent || !city || !district}
            className="mt-4 h-13 w-full rounded-none uppercase tracking-wider"
          >
            {busy && <Loader2 className="animate-spin" />}{" "}
            {payment === "card"
              ? "Ödemeye Geç"
              : payment === "paytr_link"
                ? "Siparişi Oluştur"
                : "Siparişi Onayla"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setProformaOpen(true)}
            className="mt-2 h-12 w-full rounded-none uppercase tracking-wider"
          >
            <FileText className="h-4 w-4" /> Kurumsal Proforma Teklif Al
          </Button>
        </aside>
      </form>
      <ProformaQuoteModal
        open={proformaOpen}
        onOpenChange={setProformaOpen}
        lines={lines}
        subtotal={pricedSubtotal}
        totalDiscount={campaignDiscount + couponDiscount}
        shipping={shippingResult ? shipping : undefined}
        city={city}
        district={district}
        initialCustomer={{
          companyName: invoice.invoiceType === "corporate" ? invoice.companyName : "",
          taxOffice: invoice.taxOffice,
          taxNumber: invoice.taxNumber,
          contactName: `${f.first} ${f.last}`.trim(),
          contact: [f.email, f.phone].filter(Boolean).join(" / "),
        }}
      />
      <LegalDialog slug={legalSlug} onClose={() => setLegalSlug(null)} />
    </StoreLayout>
  );
}

function LegalDialog({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const { data, isLoading } = useQuery({ ...pageQuery(slug ?? ""), enabled: !!slug });
  return (
    <Dialog open={!!slug} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{data?.title ?? "Sözleşme"}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Yükleniyor…</p>
        ) : data ? (
          <RichText content={data.content} />
        ) : (
          <p className="text-sm text-muted-foreground">Metin bulunamadı.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
