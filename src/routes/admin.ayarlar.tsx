import { createFileRoute, useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { normalizeHomepage } from "@/lib/homepage";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { EmailTemplatesPanel } from "@/components/admin/EmailTemplatesPanel";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { adminSettingsQuery } from "@/lib/store-data";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Send, Trash2 } from "lucide-react";
import {
  BANK_CURRENCIES, bankAccountError, cleanBankAccount, emptyBankAccount, isBlankBankAccount, normalizeBankAccounts,
  type BankAccount, type BankCurrency,
} from "@/lib/bank-accounts";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_PAYTR_LINK_DESCRIPTION } from "@/lib/payment-link";
import { normalizeGa4MeasurementId, normalizeMetaPixelId } from "@/lib/marketing";
import { normalizeTheme } from "@/lib/theme";
import { DEFAULT_DESI_TIERS } from "@/lib/shipping-calculator";
import {
  DEFAULT_PROFORMA_CONFIG,
  normalizeProformaConfig,
  proformaConfigFromTheme,
} from "@/lib/proforma-config";
import { DEFAULT_STORE_NAME } from "@/lib/store-head";
import {
  DEFAULT_WHATSAPP_GREETING, normalizeStoreWhatsappPhone, normalizeWhatsAppPosition, type WhatsAppPosition,
} from "@/lib/whatsapp";
import { CARGO_CARRIERS } from "@/lib/shipping";
import { normalizeEmailProvider, type EmailProvider } from "@/lib/email";
import { sendTestEmail } from "@/lib/email.functions";
import {
  getShippingProviderStatus,
  testShippingConnection,
} from "@/lib/shipping-provider.functions";
import {
  PREFERRED_CARRIERS,
  normalizePreferredCarrier,
  type PreferredCarrier,
} from "@/lib/shipping-provider";
import { sendTestWhatsApp } from "@/lib/whatsapp.server";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type StoreRow = Tables<"store_settings">;
type CarrierRow = Tables<"shipping_carriers">;

type CarrierForm = {
  code: string;
  name: string;
  api_code: string;
  fixed_fee: string;
  free_shipping_threshold: string;
  is_active: boolean;
  is_default: boolean;
};

type DesiTierForm = {
  min_desi: string;
  max_desi: string;
  price: string;
};

function toCarrierForm(c: CarrierRow): CarrierForm {
  return {
    code: c.code,
    name: c.name,
    api_code: c.api_code ?? "",
    fixed_fee: String(c.fixed_fee ?? 0),
    free_shipping_threshold: String(c.free_shipping_threshold ?? 0),
    is_active: c.is_active,
    is_default: c.is_default,
  };
}

function formatError(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message?: unknown }).message);
  if (err && typeof err === "object") return JSON.stringify(err);
  return String(err);
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const str = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);

export const Route = createFileRoute("/admin/ayarlar")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search["tab"] === "string" ? search["tab"] : "genel",
  }),
  component: SettingsPage,
});

type GeliverStrategy = "cheapest" | "specific" | "manual";

const GELIVER_STRATEGIES: { value: GeliverStrategy; label: string }[] = [
  { value: "cheapest", label: "En Ucuz Teklif Otomatik" },
  { value: "specific", label: "Belirli Firma" },
  { value: "manual", label: "Manuel Sabit Ücret" },
];

const CURRENCIES = ["TRY", "USD", "EUR"] as const;

const DEFAULT_WHATSAPP_TEMPLATE =
  "Sayın {musteri_adi}, #{siparis_no} numaralı siparişiniz oluşturulmuştur. {tutar} tutarındaki ödemenizi aşağıdaki güvenli PayTR bağlantısından tamamlayabilirsiniz: {odeme_linki}";

/** Shipping provider options for white-label configuration */
const SHIPPING_PROVIDERS = [
  { value: "geliver", label: "Geliver — Yurtiçi, Aras, DHL eCommerce, HepsiJET, Kolay Gelsin" },
  { value: "kargonomi", label: "Kargonomi" },
  { value: "custom_webhook", label: "Özel REST Webhook" },
  { value: "navlungo", label: "Navlungo" },
  { value: "shipentegra", label: "ShipEntegra" },
  { value: "manual", label: "Özel / Manuel Desi Tablosu" },
] as const;

type ShippingProvider = (typeof SHIPPING_PROVIDERS)[number]["value"];

/** Shipping pricing mode options */
const SHIPPING_PRICING_MODES = [
  { value: "fixed", label: "Sabit Ücret" },
  { value: "live_api", label: "Canlı Desi API Teklifi" },
  { value: "manual_desi", label: "Manuel Desi Kademe Tablosu" },
] as const;

type ShippingPricingMode = (typeof SHIPPING_PRICING_MODES)[number]["value"];

/** Individual form state per section */
type GeneralForm = {
  store_name: string;
  currency: string;
  store_tagline: string;
  seo_title_template: string;
  seo_meta_description: string;
  logo_url: string | null;
  favicon_url: string | null;
  logo_height: number;
  header_logo_height: number;
  footer_logo_height: number;
  announcement_text: string;
  contact_phone: string;
  contact_email: string;
  company_address: string;
  company_tax_office: string;
  company_tax_number: string;
  map_coordinates: string;
  proforma_title: string;
  proforma_validity_days: string;
  proforma_terms_text: string;
  proforma_stamp_image_url: string;
  proforma_show_bank_accounts: boolean;
  show_product_sku: boolean;
  ga4_measurement_id: string;
  meta_pixel_id: string;
  meta_capi_access_token: string;
  meta_test_event_code: string;
};

type PaymentForm = {
  payment_provider: string;
  payment_test_mode: boolean;
  cod_enabled: boolean;
  transfer_enabled: boolean;
  paytr_link_enabled: boolean;
  paytr_link_description: string;
  paytr_api_mode: string;
  merchant_id: string;
  merchant_key: string;
  merchant_salt: string;
  bank_accounts: BankAccount[];
};

type ShippingForm = {
  shipping_fee: string;
  free_shipping_threshold: string;
  sender_address: string;
  // Geliver
  geliver_api_token: string;
  geliver_sender_address_id: string;
  geliver_strategy: GeliverStrategy;
  geliver_specific_carrier: string;
  // White-label shipping providers
  shipping_provider: ShippingProvider;
  shipping_pricing_mode: ShippingPricingMode;
  shipping_preferred_carrier: PreferredCarrier;
  security_margin_percent: string;
  packaging_buffer_try: string;
  free_shipping_max_desi: string;
  // Canlı API gönderici deposu
  sender_warehouse_name: string;
  sender_warehouse_phone: string;
  sender_warehouse_city: string;
  sender_warehouse_district: string;
  sender_warehouse_address: string;
  // Manuel desi kademe tablosu
  desi_tiers: DesiTierForm[];
  // Carrier table
  carriers: CarrierForm[];
};

type EmailForm = {
  email_provider: EmailProvider;
  resend_api_key: string;
  smtp_host: string;
  smtp_port: string;
  smtp_secure: boolean;
  smtp_user: string;
  smtp_pass: string;
  email_from_name: string;
  email_from_address: string;
  marketing_from_address: string;
};

type WhatsAppForm = {
  whatsapp_phone: string;
  whatsapp_floating_enabled: boolean;
  whatsapp_product_button_enabled: boolean;
  whatsapp_position: WhatsAppPosition;
  whatsapp_greeting: string;
  whatsapp_provider: string;
  whatsapp_api_url: string;
  whatsapp_api_key: string;
  whatsapp_instance: string;
  whatsapp_send_payment_link: boolean;
  whatsapp_send_order_paid: boolean;
  whatsapp_payment_template: string;
};

const emptyGeneral: GeneralForm = {
  store_name: DEFAULT_STORE_NAME,
  currency: "TRY",
  store_tagline: "",
  seo_title_template: "{page_title} | {store_name}",
  seo_meta_description: "",
  logo_url: null,
  favicon_url: null,
  logo_height: 40,
  header_logo_height: 40,
  footer_logo_height: 48,
  announcement_text: "",
  contact_phone: "",
  contact_email: "",
  company_address: "",
  company_tax_office: "",
  company_tax_number: "",
  map_coordinates: "",
  proforma_title: DEFAULT_PROFORMA_CONFIG.document_title,
  proforma_validity_days: String(DEFAULT_PROFORMA_CONFIG.validity_days),
  proforma_terms_text: DEFAULT_PROFORMA_CONFIG.terms_text,
  proforma_stamp_image_url: DEFAULT_PROFORMA_CONFIG.stamp_image_url,
  proforma_show_bank_accounts: DEFAULT_PROFORMA_CONFIG.show_bank_accounts,
  show_product_sku: true,
  ga4_measurement_id: "",
  meta_pixel_id: "",
  meta_capi_access_token: "",
  meta_test_event_code: "",
};

const emptyPayment: PaymentForm = {
  payment_provider: "off",
  payment_test_mode: true,
  cod_enabled: true,
  transfer_enabled: true,
  paytr_link_enabled: false,
  paytr_link_description: DEFAULT_PAYTR_LINK_DESCRIPTION,
  paytr_api_mode: "iframe_api",
  merchant_id: "",
  merchant_key: "",
  merchant_salt: "",
  bank_accounts: [],
};

const emptyShipping: ShippingForm = {
  shipping_fee: "0",
  free_shipping_threshold: "0",
  sender_address: "",
  geliver_api_token: "",
  geliver_sender_address_id: "",
  geliver_strategy: "cheapest",
  geliver_specific_carrier: "",
  shipping_provider: "geliver",
  shipping_pricing_mode: "fixed",
  shipping_preferred_carrier: "auto_cheapest",
  security_margin_percent: "10",
  packaging_buffer_try: "25",
  free_shipping_max_desi: "30",
  sender_warehouse_name: "",
  sender_warehouse_phone: "",
  sender_warehouse_city: "",
  sender_warehouse_district: "",
  sender_warehouse_address: "",
  desi_tiers: DEFAULT_DESI_TIERS.map((tier) => ({
    min_desi: String(tier.min_desi),
    max_desi: tier.max_desi == null ? "" : String(tier.max_desi),
    price: String(tier.price),
  })),
  carriers: [],
};

const emptyEmail: EmailForm = {
  email_provider: "smtp",
  resend_api_key: "",
  smtp_host: "",
  smtp_port: "587",
  smtp_secure: false,
  smtp_user: "",
  smtp_pass: "",
  email_from_name: "",
  email_from_address: "",
  marketing_from_address: "",
};

const emptyWhatsApp: WhatsAppForm = {
  whatsapp_phone: "",
  whatsapp_floating_enabled: false,
  whatsapp_product_button_enabled: false,
  whatsapp_position: "right",
  whatsapp_greeting: DEFAULT_WHATSAPP_GREETING,
  whatsapp_provider: "none",
  whatsapp_api_url: "",
  whatsapp_api_key: "",
  whatsapp_instance: "default",
  whatsapp_send_payment_link: true,
  whatsapp_send_order_paid: true,
  whatsapp_payment_template: DEFAULT_WHATSAPP_TEMPLATE,
};

function normalizeGeliverStrategy(value: string | null | undefined): GeliverStrategy {
  const v = (value ?? "").trim();
  return v === "specific" || v === "manual" ? v : "cheapest";
}

function normalizeShippingProvider(value: string | null | undefined): ShippingProvider {
  const v = (value ?? "").trim();
  if (v === "webhook" || v === "custom" || v === "custom_rest") return "custom_webhook";
  if (v === "manual_table" || v === "manual_desi" || v === "table") return "manual";
  return SHIPPING_PROVIDERS.some((p) => p.value === v) ? (v as ShippingProvider) : "geliver";
}

function normalizeShippingPricingMode(value: string | null | undefined): ShippingPricingMode {
  const v = (value ?? "").trim();
  // Eski kayıtlarla uyumluluk: "api" -> live_api, "manual_table" -> manual_desi
  if (v === "api") return "live_api";
  if (v === "manual_table") return "manual_desi";
  return SHIPPING_PRICING_MODES.some((p) => p.value === v) ? (v as ShippingPricingMode) : "fixed";
}

const LOGO_HEIGHT_MIN = 24;
const LOGO_HEIGHT_MAX = 120;
function clampLogoHeight(value: number): number {
  if (!Number.isFinite(value)) return 40;
  return Math.min(LOGO_HEIGHT_MAX, Math.max(LOGO_HEIGHT_MIN, Math.round(value)));
}

const money = (value: string): number | null => {
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

function toGeneralForm(d: StoreRow): GeneralForm {
  const hp = normalizeHomepage(d.homepage_config);
  const hpRaw = record(d.homepage_config);
  const proforma = proformaConfigFromTheme(d.theme_config);
  return {
    store_name: d.store_name,
    currency: d.currency ?? "TRY",
    store_tagline: hp.store_tagline,
    seo_title_template: hp.seo_title_template,
    seo_meta_description: hp.seo_meta_description,
    logo_url: d.logo_url ?? null,
    favicon_url: d.favicon_url ?? null,
    logo_height: d.logo_height ?? 40,
    header_logo_height: hp.header_logo_height,
    footer_logo_height: hp.footer_logo_height,
    announcement_text: d.announcement_text ?? "",
    contact_phone: d.contact_phone ?? "",
    contact_email: d.contact_email ?? "",
    company_address: hp.company_address,
    company_tax_office: str(hpRaw["company_tax_office"]),
    company_tax_number: str(hpRaw["company_tax_number"]),
    map_coordinates: hp.map_coordinates,
    proforma_title: proforma.document_title,
    proforma_validity_days: String(proforma.validity_days),
    proforma_terms_text: proforma.terms_text,
    proforma_stamp_image_url: proforma.stamp_image_url,
    proforma_show_bank_accounts: proforma.show_bank_accounts,
    show_product_sku: d.show_product_sku,
    ga4_measurement_id: d.ga4_measurement_id ?? "",
    meta_pixel_id: d.meta_pixel_id ?? "",
    meta_capi_access_token: d.meta_capi_access_token ?? "",
    meta_test_event_code: d.meta_test_event_code ?? "",
  };
}

function toPaymentForm(d: StoreRow): PaymentForm {
  const rawHomepage = record(d.homepage_config);
  const paymentSettings = record(rawHomepage["payment_settings"]);
  const rawTheme = record(d.theme_config);
  return {
    payment_provider: d.payment_provider,
    payment_test_mode: d.payment_test_mode,
    cod_enabled: d.cod_enabled,
    transfer_enabled: d.transfer_enabled,
    paytr_link_enabled: d.paytr_link_enabled,
    paytr_link_description: d.paytr_link_description || DEFAULT_PAYTR_LINK_DESCRIPTION,
    paytr_api_mode: str(rawTheme["paytr_api_mode"], "iframe_api"),
    merchant_id: str(paymentSettings["merchant_id"]),
    merchant_key: str(paymentSettings["merchant_key"]),
    merchant_salt: str(paymentSettings["merchant_salt"]),
    bank_accounts: normalizeBankAccounts(d.bank_accounts),
  };
}

function parseDesiTierForms(raw: unknown): DesiTierForm[] {
  if (Array.isArray(raw) && raw.length > 0) {
    const tiers = raw
      .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
      .map((row) => ({
        min_desi: row["min_desi"] == null ? "" : String(row["min_desi"]),
        max_desi: row["max_desi"] == null ? "" : String(row["max_desi"]),
        price: row["price"] == null ? "" : String(row["price"]),
      }));
    if (tiers.length > 0) return tiers;
  }
  return DEFAULT_DESI_TIERS.map((tier) => ({
    min_desi: String(tier.min_desi),
    max_desi: tier.max_desi == null ? "" : String(tier.max_desi),
    price: String(tier.price),
  }));
}

function toShippingForm(d: StoreRow): ShippingForm {
  const rawTheme = record(d.theme_config);
  const shippingConfig = record(rawTheme["shipping_config"]);
  const warehouse = record(shippingConfig["sender_warehouse"]);
  const pricingMode = normalizeShippingPricingMode(str(shippingConfig["pricing_mode"]));
  const provider = normalizeShippingProvider(str(shippingConfig["provider"]));
  return {
    shipping_fee: String(d.shipping_fee ?? 0),
    free_shipping_threshold: String(d.free_shipping_threshold ?? 0),
    sender_address: d.sender_address ?? "",
    geliver_api_token: d.geliver_api_token ?? "",
    geliver_sender_address_id: d.geliver_sender_address_id ?? "",
    geliver_strategy: normalizeGeliverStrategy(d.geliver_strategy),
    geliver_specific_carrier: d.geliver_specific_carrier ?? "",
    shipping_provider:
      pricingMode === "live_api" && provider !== "geliver" && provider !== "kargonomi" && provider !== "custom_webhook"
        ? "geliver"
        : provider,
    shipping_pricing_mode: pricingMode,
    shipping_preferred_carrier: normalizePreferredCarrier(
      shippingConfig["preferred_carrier"] ?? shippingConfig["preferredCarrier"],
    ),
    security_margin_percent: str(shippingConfig["security_margin_percent"], "10"),
    packaging_buffer_try: str(shippingConfig["packaging_buffer_try"], "25"),
    free_shipping_max_desi: str(shippingConfig["free_shipping_max_desi"], "30"),
    sender_warehouse_name: str(warehouse["name"]) || str(warehouse["sender_name"]),
    sender_warehouse_phone: str(warehouse["phone"]) || str(warehouse["sender_phone"]),
    sender_warehouse_city: str(warehouse["city"]) || str(warehouse["sender_city"]),
    sender_warehouse_district: str(warehouse["district"]) || str(warehouse["sender_district"]),
    sender_warehouse_address:
      str(warehouse["address"]) || str(warehouse["sender_address"]) || (d.sender_address ?? ""),
    desi_tiers: parseDesiTierForms(shippingConfig["desi_tiers"]),
    carriers: [],
  };
}

function toEmailForm(d: StoreRow): EmailForm {
  const provider = normalizeEmailProvider(d.email_provider);
  return {
    email_provider: provider === "resend" ? "resend" : "smtp",
    resend_api_key: d.resend_api_key ?? "",
    smtp_host: d.smtp_host ?? "",
    smtp_port: d.smtp_port != null ? String(d.smtp_port) : "587",
    smtp_secure: d.smtp_secure ?? false,
    smtp_user: d.smtp_user ?? "",
    smtp_pass: d.smtp_pass ?? "",
    email_from_name: d.email_from_name ?? "",
    email_from_address: d.email_from_address ?? "",
    marketing_from_address: d.marketing_from_address ?? "",
  };
}

function toWhatsAppForm(d: StoreRow): WhatsAppForm {
  const rawTheme = record(d.theme_config);
  return {
    whatsapp_phone: d.whatsapp_phone ?? "",
    whatsapp_floating_enabled: d.whatsapp_floating_enabled,
    whatsapp_product_button_enabled: d.whatsapp_product_button_enabled,
    whatsapp_position: normalizeWhatsAppPosition(d.whatsapp_position),
    whatsapp_greeting: d.whatsapp_greeting || DEFAULT_WHATSAPP_TEMPLATE,
    whatsapp_provider: str(rawTheme["whatsapp_provider"], "none"),
    whatsapp_api_url: str(rawTheme["whatsapp_api_url"]),
    whatsapp_api_key: str(rawTheme["whatsapp_api_key"]),
    whatsapp_instance: str(rawTheme["whatsapp_instance"], "default"),
    whatsapp_send_payment_link: rawTheme["whatsapp_send_payment_link"] !== false,
    whatsapp_send_order_paid: rawTheme["whatsapp_send_order_paid"] !== false,
    whatsapp_payment_template: str(rawTheme["whatsapp_payment_template"], DEFAULT_WHATSAPP_TEMPLATE),
  };
}

function SettingsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const search = useSearch({ from: "/admin/ayarlar" });
  const activeTab = search.tab ?? "genel";

  const { data: store, isLoading } = useQuery(adminSettingsQuery);
  const [callbackUrl, setCallbackUrl] = useState("");

  // Per-section form states
  const [general, setGeneral] = useState<GeneralForm>(emptyGeneral);
  const [payment, setPayment] = useState<PaymentForm>(emptyPayment);
  const [shipping, setShipping] = useState<ShippingForm>(emptyShipping);
  const [email, setEmail] = useState<EmailForm>(emptyEmail);
  const [whatsApp, setWhatsApp] = useState<WhatsAppForm>(emptyWhatsApp);

  // Test states
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testWhatsAppPhone, setTestWhatsAppPhone] = useState("");

  // Carrier panel state
  const [carriers, setCarriers] = useState<CarrierForm[]>([]);
  const [carriersLoading, setCarriersLoading] = useState(true);
  const [carriersError, setCarriersError] = useState<string | null>(null);

  // Load all forms when store data arrives
  useEffect(() => {
    if (store) {
      setGeneral(toGeneralForm(store));
      setPayment(toPaymentForm(store));
      setShipping(toShippingForm(store));
      setEmail(toEmailForm(store));
      setWhatsApp(toWhatsAppForm(store));
      setTestEmailTo(toGeneralForm(store).contact_email);
    }
  }, [store]);

  useEffect(() => {
    if (typeof window !== "undefined") setCallbackUrl(`${window.location.origin}/api/public/payment/paytr`);
  }, []);

  // Load carriers
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setCarriersLoading(true);
      setCarriersError(null);
      try {
        const { data, error } = await supabase.from("shipping_carriers").select("*").order("sort_order");
        if (error) throw error;
        if (!cancelled) setCarriers((data ?? []).map(toCarrierForm));
      } catch (e) {
        if (!cancelled) setCarriersError(formatError(e));
      } finally {
        if (!cancelled) setCarriersLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // Canlı kargo sağlayıcı ortam durumu (yalnızca Kargo sekmesinde)
  const shippingProviderStatus = useQuery({
    queryKey: ["admin", "shipping-provider-status"],
    queryFn: () => getShippingProviderStatus(),
    enabled: activeTab === "kargo",
    staleTime: 30_000,
    retry: false,
  });

  const testShippingConnection = useMutation({
    mutationFn: () => testShippingConnection(),
    onSuccess: (result) => {
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
      void shippingProviderStatus.refetch();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Generic setter for string fields
  const setField = <T extends Record<string, unknown>>(setter: React.Dispatch<React.SetStateAction<T>>, field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = e.target.value;
      setter((prev) => ({ ...prev, [field]: value }));
    };

  // ===== MUTATIONS PER SECTION =====

  // General
  const saveGeneral = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı");

      const ga4 = general.ga4_measurement_id.trim() ? normalizeGa4MeasurementId(general.ga4_measurement_id) : null;
      if (general.ga4_measurement_id.trim() && !ga4) throw new Error("Geçersiz GA4 Ölçüm Kimliği (örn. G-XXXXXXXXXX)");
      const meta = general.meta_pixel_id.trim() ? normalizeMetaPixelId(general.meta_pixel_id) : null;
      if (general.meta_pixel_id.trim() && !meta) throw new Error("Geçersiz Meta Pixel ID (yalnızca rakam olmalı)");

      const rawHomepage = record(store.homepage_config);
      const rawTheme = record(store.theme_config);
      const proformaConfig = normalizeProformaConfig({
        document_title: general.proforma_title,
        validity_days: general.proforma_validity_days,
        terms_text: general.proforma_terms_text,
        stamp_image_url: general.proforma_stamp_image_url,
        show_bank_accounts: general.proforma_show_bank_accounts,
      });

      const payload = {
        store_name: general.store_name.trim() || DEFAULT_STORE_NAME,
        currency: general.currency || "TRY",
        logo_url: general.logo_url,
        favicon_url: general.favicon_url,
        logo_height: clampLogoHeight(general.logo_height),
        announcement_text: general.announcement_text.trim() || null,
        contact_phone: general.contact_phone.trim() || null,
        contact_email: general.contact_email.trim() || null,
        show_product_sku: general.show_product_sku,
        ga4_measurement_id: ga4 || null,
        meta_pixel_id: meta || null,
        meta_capi_access_token: general.meta_capi_access_token.trim() || null,
        meta_test_event_code: general.meta_test_event_code.trim() || null,
        homepage_config: {
          ...rawHomepage,
          ...normalizeHomepage(store.homepage_config),
          store_tagline: general.store_tagline.trim(),
          seo_title_template: general.seo_title_template.trim(),
          seo_meta_description: general.seo_meta_description.trim(),
          company_address: general.company_address.trim(),
          company_tax_office: general.company_tax_office.trim(),
          company_tax_number: general.company_tax_number.trim(),
          map_coordinates: general.map_coordinates.trim(),
          header_logo_height: clampLogoHeight(general.header_logo_height),
          footer_logo_height: clampLogoHeight(general.footer_logo_height),
        } as unknown as NonNullable<Json>,
        theme_config: {
          ...rawTheme,
          ...normalizeTheme(store.theme_config),
          proforma_config: proformaConfig,
        } as unknown as NonNullable<Json>,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Genel ayarlar kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Payment
  const savePayment = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı");

      const accounts = payment.bank_accounts.filter((a) => !isBlankBankAccount(a)).map(cleanBankAccount);
      for (const a of accounts) {
        const problem = bankAccountError(a);
        if (problem) throw new Error(problem);
      }
      if (payment.payment_provider === "off" && !payment.cod_enabled && !payment.transfer_enabled && !payment.paytr_link_enabled) {
        throw new Error("En az bir ödeme yöntemi açık olmalı");
      }

      const rawHomepage = record(store.homepage_config);
      const rawTheme = record(store.theme_config);

      const payload = {
        payment_provider: payment.payment_provider,
        payment_test_mode: payment.payment_test_mode,
        cod_enabled: payment.cod_enabled,
        transfer_enabled: payment.transfer_enabled,
        paytr_link_enabled: payment.paytr_link_enabled,
        paytr_link_description: payment.paytr_link_description.trim() || DEFAULT_PAYTR_LINK_DESCRIPTION,
        bank_accounts: accounts,
        homepage_config: {
          ...rawHomepage,
          ...normalizeHomepage(store.homepage_config),
          payment_settings: {
            merchant_id: payment.merchant_id.trim(),
            merchant_key: payment.merchant_key.trim(),
            merchant_salt: payment.merchant_salt.trim(),
          },
        } as unknown as NonNullable<Json>,
        theme_config: {
          ...rawTheme,
          ...normalizeTheme(store.theme_config),
          paytr_api_mode: payment.paytr_api_mode,
        } as unknown as NonNullable<Json>,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Ödeme ayarları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Shipping
  const saveShipping = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı");

      const fee = money(shipping.shipping_fee);
      if (fee === null) throw new Error("Geçersiz kargo ücreti");
      const threshold = money(shipping.free_shipping_threshold);
      if (threshold === null) throw new Error("Geçersiz ücretsiz kargo barajı");

      const margin = Number(shipping.security_margin_percent.replace(",", "."));
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) throw new Error("Güvenlik marjı 0-100 arası olmalı");

      const packaging = money(shipping.packaging_buffer_try);
      if (packaging === null) throw new Error("Geçersiz paketleme tamponu");

      const maxDesi = Number(shipping.free_shipping_max_desi);
      if (!Number.isFinite(maxDesi) || maxDesi < 0) throw new Error("Geçersiz maksimum desi");

      // Validate carrier table if pricing mode is manual desi
      if (shipping.shipping_pricing_mode === "manual_desi" && shipping.carriers.length === 0 && shipping.desi_tiers.length === 0) {
        throw new Error("Manuel desi tablosu modunda en az bir kargo firması veya desi kademesi gerekli");
      }

      const desiTiers = shipping.desi_tiers
        .filter((tier) => tier.min_desi.trim() !== "" || tier.price.trim() !== "")
        .map((tier, index) => {
          const min = Number(tier.min_desi.replace(",", "."));
          if (!Number.isFinite(min) || min < 0) throw new Error(`${index + 1}. desi kademesi: minimum desi geçersiz`);
          const max = tier.max_desi.trim() === "" ? null : Number(tier.max_desi.replace(",", "."));
          if (max !== null && (!Number.isFinite(max) || max < min)) throw new Error(`${index + 1}. desi kademesi: maksimum desi geçersiz`);
          const price = money(tier.price);
          if (price === null) throw new Error(`${index + 1}. desi kademesi: ücret geçersiz`);
          return { min_desi: min, max_desi: max, price };
        })
        .sort((a, b) => a.min_desi - b.min_desi);

      const rawTheme = record(store.theme_config);
      const existingShippingConfig = record(rawTheme["shipping_config"]);
      const existingWarehouse = record(existingShippingConfig["sender_warehouse"]);

      const payload = {
        shipping_fee: fee,
        free_shipping_threshold: threshold,
        sender_address: shipping.sender_address.trim() || null,
        geliver_api_token: shipping.geliver_api_token.trim() || null,
        geliver_sender_address_id: shipping.geliver_sender_address_id.trim() || null,
        geliver_strategy: shipping.geliver_strategy,
        geliver_specific_carrier: shipping.geliver_strategy === "specific" ? shipping.geliver_specific_carrier.trim() || null : null,
        theme_config: {
          ...rawTheme,
          ...normalizeTheme(store.theme_config),
          shipping_config: {
            ...existingShippingConfig,
            provider: shipping.shipping_provider,
            pricing_mode: shipping.shipping_pricing_mode,
            preferred_carrier: shipping.shipping_preferred_carrier,
            security_margin_percent: margin,
            packaging_buffer_try: packaging,
            free_shipping_max_desi: maxDesi,
            desi_tiers: desiTiers,
            sender_warehouse: {
              ...existingWarehouse,
              name: shipping.sender_warehouse_name.trim(),
              phone: shipping.sender_warehouse_phone.trim(),
              city: shipping.sender_warehouse_city.trim(),
              district: shipping.sender_warehouse_district.trim(),
              address: shipping.sender_warehouse_address.trim(),
            },
          },
        } as unknown as NonNullable<Json>,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;

      // Also save carrier table if present
      if (shipping.carriers.length > 0) {
        const parsed = shipping.carriers.map((c) => {
          const cFee = money(c.fixed_fee);
          const cThreshold = money(c.free_shipping_threshold);
          if (cFee === null) throw new Error(`${c.name}: sabit kargo ücreti geçersiz`);
          if (cThreshold === null) throw new Error(`${c.name}: ücretsiz kargo barajı geçersiz`);
          if (c.is_default && !c.is_active) throw new Error("Varsayılan kargo firması pasif yapılamaz");
          return {
            code: c.code,
            payload: {
              name: c.name,
              api_code: c.api_code.trim(),
              fixed_fee: cFee,
              free_shipping_threshold: cThreshold,
              is_active: c.is_active,
              is_default: c.is_default,
            },
          };
        });
        if (!parsed.some((p) => p.payload.is_default)) throw new Error("Bir varsayılan kargo firması seçin");
        const ordered = [...parsed.filter((p) => !p.payload.is_default), ...parsed.filter((p) => p.payload.is_default)];
        for (const p of ordered) {
          const { error: carrierError } = await supabase.from("shipping_carriers").update(p.payload).eq("code", p.code);
          if (carrierError) throw carrierError;
        }
      }
    },
    onSuccess: async () => {
      toast.success("Kargo ayarları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await qc.invalidateQueries({ queryKey: ["admin", "shipping-carriers"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Email
  const saveEmail = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı");

      const smtpPort = Number(email.smtp_port);
      if (!Number.isFinite(smtpPort) || smtpPort <= 0) throw new Error("Geçersiz SMTP portu");

      const payload = {
        email_provider: email.email_provider,
        resend_api_key: email.resend_api_key.trim() || null,
        smtp_host: email.smtp_host.trim() || null,
        smtp_port: smtpPort,
        smtp_secure: email.smtp_secure,
        smtp_user: email.smtp_user.trim() || null,
        smtp_pass: email.smtp_pass.trim() || null,
        email_from_name: email.email_from_name.trim() || null,
        email_from_address: email.email_from_address.trim() || null,
        marketing_from_address: email.marketing_from_address.trim() || null,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("E-posta ayarları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // WhatsApp
  const saveWhatsApp = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı");

      const whatsappPhone = whatsApp.whatsapp_phone.trim() ? normalizeStoreWhatsappPhone(whatsApp.whatsapp_phone) : null;
      if (whatsApp.whatsapp_phone.trim() && !whatsappPhone) throw new Error("WhatsApp numarası 905XXXXXXXXX biçiminde olmalı");
      if ((whatsApp.whatsapp_floating_enabled || whatsApp.whatsapp_product_button_enabled) && !whatsappPhone) throw new Error("WhatsApp butonları için telefon numarası girin");
      if (whatsApp.whatsapp_greeting.length > 300) throw new Error("WhatsApp karşılama mesajı en fazla 300 karakter olabilir");

      const rawTheme = record(store.theme_config);

      const payload = {
        whatsapp_phone: whatsappPhone,
        whatsapp_floating_enabled: whatsApp.whatsapp_floating_enabled,
        whatsapp_product_button_enabled: whatsApp.whatsapp_product_button_enabled,
        whatsapp_position: whatsApp.whatsapp_position,
        whatsapp_greeting: whatsApp.whatsapp_greeting.trim() || DEFAULT_WHATSAPP_GREETING,
        theme_config: {
          ...rawTheme,
          ...normalizeTheme(store.theme_config),
          whatsapp_provider: whatsApp.whatsapp_provider,
          whatsapp_api_url: whatsApp.whatsapp_api_url.trim(),
          whatsapp_api_key: whatsApp.whatsapp_api_key.trim(),
          whatsapp_instance: whatsApp.whatsapp_instance.trim() || "default",
          whatsapp_send_payment_link: whatsApp.whatsapp_send_payment_link,
          whatsapp_send_order_paid: whatsApp.whatsapp_send_order_paid,
          whatsapp_payment_template: whatsApp.whatsapp_payment_template.trim(),
        } as unknown as NonNullable<Json>,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("WhatsApp ayarları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Test mutations
  const testEmail = useMutation({
    mutationFn: async () => {
      const to = testEmailTo.trim();
      if (!to) throw new Error("Alıcı e-posta adresi girin");
      const result = await sendTestEmail({ data: { to } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => toast.success("Test e-postası gönderildi"),
    onError: (e) => toast.error(formatError(e)),
  });

  const testWhatsApp = useMutation({
    mutationFn: async () => {
      const phone = testWhatsAppPhone.trim();
      if (!phone) throw new Error("Test WhatsApp numarası girin");
      const result = await sendTestWhatsApp({ data: { phone } });
      if (!result.ok) throw new Error("Test mesajı gönderilemedi");
      return result;
    },
    onSuccess: () => toast.success("Test WhatsApp mesajı gönderildi"),
    onError: (e) => toast.error(formatError(e)),
  });

  // Carrier panel mutations
  const carrierUpdate = (code: string, patch: Partial<CarrierForm>) =>
    setCarriers((list) => list.map((c) => (c.code === code ? { ...c, ...patch } : c)));

  const saveCarriers = useMutation({
    mutationFn: async () => {
      const parsed = carriers.map((c) => {
        const fee = money(c.fixed_fee);
        const threshold = money(c.free_shipping_threshold);
        if (fee === null) throw new Error(`${c.name}: sabit kargo ücreti geçersiz`);
        if (threshold === null) throw new Error(`${c.name}: ücretsiz kargo barajı geçersiz`);
        if (c.is_default && !c.is_active) throw new Error("Varsayılan kargo firması pasif yapılamaz");
        return {
          code: c.code,
          payload: {
            name: c.name,
            api_code: c.api_code.trim(),
            fixed_fee: fee,
            free_shipping_threshold: threshold,
            is_active: c.is_active,
            is_default: c.is_default,
          },
        };
      });
      if (!parsed.some((p) => p.payload.is_default)) throw new Error("Bir varsayılan kargo firması seçin");
      const ordered = [...parsed.filter((p) => !p.payload.is_default), ...parsed.filter((p) => p.payload.is_default)];
      for (const p of ordered) {
        const { error } = await supabase.from("shipping_carriers").update(p.payload).eq("code", p.code);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success("Kargo firmaları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["admin", "shipping-carriers"] });
      await qc.invalidateQueries({ queryKey: adminSettingsQuery.queryKey });
      await qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e) => toast.error(formatError(e)),
  });

  // Save button disabled states
  const generalDisabled = saveGeneral.isPending || isLoading || !store;
  const paymentDisabled = savePayment.isPending || isLoading || !store;
  const shippingDisabled = saveShipping.isPending || isLoading || !store;
  const emailDisabled = saveEmail.isPending || isLoading || !store;
  const whatsAppDisabled = saveWhatsApp.isPending || isLoading || !store;

  return (
    <div>
      <AdminPageHeader title="Mağaza Ayarları" description="Marka kimliği, iletişim, ödeme, kargo, e-posta ve WhatsApp entegrasyonları." />
      {!isLoading && !store && (
        <Card className="mt-4 border-destructive/40">
          <CardContent className="p-6 text-sm text-destructive">
            Mağaza ayarları kaydı bulunamadı. Sayfa otomatik olarak yeni kayıt oluşturmaz; lütfen veritabanındaki mevcut kaydı kontrol edin.
          </CardContent>
        </Card>
      )}
      <Tabs value={activeTab} onValueChange={(t) => router.navigate({ to: "/admin/ayarlar", search: { tab: t }, replace: true })} className="mt-2">
        <TabsList className="flex-wrap">
          <TabsTrigger value="genel">Genel</TabsTrigger>
          <TabsTrigger value="odeme">Ödeme</TabsTrigger>
          <TabsTrigger value="kargo">Kargo</TabsTrigger>
          <TabsTrigger value="eposta">E-posta</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
        </TabsList>

        {/* ===== GENEL ===== */}
        <TabsContent value="genel" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Marka Kimliği</CardTitle>
              <CardDescription>Mağaza adı, para birimi, duyuru ve logolar.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="store-name" label="Mağaza / Marka Adı"><Input id="store-name" value={general.store_name} onChange={setField(setGeneral, "store_name")} placeholder="örn. Meta Tedarik" /></F>
              <div className="space-y-2">
                <Label htmlFor="currency">Para Birimi</Label>
                <Select value={general.currency} onValueChange={(v) => setGeneral((s) => ({ ...s, currency: v }))}>
                  <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                  <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <F id="announcement" label="Üst Duyuru Barı Metni"><Textarea id="announcement" rows={2} value={general.announcement_text} onChange={setField(setGeneral, "announcement_text")} placeholder="Kampanyaları burada duyurun..." /></F>
              </div>
              <F id="contact-email" label="İletişim E-postası"><Input id="contact-email" type="email" value={general.contact_email} onChange={setField(setGeneral, "contact_email")} /></F>
              <F id="contact-phone" label="İletişim Telefonu"><Input id="contact-phone" value={general.contact_phone} onChange={setField(setGeneral, "contact_phone")} /></F>
              <div className="grid gap-6 rounded-lg border p-4 sm:col-span-2 sm:grid-cols-2">
                <div className="space-y-4">
                  <Label>Ana Logo</Label>
                  <ImageUploadField folder="store" value={general.logo_url} onChange={(url) => setGeneral((s) => ({ ...s, logo_url: url }))} />
                </div>
                <div className="space-y-4">
                  <Label>Favicon (tarayıcı sekmesi)</Label>
                  <ImageUploadField folder="store" value={general.favicon_url} onChange={(url) => setGeneral((s) => ({ ...s, favicon_url: url }))} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="logo-height">Logo Yüksekliği (px)</Label>
                <Input
                  id="logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={general.logo_height}
                  onChange={(e) => setGeneral((s) => ({ ...s, logo_height: Number(e.target.value) }))}
                  onBlur={() => setGeneral((s) => ({ ...s, logo_height: clampLogoHeight(s.logo_height) }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="header-logo-height">Header Logo Yüksekliği (px)</Label>
                <Input
                  id="header-logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={general.header_logo_height}
                  onChange={(e) => setGeneral((s) => ({ ...s, header_logo_height: Number(e.target.value) }))}
                  onBlur={() => setGeneral((s) => ({ ...s, header_logo_height: clampLogoHeight(s.header_logo_height) }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="footer-logo-height">Footer Logo Yüksekliği (px)</Label>
                <Input
                  id="footer-logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={general.footer_logo_height}
                  onChange={(e) => setGeneral((s) => ({ ...s, footer_logo_height: Number(e.target.value) }))}
                  onBlur={() => setGeneral((s) => ({ ...s, footer_logo_height: clampLogoHeight(s.footer_logo_height) }))}
                />
              </div>
              <div className="sm:col-span-2">
                <Toggle label="Ürün kartlarında ve detayda SKU göster" checked={general.show_product_sku} onChange={(v) => setGeneral((s) => ({ ...s, show_product_sku: v }))} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>SEO & Pazarlama</CardTitle>
              <CardDescription>Slogan, arama motoru metinleri ve reklam ölçüm kimlikleri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="store-tagline" label="Kısa Slogan / Alt Başlık"><Input id="store-tagline" value={general.store_tagline} onChange={setField(setGeneral, "store_tagline")} placeholder="Kurumsal Tedarik ve B2B Çözümleri" /></F>
              <F id="seo-title" label="Başlık Şablonu"><Input id="seo-title" value={general.seo_title_template} onChange={setField(setGeneral, "seo_title_template")} placeholder="{page_title} | {store_name}" /></F>
              <div className="sm:col-span-2">
                <F id="seo-desc" label="Meta Açıklaması"><Textarea id="seo-desc" rows={2} value={general.seo_meta_description} onChange={setField(setGeneral, "seo_meta_description")} /></F>
              </div>
              <F id="ga4" label="Google Analytics 4 (GA4) ID"><Input id="ga4" value={general.ga4_measurement_id} onChange={setField(setGeneral, "ga4_measurement_id")} placeholder="G-XXXXXXXXXX" /></F>
              <F id="meta-pixel" label="Meta Pixel ID"><Input id="meta-pixel" value={general.meta_pixel_id} onChange={setField(setGeneral, "meta_pixel_id")} placeholder="1234567890" /></F>
              <F id="meta-capi" label="Meta Conversions API Token"><Input id="meta-capi" type="password" value={general.meta_capi_access_token} onChange={setField(setGeneral, "meta_capi_access_token")} autoComplete="off" /></F>
              <F id="meta-test" label="Meta Test Event Kodu"><Input id="meta-test" value={general.meta_test_event_code} onChange={setField(setGeneral, "meta_test_event_code")} /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>İletişim & Konum</CardTitle>
              <CardDescription>Açık adres, vergi bilgileri ve harita koordinatları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <F id="company-address" label="Açık Adres"><Textarea id="company-address" rows={2} value={general.company_address} onChange={setField(setGeneral, "company_address")} placeholder="Şirket açık adresi..." /></F>
              </div>
              <F id="company-tax-office" label="Vergi Dairesi (proforma teklif)"><Input id="company-tax-office" value={general.company_tax_office} onChange={setField(setGeneral, "company_tax_office")} placeholder="Örn. Beşiktaş" /></F>
              <F id="company-tax-number" label="Vergi No / TCKN (proforma teklif)"><Input id="company-tax-number" inputMode="numeric" maxLength={11} value={general.company_tax_number} onChange={setField(setGeneral, "company_tax_number")} placeholder="VKN veya TCKN" /></F>
              <F id="map-coords" label="Harita Koordinatı (Enlem, Boylam)"><Input id="map-coords" value={general.map_coordinates} onChange={setField(setGeneral, "map_coordinates")} placeholder="41.024567, 29.123456" /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Proforma Teklif Ayarları</CardTitle>
              <CardDescription>
                Proforma belgesinin başlığı, geçerlilik süresi, şartları ve kaşe görseli.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="proforma-title" label="Belge Başlığı">
                <Input
                  id="proforma-title"
                  value={general.proforma_title}
                  onChange={setField(setGeneral, "proforma_title")}
                  placeholder={DEFAULT_PROFORMA_CONFIG.document_title}
                />
              </F>
              <F id="proforma-validity" label="Varsayılan Geçerlilik Süresi (Gün)">
                <Input
                  id="proforma-validity"
                  type="number"
                  min={1}
                  max={365}
                  value={general.proforma_validity_days}
                  onChange={setField(setGeneral, "proforma_validity_days")}
                />
              </F>
              <div className="sm:col-span-2">
                <F id="proforma-terms" label="Teklif Şartları ve Teslimat Notları">
                  <Textarea
                    id="proforma-terms"
                    rows={4}
                    value={general.proforma_terms_text}
                    onChange={setField(setGeneral, "proforma_terms_text")}
                    placeholder="Ödeme, teslimat, stok ve fiyat geçerliliği ile ilgili notlar..."
                  />
                </F>
              </div>
              <div className="sm:col-span-2">
                <F id="proforma-stamp" label="Kaşe / İmza Görsel URL'i (opsiyonel)">
                  <Input
                    id="proforma-stamp"
                    value={general.proforma_stamp_image_url}
                    onChange={setField(setGeneral, "proforma_stamp_image_url")}
                    placeholder="https://.../kase.png"
                  />
                </F>
              </div>
              <div className="sm:col-span-2">
                <Toggle
                  label="Proformada banka / IBAN bilgilerini göster"
                  checked={general.proforma_show_bank_accounts}
                  onChange={(value) =>
                    setGeneral((current) => ({ ...current, proforma_show_bank_accounts: value }))
                  }
                />
              </div>
            </CardContent>
          </Card>

          <SaveBar onSave={() => saveGeneral.mutate()} disabled={generalDisabled} pending={saveGeneral.isPending} label="Genel Ayarları Kaydet" />
        </TabsContent>

        {/* ===== ÖDEME ===== */}
        <TabsContent value="odeme" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Ödeme Yöntemleri</CardTitle>
              <CardDescription>Müşterilere sunulan ödeme seçenekleri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="payment-provider">Aktif Sanal POS Sağlayıcısı</Label>
                <Select value={payment.payment_provider} onValueChange={(v) => setPayment((s) => ({ ...s, payment_provider: v }))}>
                  <SelectTrigger id="payment-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Kapalı</SelectItem>
                    <SelectItem value="iyzico">iyzico</SelectItem>
                    <SelectItem value="paytr">PayTR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Toggle label="Test modu (Sandbox)" checked={payment.payment_test_mode} onChange={(v) => setPayment((s) => ({ ...s, payment_test_mode: v }))} />
              <Toggle label="Kapıda Ödeme" checked={payment.cod_enabled} onChange={(v) => setPayment((s) => ({ ...s, cod_enabled: v }))} />
              <Toggle label="Havale / EFT" checked={payment.transfer_enabled} onChange={(v) => setPayment((s) => ({ ...s, transfer_enabled: v }))} />
              <div className="space-y-3 rounded-md border p-4 sm:col-span-2">
                <Toggle label="PayTR Ödeme Linki" hint="API onaylanana kadar manuel link ile satış yapın." checked={payment.paytr_link_enabled} onChange={(v) => setPayment((s) => ({ ...s, paytr_link_enabled: v }))} />
                <F id="paytr-link-desc" label="Ödeme Linki Açıklaması">
                  <Textarea id="paytr-link-desc" rows={2} maxLength={300} value={payment.paytr_link_description} onChange={setField(setPayment, "paytr_link_description")} />
                </F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sanal POS / PayTR Yapılandırması</CardTitle>
              <CardDescription>API modu, mağaza kimlik bilgileri ve bildirim adresi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="paytr-api-mode">PayTR API Modu</Label>
                <Select value={payment.paytr_api_mode} onValueChange={(v) => setPayment((s) => ({ ...s, paytr_api_mode: v }))}>
                  <SelectTrigger id="paytr-api-mode"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="iframe_api">iframe_api (API tabanlı iframe ödeme)</SelectItem>
                    <SelectItem value="link_api">link_api (API tabanlı ödeme linki)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <F id="merchant-id" label="Mağaza No (merchant_id)"><Input id="merchant-id" value={payment.merchant_id} onChange={setField(setPayment, "merchant_id")} autoComplete="off" /></F>
              <F id="merchant-key" label="Mağaza Parolası (merchant_key)"><Input id="merchant-key" type="password" value={payment.merchant_key} onChange={setField(setPayment, "merchant_key")} autoComplete="new-password" /></F>
              <F id="merchant-salt" label="Mağaza Gizli Anahtarı (merchant_salt)"><Input id="merchant-salt" type="password" value={payment.merchant_salt} onChange={setField(setPayment, "merchant_salt")} autoComplete="new-password" /></F>
              <F id="callback-url" label="Callback / Bildirim URL (salt okunur)"><Input id="callback-url" value={callbackUrl} readOnly disabled /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Banka Hesapları</CardTitle>
              <CardDescription>Havale/EFT için kullanılacak banka bilgileri.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">Kayıtlı Hesaplar</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setPayment((s) => ({ ...s, bank_accounts: [...s.bank_accounts, emptyBankAccount()] }))}><Plus className="mr-1 h-4 w-4" /> Hesap ekle</Button>
              </div>
              {payment.bank_accounts.map((a, i) => {
                const upd = (patch: Partial<BankAccount>) =>
                  setPayment((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
                return (
                  <div key={i} className="grid gap-3 rounded-md bg-muted/40 p-4 sm:grid-cols-2">
                    <Input aria-label="Banka adı" placeholder="Banka adı" value={a.bank_name} onChange={(e) => upd({ bank_name: e.target.value })} />
                    <Input aria-label="Hesap sahibi" placeholder="Hesap sahibi" value={a.account_holder} onChange={(e) => upd({ account_holder: e.target.value })} />
                    <Input aria-label="IBAN" placeholder="IBAN" value={a.iban} onChange={(e) => upd({ iban: e.target.value })} className="font-mono sm:col-span-2" />
                    <div className="flex gap-2 sm:col-span-2">
                      <Select value={a.currency} onValueChange={(v) => setPayment((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, currency: v as BankCurrency } : b)) }))}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>{BANK_CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button type="button" size="icon" variant="ghost" onClick={() => setPayment((s) => ({ ...s, bank_accounts: s.bank_accounts.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </div>
                );
              })}
              {!payment.bank_accounts.length && <p className="text-xs text-muted-foreground">Henüz banka hesabı eklenmedi.</p>}
            </CardContent>
          </Card>

          <SaveBar onSave={() => savePayment.mutate()} disabled={paymentDisabled} pending={savePayment.isPending} label="Ödeme Ayarlarını Kaydet" />
        </TabsContent>

        {/* ===== KARGO ===== */}
        <TabsContent value="kargo" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Kargo & Teslimat Temel Ayarlar</CardTitle>
              <CardDescription>Kargo ücreti, ücretsiz kargo barajı ve gönderici adresi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="shipping-fee" label="Kargo Ücreti (TL)"><Input id="shipping-fee" inputMode="decimal" value={shipping.shipping_fee} onChange={setField(setShipping, "shipping_fee")} /></F>
              <F id="free-shipping" label="Ücretsiz Kargo Barajı (TL)"><Input id="free-shipping" inputMode="decimal" value={shipping.free_shipping_threshold} onChange={setField(setShipping, "free_shipping_threshold")} /></F>
              <div className="sm:col-span-2">
                <F id="sender-address" label="Gönderici Adresi (kargo etiketi)"><Textarea id="sender-address" rows={2} value={shipping.sender_address} onChange={setField(setShipping, "sender_address")} placeholder="Depo / kargo çıkış adresi" /></F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>White-Label Kargo Sağlayıcı & Hesaplama Modu</CardTitle>
              <CardDescription>Kargo API sağlayıcısı, ücretlendirme stratejisi ve güvenlik marjları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="shipping-provider">Kargo Sağlayıcı</Label>
                <Select value={shipping.shipping_provider} onValueChange={(v) => setShipping((s) => ({ ...s, shipping_provider: normalizeShippingProvider(v) }))}>
                  <SelectTrigger id="shipping-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(shipping.shipping_pricing_mode === "live_api"
                      ? SHIPPING_PROVIDERS.filter((p) => p.value === "geliver" || p.value === "kargonomi" || p.value === "custom_webhook")
                      : SHIPPING_PROVIDERS
                    ).map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="shipping-pricing-mode">Kargo Ücretlendirme Modu</Label>
                <Select
                  value={shipping.shipping_pricing_mode}
                  onValueChange={(v) => {
                    const mode = normalizeShippingPricingMode(v);
                    setShipping((s) => ({
                      ...s,
                      shipping_pricing_mode: mode,
                      shipping_provider:
                        mode === "live_api" && !["geliver", "kargonomi", "custom_webhook"].includes(s.shipping_provider)
                          ? "geliver"
                          : s.shipping_provider,
                    }));
                  }}
                >
                  <SelectTrigger id="shipping-pricing-mode"><SelectValue /></SelectTrigger>
                  <SelectContent>{SHIPPING_PRICING_MODES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <F id="security-margin" label="Güvenlik Marjı (%)">
                <Input id="security-margin" inputMode="decimal" value={shipping.security_margin_percent} onChange={setField(setShipping, "security_margin_percent")} placeholder="10" />
              </F>
              <F id="packaging-buffer" label="Sabit Paketleme / Operasyon Tamponu (₺)">
                <Input id="packaging-buffer" inputMode="decimal" value={shipping.packaging_buffer_try} onChange={setField(setShipping, "packaging_buffer_try")} placeholder="25" />
              </F>
              <F id="free-shipping-max-desi" label="Ücretsiz Kargo Maksimum Desi Sınırı">
                <Input id="free-shipping-max-desi" inputMode="decimal" value={shipping.free_shipping_max_desi} onChange={setField(setShipping, "free_shipping_max_desi")} placeholder="30" />
              </F>

              <p className="text-xs text-muted-foreground sm:col-span-2">
                <b>Mantık:</b> Müşteri sepet tutarı ücretsiz kargo barajını geçse bile, hesaplanan toplam desi <b>{shipping.free_shipping_max_desi}</b> değerini aşarsa kargo ücreti yansıtılır.
                Güvenlik marjı (%), canlı API veya tablo fiyatının üzerine eklenen tampondur. Paketleme tamponu (₺) sipariş başına sabit eklenir.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Desi Kademe Tablosu</CardTitle>
                  <CardDescription>Manuel desi modunda toplam sipariş desisine karşılık gelen kargo ücretleri.</CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setShipping((s) => ({
                      ...s,
                      desi_tiers: [...s.desi_tiers, { min_desi: "", max_desi: "", price: "" }],
                    }))
                  }
                >
                  <Plus className="mr-2 h-4 w-4" /> Kademe Ekle
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 p-6">
              <div className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[1fr_1fr_1fr_2.5rem]">
                <span>Min. Desi</span>
                <span>Maks. Desi (boş = sınırsız)</span>
                <span>Kargo Ücreti (₺)</span>
                <span />
              </div>
              {shipping.desi_tiers.map((tier, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_2.5rem]">
                  <Input
                    aria-label={`${index + 1}. kademe minimum desi`}
                    inputMode="decimal"
                    value={tier.min_desi}
                    onChange={(e) =>
                      setShipping((s) => ({
                        ...s,
                        desi_tiers: s.desi_tiers.map((t, k) => (k === index ? { ...t, min_desi: e.target.value } : t)),
                      }))
                    }
                    placeholder="0"
                  />
                  <Input
                    aria-label={`${index + 1}. kademe maksimum desi`}
                    inputMode="decimal"
                    value={tier.max_desi}
                    onChange={(e) =>
                      setShipping((s) => ({
                        ...s,
                        desi_tiers: s.desi_tiers.map((t, k) => (k === index ? { ...t, max_desi: e.target.value } : t)),
                      }))
                    }
                    placeholder="Sınırsız"
                  />
                  <Input
                    aria-label={`${index + 1}. kademe kargo ücreti`}
                    inputMode="decimal"
                    value={tier.price}
                    onChange={(e) =>
                      setShipping((s) => ({
                        ...s,
                        desi_tiers: s.desi_tiers.map((t, k) => (k === index ? { ...t, price: e.target.value } : t)),
                      }))
                    }
                    placeholder="0,00"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${index + 1}. kademeyi kaldır`}
                    onClick={() =>
                      setShipping((s) => ({ ...s, desi_tiers: s.desi_tiers.filter((_, k) => k !== index) }))
                    }
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
              {shipping.desi_tiers.length === 0 && (
                <p className="text-sm text-muted-foreground">Kademe yok. Boş bırakılırsa varsayılan desi tablosu kullanılır.</p>
              )}
              <p className="text-xs text-muted-foreground">
                Toplam desi, sepetteki her satırın <b>adet × ürün desisi</b> toplamıdır. En üst kademeyi aşan desilerde son kademe ücreti uygulanır.
              </p>
            </CardContent>
          </Card>

          {shipping.shipping_pricing_mode === "live_api" && (
            <Card>
              <CardHeader>
                <CardTitle>Canlı Kargo API & Gönderici Deposu</CardTitle>
                <CardDescription>
                  API anahtarı ve uç nokta yalnızca sunucu ortam değişkenlerinden okunur
                  (SHIPPING_API_KEY, SHIPPING_API_BASE_URL).
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                  <span className="text-sm font-medium">Ortam Durumu:</span>
                  {shippingProviderStatus.isLoading ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" /> Kontrol ediliyor
                    </span>
                  ) : shippingProviderStatus.data?.configured ? (
                    <span className="inline-flex items-center rounded-full border border-success/40 bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">
                      API Anahtarı Bağlı
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">
                      SHIPPING_API_KEY Eksik
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => testShippingConnection.mutate()}
                    disabled={testShippingConnection.isPending || saveShipping.isPending}
                  >
                    {testShippingConnection.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Bağlantıyı Test Et
                  </Button>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="shipping-preferred-carrier">Varsayılan Taşıyıcı Tercihi</Label>
                  <Select
                    value={shipping.shipping_preferred_carrier}
                    onValueChange={(v) =>
                      setShipping((s) => ({ ...s, shipping_preferred_carrier: normalizePreferredCarrier(v) }))
                    }
                  >
                    <SelectTrigger id="shipping-preferred-carrier"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PREFERRED_CARRIERS.map((carrier) => (
                        <SelectItem key={carrier.value} value={carrier.value}>{carrier.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Sipariş detayında farklı bir taşıyıcı seçilmezse bu tercih kullanılır. Otomatik seçenek en ucuz teklifi alır.
                  </p>
                </div>

                <F id="sender-warehouse-name" label="Depo Adı">
                  <Input id="sender-warehouse-name" value={shipping.sender_warehouse_name} onChange={setField(setShipping, "sender_warehouse_name")} placeholder="Merkez Depo" />
                </F>
                <F id="sender-warehouse-phone" label="Depo Telefonu">
                  <Input id="sender-warehouse-phone" value={shipping.sender_warehouse_phone} onChange={setField(setShipping, "sender_warehouse_phone")} placeholder="0850 000 00 00" />
                </F>
                <F id="sender-warehouse-city" label="Çıkış İli">
                  <Input id="sender-warehouse-city" value={shipping.sender_warehouse_city} onChange={setField(setShipping, "sender_warehouse_city")} placeholder="İstanbul" />
                </F>
                <F id="sender-warehouse-district" label="Çıkış İlçesi">
                  <Input id="sender-warehouse-district" value={shipping.sender_warehouse_district} onChange={setField(setShipping, "sender_warehouse_district")} placeholder="Kadıköy" />
                </F>
                <div className="sm:col-span-2">
                  <F id="sender-warehouse-address" label="Depo Adresi">
                    <Textarea id="sender-warehouse-address" rows={2} value={shipping.sender_warehouse_address} onChange={setField(setShipping, "sender_warehouse_address")} placeholder="Mahalle, sokak, no, ilçe / il" />
                  </F>
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Bu bilgiler sağlayıcıya gönderici deposu olarak iletilir. Boş bırakılan depo adı ve telefonu mağaza ayarlarından tamamlanır.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Geliver.io Entegrasyonu</CardTitle>
              <CardDescription>Otomatik kargo etiketi ve gönderi yönetimi (sağlayıcı Geliver ise kullanılır).</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="geliver-token" label="Geliver.io API Token"><Input id="geliver-token" type="password" value={shipping.geliver_api_token} onChange={setField(setShipping, "geliver_api_token")} autoComplete="off" placeholder="glv_..." /></F>
              <F id="geliver-sender" label="Geliver Gönderici Adres ID"><Input id="geliver-sender" value={shipping.geliver_sender_address_id} onChange={setField(setShipping, "geliver_sender_address_id")} autoComplete="off" placeholder="123e4567-e89b-12d3-a456-426614174000" /></F>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="geliver-strategy">Kargo Seçim Stratejisi</Label>
                <Select value={shipping.geliver_strategy} onValueChange={(v) => setShipping((s) => ({ ...s, geliver_strategy: normalizeGeliverStrategy(v) }))}>
                  <SelectTrigger id="geliver-strategy"><SelectValue /></SelectTrigger>
                  <SelectContent>{GELIVER_STRATEGIES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {shipping.geliver_strategy === "specific" && (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="geliver-carrier">Kargo Firması</Label>
                  <Select value={shipping.geliver_specific_carrier || "yurtici"} onValueChange={(v) => setShipping((s) => ({ ...s, geliver_specific_carrier: v }))}>
                    <SelectTrigger id="geliver-carrier"><SelectValue /></SelectTrigger>
                    <SelectContent>{CARGO_CARRIERS.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kargo Firmaları & Ücretler (Manuel Desi Tablosu / Fallback)</CardTitle>
              <CardDescription>Manuel desi kademe tablosu modunda kullanılan sabit ücretler ve ücretsiz kargo barajları.</CardDescription>
            </CardHeader>
            <CarrierPanel
              carriers={carriers}
              setCarriers={setCarriers}
              carriersLoading={carriersLoading}
              carriersError={carriersError}
              saveCarriers={saveCarriers}
            />
          </Card>

          <SaveBar onSave={() => saveShipping.mutate()} disabled={shippingDisabled} pending={saveShipping.isPending} label="Kargo Ayarlarını Kaydet" />
        </TabsContent>

        {/* ===== E-POSTA ===== */}
        <TabsContent value="eposta" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>E-Posta Sağlayıcı</CardTitle>
              <CardDescription>Sipariş bildirimleri ve pazarlama mailleri için bağlantı ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="email-provider">Sağlayıcı</Label>
                <Select value={email.email_provider} onValueChange={(v) => setEmail((s) => ({ ...s, email_provider: v === "resend" ? "resend" : "smtp" }))}>
                  <SelectTrigger id="email-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="smtp">SMTP</SelectItem>
                    <SelectItem value="resend">Resend (API)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {email.email_provider === "resend" ? (
                <F id="resend-key" label="Resend API Anahtarı"><Input id="resend-key" type="password" value={email.resend_api_key} onChange={setField(setEmail, "resend_api_key")} autoComplete="off" placeholder="re_..." /></F>
              ) : (
                <>
                  <F id="smtp-host" label="SMTP Sunucu"><Input id="smtp-host" value={email.smtp_host} onChange={setField(setEmail, "smtp_host")} placeholder="smtp.example.com" /></F>
                  <F id="smtp-port" label="SMTP Port"><Input id="smtp-port" value={email.smtp_port} onChange={setField(setEmail, "smtp_port")} /></F>
                  <Toggle label="TLS/SSL (secure)" checked={email.smtp_secure} onChange={(v) => setEmail((s) => ({ ...s, smtp_secure: v }))} />
                  <F id="smtp-user" label="SMTP Kullanıcı"><Input id="smtp-user" value={email.smtp_user} onChange={setField(setEmail, "smtp_user")} autoComplete="off" /></F>
                  <F id="smtp-pass" label="SMTP Şifre / API Anahtarı"><Input id="smtp-pass" type="password" value={email.smtp_pass} onChange={setField(setEmail, "smtp_pass")} autoComplete="off" /></F>
                </>
              )}

              <F id="from-name" label="Gönderen Adı"><Input id="from-name" value={email.email_from_name} onChange={setField(setEmail, "email_from_name")} placeholder="Mağaza Adı" /></F>
              <F id="from-address" label="Gönderen E-posta Adresi"><Input id="from-address" type="email" value={email.email_from_address} onChange={setField(setEmail, "email_from_address")} placeholder="bilgi@alanadiniz.com" /></F>
              <div className="sm:col-span-2">
                <F id="marketing-from" label="Pazarlama / Terk Edilmiş Sepet Gönderen Adresi"><Input id="marketing-from" type="email" value={email.marketing_from_address} onChange={setField(setEmail, "marketing_from_address")} placeholder="bildirim@mail.alanadiniz.com" /></F>
              </div>

              <div className="space-y-2 rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <Label htmlFor="test-email-to">Alıcı E-posta</Label>
                <div className="flex flex-wrap gap-2">
                  <Input id="test-email-to" type="email" placeholder="test@example.com" value={testEmailTo} onChange={(e) => setTestEmailTo(e.target.value)} className="max-w-xs" />
                  <Button type="button" variant="outline" onClick={() => testEmail.mutate()} disabled={testEmail.isPending || saveEmail.isPending}>
                    {testEmail.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                    Test E-postası Gönder
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Test gönderimi kaydedilmiş sağlayıcı bilgileriyle yapılır; değişiklikleri önce kaydedin.</p>
              </div>
            </CardContent>
          </Card>

          <div className="mt-2">
            <EmailTemplatesPanel />
          </div>

          <SaveBar onSave={() => saveEmail.mutate()} disabled={emailDisabled} pending={saveEmail.isPending} label="E-posta Ayarlarını Kaydet" />
        </TabsContent>

        {/* ===== WHATSAPP ===== */}
        <TabsContent value="whatsapp" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Vitrin Butonları</CardTitle>
              <CardDescription>Mağaza ön yüzündeki WhatsApp iletişim ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="wa-phone" label="WhatsApp Telefon Numarası"><Input id="wa-phone" type="tel" value={whatsApp.whatsapp_phone} onChange={setField(setWhatsApp, "whatsapp_phone")} placeholder="905321234567" /></F>
              <div className="space-y-2">
                <Label htmlFor="wa-position">Yüzen Buton Konumu</Label>
                <Select value={whatsApp.whatsapp_position} onValueChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_position: normalizeWhatsAppPosition(v) }))}>
                  <SelectTrigger id="wa-position"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="right">Sağ alt</SelectItem><SelectItem value="left">Sol alt</SelectItem></SelectContent>
                </Select>
              </div>
              <Toggle label="Vitrinde yüzen WhatsApp butonu" hint="Tüm mağaza sayfalarının köşesinde görünür." checked={whatsApp.whatsapp_floating_enabled} onChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_floating_enabled: v }))} />
              <Toggle label="Ürün sayfasında 'WhatsApp ile Sor' butonu" hint="Mesaja ürün adı, SKU kodu ve ürün linki otomatik eklenir." checked={whatsApp.whatsapp_product_button_enabled} onChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_product_button_enabled: v }))} />
              <div className="sm:col-span-2">
                <F id="wa-greeting" label="Varsayılan Karşılama Mesajı"><Textarea id="wa-greeting" rows={2} maxLength={300} value={whatsApp.whatsapp_greeting} onChange={setField(setWhatsApp, "whatsapp_greeting")} /></F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>WhatsApp Otomasyonu</CardTitle>
              <CardDescription>Sipariş sonrası otomatik WhatsApp mesajları ve şablonu.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="wa-provider">WhatsApp Sağlayıcı</Label>
                <Select value={whatsApp.whatsapp_provider} onValueChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_provider: v }))}>
                  <SelectTrigger id="wa-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Kapalı</SelectItem>
                    <SelectItem value="evolution">Evolution API</SelectItem>
                    <SelectItem value="waha">Waha</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <F id="wa-instance" label="Instance / Cihaz ID"><Input id="wa-instance" value={whatsApp.whatsapp_instance} onChange={setField(setWhatsApp, "whatsapp_instance")} placeholder="default" /></F>
              <F id="wa-api-url" label="WhatsApp API URL"><Input id="wa-api-url" value={whatsApp.whatsapp_api_url} onChange={setField(setWhatsApp, "whatsapp_api_url")} placeholder="https://example.com" /></F>
              <F id="wa-api-key" label="WhatsApp API Key"><Input id="wa-api-key" type="password" value={whatsApp.whatsapp_api_key} onChange={setField(setWhatsApp, "whatsapp_api_key")} autoComplete="off" /></F>
              <Toggle label="Sipariş oluşturulduğunda ödeme linki gönder" checked={whatsApp.whatsapp_send_payment_link} onChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_send_payment_link: v }))} />
              <Toggle label="Sipariş ödemesi sonrası teşvik mesajı gönder" checked={whatsApp.whatsapp_send_order_paid} onChange={(v) => setWhatsApp((s) => ({ ...s, whatsapp_send_order_paid: v }))} />
              <div className="sm:col-span-2">
                <F id="wa-template" label="Ödeme Linki WhatsApp Şablonu"><Textarea id="wa-template" rows={4} value={whatsApp.whatsapp_payment_template} onChange={setField(setWhatsApp, "whatsapp_payment_template")} /></F>
              </div>
              <div className="space-y-2 rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <Label>Test WhatsApp Gönder</Label>
                <div className="flex flex-wrap gap-2">
                  <Input type="tel" placeholder="905XXXXXXXXX" value={testWhatsAppPhone} onChange={(e) => setTestWhatsAppPhone(e.target.value)} className="max-w-xs" />
                  <Button type="button" variant="outline" onClick={() => testWhatsApp.mutate()} disabled={testWhatsApp.isPending || saveWhatsApp.isPending}>
                    {testWhatsApp.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                    Test Gönder
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Test gönderimi kaydedilmiş sağlayıcı bilgileriyle yapılır; değişiklikleri önce kaydedin.</p>
              </div>
            </CardContent>
          </Card>

          <SaveBar onSave={() => saveWhatsApp.mutate()} disabled={whatsAppDisabled} pending={saveWhatsApp.isPending} label="WhatsApp Ayarlarını Kaydet" />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SaveBar({
  onSave,
  disabled,
  pending,
  label = "Kaydet",
}: {
  onSave: () => void;
  disabled?: boolean;
  pending: boolean;
  label?: string;
}) {
  return (
    <div className="flex justify-end">
      <Button onClick={onSave} disabled={disabled}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {label}
      </Button>
    </div>
  );
}

function F({ id, label, children, className }: { id: string; label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={["space-y-2", className].filter(Boolean).join(" ")}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange?: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-md border p-3">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function CarrierPanel({
  carriers,
  setCarriers,
  carriersLoading,
  carriersError,
  saveCarriers,
}: {
  carriers: CarrierForm[];
  setCarriers: React.Dispatch<React.SetStateAction<CarrierForm[]>>;
  carriersLoading: boolean;
  carriersError: string | null;
  saveCarriers: ReturnType<typeof useMutation<unknown, Error, void, unknown>>;
}) {
  const update = (code: string, patch: Partial<CarrierForm>) =>
    setCarriers((list) => list.map((c) => (c.code === code ? { ...c, ...patch } : c)));

  if (carriersLoading) return <p className="p-6 text-sm text-muted-foreground">Kargo firmaları yükleniyor…</p>;
  if (carriersError) return <p className="p-6 text-sm text-destructive">Kargo firmaları yüklenemedi: {carriersError}</p>;

  return (
    <CardContent className="space-y-4 p-6">
      <p className="text-xs leading-5 text-muted-foreground">Varsayılan firmanın sabit ücret ve ücretsiz kargo barajı vitrin ve ödeme hesabında uygulanır. Anlaşma/API kodları yalnızca yöneticiye görünür.</p>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Varsayılan</TableHead><TableHead>Firma</TableHead><TableHead>Anlaşma / API kodu</TableHead>
              <TableHead>Sabit ücret (TL)</TableHead><TableHead>Ücretsiz kargo barajı (TL)</TableHead><TableHead>Aktif</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carriers.map((c) => (
              <TableRow key={c.code}>
                <TableCell>
                  <input type="radio" name="default-carrier" aria-label={`${c.name} varsayılan`} checked={c.is_default}
                    onChange={() => setCarriers((list) => list.map((x) => ({ ...x, is_default: x.code === c.code, is_active: x.code === c.code ? true : x.is_active })))} />
                </TableCell>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell><Input aria-label={`${c.name} anlaşma kodu`} value={c.api_code} onChange={(e) => update(c.code, { api_code: e.target.value })} className="h-9 w-40 font-mono" /></TableCell>
                <TableCell><Input aria-label={`${c.name} sabit ücret`} inputMode="decimal" value={c.fixed_fee} onChange={(e) => update(c.code, { fixed_fee: e.target.value })} className="h-9 w-28" /></TableCell>
                <TableCell><Input aria-label={`${c.name} ücretsiz kargo barajı`} inputMode="decimal" value={c.free_shipping_threshold} onChange={(e) => update(c.code, { free_shipping_threshold: e.target.value })} className="h-9 w-32" /></TableCell>
                <TableCell>
                  <Switch aria-label={`${c.name} aktif`} checked={c.is_active} disabled={c.is_default} onCheckedChange={(v) => update(c.code, { is_active: v })} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">Desteklenen firmalar: {CARGO_CARRIERS.map((c) => c.name).join(", ")}.</p>
      <Button type="button" variant="outline" onClick={() => saveCarriers.mutate()} disabled={saveCarriers.isPending || !carriers.length}>
        {saveCarriers.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Kargo firmalarını kaydet
      </Button>
    </CardContent>
  );
}