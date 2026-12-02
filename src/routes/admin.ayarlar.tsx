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
import { DEFAULT_STORE_NAME } from "@/lib/store-head";
import {
  DEFAULT_WHATSAPP_GREETING, normalizeStoreWhatsappPhone, normalizeWhatsAppPosition, type WhatsAppPosition,
} from "@/lib/whatsapp";
import { CARGO_CARRIERS } from "@/lib/shipping";
import { normalizeEmailProvider, type EmailProvider } from "@/lib/email";
import { sendTestEmail } from "@/lib/email.functions";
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
    tab: typeof search.tab === "string" ? search.tab : "genel",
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

type StoreForm = {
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
  map_coordinates: string;
  show_product_sku: boolean;
  ga4_measurement_id: string;
  meta_pixel_id: string;
  meta_capi_access_token: string;
  meta_test_event_code: string;
  payment_provider: string;
  payment_test_mode: boolean;
  merchant_id: string;
  merchant_key: string;
  merchant_salt: string;
  cod_enabled: boolean;
  transfer_enabled: boolean;
  paytr_link_enabled: boolean;
  paytr_link_description: string;
  bank_accounts: BankAccount[];
  shipping_fee: string;
  free_shipping_threshold: string;
  geliver_api_token: string;
  geliver_sender_address_id: string;
  geliver_strategy: GeliverStrategy;
  geliver_specific_carrier: string;
  sender_address: string;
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
  paytr_api_mode: string;
};

const emptyStore: StoreForm = {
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
  map_coordinates: "",
  show_product_sku: true,
  ga4_measurement_id: "",
  meta_pixel_id: "",
  meta_capi_access_token: "",
  meta_test_event_code: "",
  payment_provider: "off",
  payment_test_mode: true,
  merchant_id: "",
  merchant_key: "",
  merchant_salt: "",
  cod_enabled: true,
  transfer_enabled: true,
  paytr_link_enabled: false,
  paytr_link_description: DEFAULT_PAYTR_LINK_DESCRIPTION,
  bank_accounts: [],
  shipping_fee: "0",
  free_shipping_threshold: "0",
  geliver_api_token: "",
  geliver_sender_address_id: "",
  geliver_strategy: "cheapest",
  geliver_specific_carrier: "",
  sender_address: "",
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
  paytr_api_mode: "iframe_api",
};

function normalizeGeliverStrategy(value: string | null | undefined): GeliverStrategy {
  const v = (value ?? "").trim();
  return v === "specific" || v === "manual" ? v : "cheapest";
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

function toStoreForm(d: StoreRow): StoreForm {
  const hp = normalizeHomepage(d.homepage_config);
  const rawHomepage = record(d.homepage_config);
  const paymentSettings = record(rawHomepage["payment_settings"]);
  const rawTheme = record(d.theme_config);
  const provider = normalizeEmailProvider(d.email_provider);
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
    map_coordinates: hp.map_coordinates,
    show_product_sku: d.show_product_sku,
    ga4_measurement_id: d.ga4_measurement_id ?? "",
    meta_pixel_id: d.meta_pixel_id ?? "",
    meta_capi_access_token: d.meta_capi_access_token ?? "",
    meta_test_event_code: d.meta_test_event_code ?? "",
    payment_provider: d.payment_provider,
    payment_test_mode: d.payment_test_mode,
    merchant_id: str(paymentSettings["merchant_id"]),
    merchant_key: str(paymentSettings["merchant_key"]),
    merchant_salt: str(paymentSettings["merchant_salt"]),
    cod_enabled: d.cod_enabled,
    transfer_enabled: d.transfer_enabled,
    paytr_link_enabled: d.paytr_link_enabled,
    paytr_link_description: d.paytr_link_description || DEFAULT_PAYTR_LINK_DESCRIPTION,
    bank_accounts: normalizeBankAccounts(d.bank_accounts),
    shipping_fee: String(d.shipping_fee ?? 0),
    free_shipping_threshold: String(d.free_shipping_threshold ?? 0),
    geliver_api_token: d.geliver_api_token ?? "",
    geliver_sender_address_id: d.geliver_sender_address_id ?? "",
    geliver_strategy: normalizeGeliverStrategy(d.geliver_strategy),
    geliver_specific_carrier: d.geliver_specific_carrier ?? "",
    sender_address: d.sender_address ?? "",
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
    whatsapp_phone: d.whatsapp_phone ?? "",
    whatsapp_floating_enabled: d.whatsapp_floating_enabled,
    whatsapp_product_button_enabled: d.whatsapp_product_button_enabled,
    whatsapp_position: normalizeWhatsAppPosition(d.whatsapp_position),
    whatsapp_greeting: d.whatsapp_greeting || DEFAULT_WHATSAPP_GREETING,
    whatsapp_provider: str(rawTheme["whatsapp_provider"], "none"),
    whatsapp_api_url: str(rawTheme["whatsapp_api_url"]),
    whatsapp_api_key: str(rawTheme["whatsapp_api_key"]),
    whatsapp_instance: str(rawTheme["whatsapp_instance"], "default"),
    whatsapp_send_payment_link: rawTheme["whatsapp_send_payment_link"] !== false,
    whatsapp_send_order_paid: rawTheme["whatsapp_send_order_paid"] !== false,
    whatsapp_payment_template: str(rawTheme["whatsapp_payment_template"], DEFAULT_WHATSAPP_TEMPLATE),
    paytr_api_mode: str(rawTheme["paytr_api_mode"], "iframe_api"),
  };
}

type StringField =
  | "store_name" | "store_tagline" | "seo_title_template" | "seo_meta_description"
  | "announcement_text" | "contact_phone" | "contact_email" | "company_address" | "map_coordinates"
  | "ga4_measurement_id" | "meta_pixel_id" | "meta_capi_access_token" | "meta_test_event_code"
  | "merchant_id" | "merchant_key" | "merchant_salt" | "paytr_link_description"
  | "shipping_fee" | "free_shipping_threshold"
  | "geliver_api_token" | "geliver_sender_address_id" | "geliver_specific_carrier" | "sender_address"
  | "resend_api_key" | "smtp_host" | "smtp_port" | "smtp_user" | "smtp_pass"
  | "email_from_name" | "email_from_address" | "marketing_from_address"
  | "whatsapp_phone" | "whatsapp_greeting" | "whatsapp_api_url" | "whatsapp_api_key"
  | "whatsapp_instance" | "whatsapp_payment_template";

function SettingsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const search = useSearch({ from: "/admin/ayarlar" });
  const activeTab = search.tab ?? "genel";

  const { data: store, isLoading } = useQuery(adminSettingsQuery);
  const [f, setF] = useState<StoreForm>(emptyStore);
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testWhatsAppPhone, setTestWhatsAppPhone] = useState("");
  const [callbackUrl, setCallbackUrl] = useState("");

  useEffect(() => {
    if (store) {
      const form = toStoreForm(store);
      setF(form);
      setTestEmailTo(form.contact_email);
    }
  }, [store]);

  useEffect(() => {
    if (typeof window !== "undefined") setCallbackUrl(`${window.location.origin}/api/public/payment/paytr`);
  }, []);

  const set = (field: StringField) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target.value;
    setF((prev) => ({ ...prev, [field]: value }));
  };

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

  const saveStore = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar kaydı bulunamadı; yeni kayıt oluşturulmaz");

      const ga4 = f.ga4_measurement_id.trim() ? normalizeGa4MeasurementId(f.ga4_measurement_id) : null;
      if (f.ga4_measurement_id.trim() && !ga4) throw new Error("Geçersiz GA4 Ölçüm Kimliği (örn. G-XXXXXXXXXX)");
      const meta = f.meta_pixel_id.trim() ? normalizeMetaPixelId(f.meta_pixel_id) : null;
      if (f.meta_pixel_id.trim() && !meta) throw new Error("Geçersiz Meta Pixel ID (yalnızca rakam olmalı)");

      const whatsappPhone = f.whatsapp_phone.trim() ? normalizeStoreWhatsappPhone(f.whatsapp_phone) : null;
      if (f.whatsapp_phone.trim() && !whatsappPhone) throw new Error("WhatsApp numarası 905XXXXXXXXX biçiminde olmalı (ör. 0532 123 45 67)");
      if ((f.whatsapp_floating_enabled || f.whatsapp_product_button_enabled) && !whatsappPhone) throw new Error("WhatsApp butonları için telefon numarası girin");
      if (f.whatsapp_greeting.length > 300) throw new Error("WhatsApp karşılama mesajı en fazla 300 karakter olabilir");

      const fee = money(f.shipping_fee);
      if (fee === null) throw new Error("Geçersiz kargo ücreti");
      const threshold = money(f.free_shipping_threshold);
      if (threshold === null) throw new Error("Geçersiz ücretsiz kargo barajı");

      const smtpPort = Number(f.smtp_port);
      if (!Number.isFinite(smtpPort) || smtpPort <= 0) throw new Error("Geçersiz SMTP portu");

      const accounts = f.bank_accounts.filter((a) => !isBlankBankAccount(a)).map(cleanBankAccount);
      for (const a of accounts) {
        const problem = bankAccountError(a);
        if (problem) throw new Error(problem);
      }
      if (f.payment_provider === "off" && !f.cod_enabled && !f.transfer_enabled && !f.paytr_link_enabled) {
        throw new Error("En az bir ödeme yöntemi açık olmalı");
      }

      const rawHomepage = record(store.homepage_config);
      const rawTheme = record(store.theme_config);

      const payload = {
        store_name: f.store_name.trim() || DEFAULT_STORE_NAME,
        currency: f.currency || "TRY",
        logo_url: f.logo_url,
        favicon_url: f.favicon_url,
        logo_height: clampLogoHeight(f.logo_height),
        announcement_text: f.announcement_text.trim() || null,
        contact_phone: f.contact_phone.trim() || null,
        contact_email: f.contact_email.trim() || null,
        show_product_sku: f.show_product_sku,
        ga4_measurement_id: ga4 || null,
        meta_pixel_id: meta || null,
        meta_capi_access_token: f.meta_capi_access_token.trim() || null,
        meta_test_event_code: f.meta_test_event_code.trim() || null,
        payment_provider: f.payment_provider,
        payment_test_mode: f.payment_test_mode,
        cod_enabled: f.cod_enabled,
        transfer_enabled: f.transfer_enabled,
        paytr_link_enabled: f.paytr_link_enabled,
        paytr_link_description: f.paytr_link_description.trim() || DEFAULT_PAYTR_LINK_DESCRIPTION,
        bank_accounts: accounts,
        shipping_fee: fee,
        free_shipping_threshold: threshold,
        geliver_api_token: f.geliver_api_token.trim() || null,
        geliver_sender_address_id: f.geliver_sender_address_id.trim() || null,
        geliver_strategy: f.geliver_strategy,
        geliver_specific_carrier: f.geliver_strategy === "specific" ? f.geliver_specific_carrier.trim() || null : null,
        sender_address: f.sender_address.trim() || null,
        email_provider: f.email_provider,
        resend_api_key: f.resend_api_key.trim() || null,
        smtp_host: f.smtp_host.trim() || null,
        smtp_port: smtpPort,
        smtp_secure: f.smtp_secure,
        smtp_user: f.smtp_user.trim() || null,
        smtp_pass: f.smtp_pass.trim() || null,
        email_from_name: f.email_from_name.trim() || null,
        email_from_address: f.email_from_address.trim() || null,
        marketing_from_address: f.marketing_from_address.trim() || null,
        whatsapp_phone: whatsappPhone,
        whatsapp_floating_enabled: f.whatsapp_floating_enabled,
        whatsapp_product_button_enabled: f.whatsapp_product_button_enabled,
        whatsapp_position: f.whatsapp_position,
        whatsapp_greeting: f.whatsapp_greeting.trim() || DEFAULT_WHATSAPP_GREETING,
        homepage_config: {
          ...rawHomepage,
          ...normalizeHomepage(store.homepage_config),
          store_tagline: f.store_tagline.trim(),
          seo_title_template: f.seo_title_template.trim(),
          seo_meta_description: f.seo_meta_description.trim(),
          company_address: f.company_address.trim(),
          map_coordinates: f.map_coordinates.trim(),
          header_logo_height: clampLogoHeight(f.header_logo_height),
          footer_logo_height: clampLogoHeight(f.footer_logo_height),
          payment_settings: {
            merchant_id: f.merchant_id.trim(),
            merchant_key: f.merchant_key.trim(),
            merchant_salt: f.merchant_salt.trim(),
          },
        } as unknown as NonNullable<Json>,
        theme_config: {
          ...rawTheme,
          ...normalizeTheme(store.theme_config),
          paytr_api_mode: f.paytr_api_mode,
          whatsapp_provider: f.whatsapp_provider,
          whatsapp_api_url: f.whatsapp_api_url.trim(),
          whatsapp_api_key: f.whatsapp_api_key.trim(),
          whatsapp_instance: f.whatsapp_instance.trim() || "default",
          whatsapp_send_payment_link: f.whatsapp_send_payment_link,
          whatsapp_send_order_paid: f.whatsapp_send_order_paid,
          whatsapp_payment_template: f.whatsapp_payment_template.trim(),
        } as unknown as NonNullable<Json>,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Ayarlar başarıyla kaydedildi");
      await qc.invalidateQueries({ queryKey: ["store"] });
      await router.invalidate();
    },
    onError: (e) => toast.error(formatError(e)),
  });

  const saveDisabled = saveStore.isPending || isLoading || !store;

  return (
    <div>
      <AdminPageHeader title="Mağaza Ayarları" description="Marka kimliği, iletişim bilgileri, ödeme, kargo ve e-posta entegrasyonları." />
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

        <TabsContent value="genel" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Marka Kimliği</CardTitle>
              <CardDescription>Mağaza adı, para birimi, duyuru ve logolar.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="store-name" label="Mağaza / Marka Adı"><Input id="store-name" value={f.store_name} onChange={set("store_name")} placeholder="örn. Meta Tedarik" /></F>
              <div className="space-y-2">
                <Label htmlFor="currency">Para Birimi</Label>
                <Select value={f.currency} onValueChange={(v) => setF((s) => ({ ...s, currency: v }))}>
                  <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                  <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <F id="announcement" label="Üst Duyuru Barı Metni"><Textarea id="announcement" rows={2} value={f.announcement_text} onChange={set("announcement_text")} placeholder="Kampanyaları burada duyurun..." /></F>
              </div>
              <F id="contact-email" label="İletişim E-postası"><Input id="contact-email" type="email" value={f.contact_email} onChange={set("contact_email")} /></F>
              <F id="contact-phone" label="İletişim Telefonu"><Input id="contact-phone" value={f.contact_phone} onChange={set("contact_phone")} /></F>
              <div className="grid gap-6 rounded-lg border p-4 sm:col-span-2 sm:grid-cols-2">
                <div className="space-y-4">
                  <Label>Ana Logo</Label>
                  <ImageUploadField folder="store" value={f.logo_url} onChange={(url) => setF((s) => ({ ...s, logo_url: url }))} />
                </div>
                <div className="space-y-4">
                  <Label>Favicon (tarayıcı sekmesi)</Label>
                  <ImageUploadField folder="store" value={f.favicon_url} onChange={(url) => setF((s) => ({ ...s, favicon_url: url }))} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="logo-height">Logo Yüksekliği (px)</Label>
                <Input
                  id="logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={f.logo_height}
                  onChange={(e) => setF((s) => ({ ...s, logo_height: Number(e.target.value) }))}
                  onBlur={() => setF((s) => ({ ...s, logo_height: clampLogoHeight(s.logo_height) }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="header-logo-height">Header Logo Yüksekliği (px)</Label>
                <Input
                  id="header-logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={f.header_logo_height}
                  onChange={(e) => setF((s) => ({ ...s, header_logo_height: Number(e.target.value) }))}
                  onBlur={() => setF((s) => ({ ...s, header_logo_height: clampLogoHeight(s.header_logo_height) }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="footer-logo-height">Footer Logo Yüksekliği (px)</Label>
                <Input
                  id="footer-logo-height"
                  type="number"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  value={f.footer_logo_height}
                  onChange={(e) => setF((s) => ({ ...s, footer_logo_height: Number(e.target.value) }))}
                  onBlur={() => setF((s) => ({ ...s, footer_logo_height: clampLogoHeight(s.footer_logo_height) }))}
                />
              </div>
              <div className="sm:col-span-2">
                <Toggle label="Ürün kartlarında ve detayda SKU göster" checked={f.show_product_sku} onChange={(v) => setF((s) => ({ ...s, show_product_sku: v }))} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>SEO & Pazarlama</CardTitle>
              <CardDescription>Slogan, arama motoru metinleri ve reklam ölçüm kimlikleri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="store-tagline" label="Kısa Slogan / Alt Başlık"><Input id="store-tagline" value={f.store_tagline} onChange={set("store_tagline")} placeholder="Kurumsal Tedarik ve B2B Çözümleri" /></F>
              <F id="seo-title" label="Başlık Şablonu"><Input id="seo-title" value={f.seo_title_template} onChange={set("seo_title_template")} placeholder="{page_title} | {store_name}" /></F>
              <div className="sm:col-span-2">
                <F id="seo-desc" label="Meta Açıklaması"><Textarea id="seo-desc" rows={2} value={f.seo_meta_description} onChange={set("seo_meta_description")} /></F>
              </div>
              <F id="ga4" label="Google Analytics 4 (GA4) ID"><Input id="ga4" value={f.ga4_measurement_id} onChange={set("ga4_measurement_id")} placeholder="G-XXXXXXXXXX" /></F>
              <F id="meta-pixel" label="Meta Pixel ID"><Input id="meta-pixel" value={f.meta_pixel_id} onChange={set("meta_pixel_id")} placeholder="1234567890" /></F>
              <F id="meta-capi" label="Meta Conversions API Token"><Input id="meta-capi" type="password" value={f.meta_capi_access_token} onChange={set("meta_capi_access_token")} autoComplete="off" /></F>
              <F id="meta-test" label="Meta Test Event Kodu"><Input id="meta-test" value={f.meta_test_event_code} onChange={set("meta_test_event_code")} /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>İletişim & Konum</CardTitle>
              <CardDescription>Açık adres ve harita koordinatları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <F id="company-address" label="Açık Adres"><Textarea id="company-address" rows={2} value={f.company_address} onChange={set("company_address")} placeholder="Şirket açık adresi..." /></F>
              </div>
              <F id="map-coords" label="Harita Koordinatı (Enlem, Boylam)"><Input id="map-coords" value={f.map_coordinates} onChange={set("map_coordinates")} placeholder="41.024567, 29.123456" /></F>
            </CardContent>
          </Card>

          <SaveBar onSave={() => saveStore.mutate()} disabled={saveDisabled} pending={saveStore.isPending} />
        </TabsContent>

        <TabsContent value="odeme" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Ödeme Yöntemleri</CardTitle>
              <CardDescription>Müşterilere sunulan ödeme seçenekleri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="payment-provider">Aktif Sanal POS Sağlayıcısı</Label>
                <Select value={f.payment_provider} onValueChange={(v) => setF((s) => ({ ...s, payment_provider: v }))}>
                  <SelectTrigger id="payment-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Kapalı</SelectItem>
                    <SelectItem value="iyzico">iyzico</SelectItem>
                    <SelectItem value="paytr">PayTR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Toggle label="Test modu (Sandbox)" checked={f.payment_test_mode} onChange={(v) => setF((s) => ({ ...s, payment_test_mode: v }))} />
              <Toggle label="Kapıda Ödeme" checked={f.cod_enabled} onChange={(v) => setF((s) => ({ ...s, cod_enabled: v }))} />
              <Toggle label="Havale / EFT" checked={f.transfer_enabled} onChange={(v) => setF((s) => ({ ...s, transfer_enabled: v }))} />
              <div className="space-y-3 rounded-md border p-4 sm:col-span-2">
                <Toggle label="PayTR Ödeme Linki" hint="API onaylanana kadar manuel link ile satış yapın." checked={f.paytr_link_enabled} onChange={(v) => setF((s) => ({ ...s, paytr_link_enabled: v }))} />
                <F id="paytr-link-desc" label="Ödeme Linki Açıklaması">
                  <Textarea id="paytr-link-desc" rows={2} maxLength={300} value={f.paytr_link_description} onChange={set("paytr_link_description")} />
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
                <Select value={f.paytr_api_mode} onValueChange={(v) => setF((s) => ({ ...s, paytr_api_mode: v }))}>
                  <SelectTrigger id="paytr-api-mode"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="iframe_api">iframe_api (API tabanlı iframe ödeme)</SelectItem>
                    <SelectItem value="link_api">link_api (API tabanlı ödeme linki)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <F id="merchant-id" label="Mağaza No (merchant_id)"><Input id="merchant-id" value={f.merchant_id} onChange={set("merchant_id")} autoComplete="off" /></F>
              <F id="merchant-key" label="Mağaza Parolası (merchant_key)"><Input id="merchant-key" type="password" value={f.merchant_key} onChange={set("merchant_key")} autoComplete="new-password" /></F>
              <F id="merchant-salt" label="Mağaza Gizli Anahtarı (merchant_salt)"><Input id="merchant-salt" type="password" value={f.merchant_salt} onChange={set("merchant_salt")} autoComplete="new-password" /></F>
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
                <Button type="button" size="sm" variant="outline" onClick={() => setF((s) => ({ ...s, bank_accounts: [...s.bank_accounts, emptyBankAccount()] }))}><Plus className="mr-1 h-4 w-4" /> Hesap ekle</Button>
              </div>
              {f.bank_accounts.map((a, i) => {
                const upd = (patch: Partial<BankAccount>) =>
                  setF((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
                return (
                  <div key={i} className="grid gap-3 rounded-md bg-muted/40 p-4 sm:grid-cols-2">
                    <Input aria-label="Banka adı" placeholder="Banka adı" value={a.bank_name} onChange={(e) => upd({ bank_name: e.target.value })} />
                    <Input aria-label="Hesap sahibi" placeholder="Hesap sahibi" value={a.account_holder} onChange={(e) => upd({ account_holder: e.target.value })} />
                    <Input aria-label="IBAN" placeholder="IBAN" value={a.iban} onChange={(e) => upd({ iban: e.target.value })} className="font-mono sm:col-span-2" />
                    <div className="flex gap-2 sm:col-span-2">
                      <Select value={a.currency} onValueChange={(v) => setF((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, currency: v as BankCurrency } : b)) }))}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>{BANK_CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button type="button" size="icon" variant="ghost" onClick={() => setF((s) => ({ ...s, bank_accounts: s.bank_accounts.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </div>
                );
              })}
              {!f.bank_accounts.length && <p className="text-xs text-muted-foreground">Henüz banka hesabı eklenmedi.</p>}
            </CardContent>
          </Card>

          <SaveBar onSave={() => saveStore.mutate()} disabled={saveDisabled} pending={saveStore.isPending} />
        </TabsContent>

        <TabsContent value="kargo" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Kargo & Teslimat</CardTitle>
              <CardDescription>Kargo ücreti, ücretsiz kargo barajı ve gönderici adresi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="shipping-fee" label="Kargo Ücreti (TL)"><Input id="shipping-fee" inputMode="decimal" value={f.shipping_fee} onChange={set("shipping_fee")} /></F>
              <F id="free-shipping" label="Ücretsiz Kargo Barajı (TL)"><Input id="free-shipping" inputMode="decimal" value={f.free_shipping_threshold} onChange={set("free_shipping_threshold")} /></F>
              <div className="sm:col-span-2">
                <F id="sender-address" label="Gönderici Adresi (kargo etiketi)"><Textarea id="sender-address" rows={2} value={f.sender_address} onChange={set("sender_address")} placeholder="Depo / kargo çıkış adresi" /></F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Geliver.io Entegrasyonu</CardTitle>
              <CardDescription>Otomatik kargo etiketi ve gönderi yönetimi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="geliver-token" label="Geliver.io API Token"><Input id="geliver-token" type="password" value={f.geliver_api_token} onChange={set("geliver_api_token")} autoComplete="off" placeholder="glv_..." /></F>
              <F id="geliver-sender" label="Geliver Gönderici Adres ID"><Input id="geliver-sender" value={f.geliver_sender_address_id} onChange={set("geliver_sender_address_id")} autoComplete="off" placeholder="123e4567-e89b-12d3-a456-426614174000" /></F>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="geliver-strategy">Kargo Seçim Stratejisi</Label>
                <Select value={f.geliver_strategy} onValueChange={(v) => setF((s) => ({ ...s, geliver_strategy: normalizeGeliverStrategy(v) }))}>
                  <SelectTrigger id="geliver-strategy"><SelectValue /></SelectTrigger>
                  <SelectContent>{GELIVER_STRATEGIES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {f.geliver_strategy === "specific" && (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="geliver-carrier">Kargo Firması</Label>
                  <Select value={f.geliver_specific_carrier || "yurtici"} onValueChange={(v) => setF((s) => ({ ...s, geliver_specific_carrier: v }))}>
                    <SelectTrigger id="geliver-carrier"><SelectValue /></SelectTrigger>
                    <SelectContent>{CARGO_CARRIERS.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kargo Firmaları & Ücretler</CardTitle>
              <CardDescription>Diğer kargo firmaları, manuel sabit ücret, ücretsiz kargo barajı ve varsayılan firma.</CardDescription>
            </CardHeader>
            <CarrierPanel />
          </Card>

          <SaveBar onSave={() => saveStore.mutate()} disabled={saveDisabled} pending={saveStore.isPending} />
        </TabsContent>

        <TabsContent value="eposta" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>E-Posta Sağlayıcı</CardTitle>
              <CardDescription>Sipariş bildirimleri ve pazarlama mailleri için bağlantı ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="email-provider">Sağlayıcı</Label>
                <Select value={f.email_provider} onValueChange={(v) => setF((s) => ({ ...s, email_provider: v === "resend" ? "resend" : "smtp" }))}>
                  <SelectTrigger id="email-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="smtp">SMTP</SelectItem>
                    <SelectItem value="resend">Resend (API)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {f.email_provider === "resend" ? (
                <F id="resend-key" label="Resend API Anahtarı"><Input id="resend-key" type="password" value={f.resend_api_key} onChange={set("resend_api_key")} autoComplete="off" placeholder="re_..." /></F>
              ) : (
                <>
                  <F id="smtp-host" label="SMTP Sunucu"><Input id="smtp-host" value={f.smtp_host} onChange={set("smtp_host")} placeholder="smtp.example.com" /></F>
                  <F id="smtp-port" label="SMTP Port"><Input id="smtp-port" value={f.smtp_port} onChange={set("smtp_port")} /></F>
                  <Toggle label="TLS/SSL (secure)" checked={f.smtp_secure} onChange={(v) => setF((s) => ({ ...s, smtp_secure: v }))} />
                  <F id="smtp-user" label="SMTP Kullanıcı"><Input id="smtp-user" value={f.smtp_user} onChange={set("smtp_user")} autoComplete="off" /></F>
                  <F id="smtp-pass" label="SMTP Şifre / API Anahtarı"><Input id="smtp-pass" type="password" value={f.smtp_pass} onChange={set("smtp_pass")} autoComplete="off" /></F>
                </>
              )}

              <F id="from-name" label="Gönderen Adı"><Input id="from-name" value={f.email_from_name} onChange={set("email_from_name")} placeholder="Mağaza Adı" /></F>
              <F id="from-address" label="Gönderen E-posta Adresi"><Input id="from-address" type="email" value={f.email_from_address} onChange={set("email_from_address")} placeholder="bilgi@alanadiniz.com" /></F>
              <div className="sm:col-span-2">
                <F id="marketing-from" label="Pazarlama / Terk Edilmiş Sepet Gönderen Adresi"><Input id="marketing-from" type="email" value={f.marketing_from_address} onChange={set("marketing_from_address")} placeholder="bildirim@mail.alanadiniz.com" /></F>
              </div>

              <div className="space-y-2 rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <Label htmlFor="test-email-to">Alıcı E-posta</Label>
                <div className="flex flex-wrap gap-2">
                  <Input id="test-email-to" type="email" placeholder="test@example.com" value={testEmailTo} onChange={(e) => setTestEmailTo(e.target.value)} className="max-w-xs" />
                  <Button type="button" variant="outline" onClick={() => testEmail.mutate()} disabled={testEmail.isPending || saveStore.isPending}>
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

          <SaveBar onSave={() => saveStore.mutate()} disabled={saveDisabled} pending={saveStore.isPending} />
        </TabsContent>

        <TabsContent value="whatsapp" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Vitrin Butonları</CardTitle>
              <CardDescription>Mağaza ön yüzündeki WhatsApp iletişim ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="wa-phone" label="WhatsApp Telefon Numarası"><Input id="wa-phone" type="tel" value={f.whatsapp_phone} onChange={set("whatsapp_phone")} placeholder="905321234567" /></F>
              <div className="space-y-2">
                <Label htmlFor="wa-position">Yüzen Buton Konumu</Label>
                <Select value={f.whatsapp_position} onValueChange={(v) => setF((s) => ({ ...s, whatsapp_position: normalizeWhatsAppPosition(v) }))}>
                  <SelectTrigger id="wa-position"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="right">Sağ alt</SelectItem><SelectItem value="left">Sol alt</SelectItem></SelectContent>
                </Select>
              </div>
              <Toggle label="Vitrinde yüzen WhatsApp butonu" hint="Tüm mağaza sayfalarının köşesinde görünür." checked={f.whatsapp_floating_enabled} onChange={(v) => setF((s) => ({ ...s, whatsapp_floating_enabled: v }))} />
              <Toggle label="Ürün sayfasında 'WhatsApp ile Sor' butonu" hint="Mesaja ürün adı, SKU kodu ve ürün linki otomatik eklenir." checked={f.whatsapp_product_button_enabled} onChange={(v) => setF((s) => ({ ...s, whatsapp_product_button_enabled: v }))} />
              <div className="sm:col-span-2">
                <F id="wa-greeting" label="Varsayılan Karşılama Mesajı"><Textarea id="wa-greeting" rows={2} maxLength={300} value={f.whatsapp_greeting} onChange={set("whatsapp_greeting")} /></F>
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
                <Select value={f.whatsapp_provider} onValueChange={(v) => setF((s) => ({ ...s, whatsapp_provider: v }))}>
                  <SelectTrigger id="wa-provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Kapalı</SelectItem>
                    <SelectItem value="evolution">Evolution API</SelectItem>
                    <SelectItem value="waha">Waha</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <F id="wa-instance" label="Instance / Cihaz ID"><Input id="wa-instance" value={f.whatsapp_instance} onChange={set("whatsapp_instance")} placeholder="default" /></F>
              <F id="wa-api-url" label="WhatsApp API URL"><Input id="wa-api-url" value={f.whatsapp_api_url} onChange={set("whatsapp_api_url")} placeholder="https://example.com" /></F>
              <F id="wa-api-key" label="WhatsApp API Key"><Input id="wa-api-key" type="password" value={f.whatsapp_api_key} onChange={set("whatsapp_api_key")} autoComplete="off" /></F>
              <Toggle label="Sipariş oluşturulduğunda ödeme linki gönder" checked={f.whatsapp_send_payment_link} onChange={(v) => setF((s) => ({ ...s, whatsapp_send_payment_link: v }))} />
              <Toggle label="Sipariş ödemesi sonrası teşvik mesajı gönder" checked={f.whatsapp_send_order_paid} onChange={(v) => setF((s) => ({ ...s, whatsapp_send_order_paid: v }))} />
              <div className="sm:col-span-2">
                <F id="wa-template" label="Ödeme Linki WhatsApp Şablonu"><Textarea id="wa-template" rows={4} value={f.whatsapp_payment_template} onChange={set("whatsapp_payment_template")} /></F>
              </div>
              <div className="space-y-2 rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <Label>Test WhatsApp Gönder</Label>
                <div className="flex flex-wrap gap-2">
                  <Input type="tel" placeholder="905XXXXXXXXX" value={testWhatsAppPhone} onChange={(e) => setTestWhatsAppPhone(e.target.value)} className="max-w-xs" />
                  <Button type="button" variant="outline" onClick={() => testWhatsApp.mutate()} disabled={testWhatsApp.isPending || saveStore.isPending}>
                    {testWhatsApp.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                    Test Gönder
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Test gönderimi kaydedilmiş sağlayıcı bilgileriyle yapılır; değişiklikleri önce kaydedin.</p>
              </div>
            </CardContent>
          </Card>

          <SaveBar onSave={() => saveStore.mutate()} disabled={saveDisabled} pending={saveStore.isPending} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SaveBar({ onSave, disabled, pending }: { onSave: () => void; disabled?: boolean; pending: boolean }) {
  return (
    <div className="flex justify-end">
      <Button onClick={onSave} disabled={disabled}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Kaydet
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

function CarrierPanel() {
  const qc = useQueryClient();
  const { data: rows = [], isLoading, error: queryError } = useQuery({
    queryKey: ["admin", "shipping-carriers"],
    queryFn: async (): Promise<CarrierRow[]> => {
      const { data, error } = await supabase.from("shipping_carriers").select("*").order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [forms, setForms] = useState<CarrierForm[]>([]);
  useEffect(() => {
    setForms(rows.map(toCarrierForm));
  }, [rows]);
  const update = (code: string, patch: Partial<CarrierForm>) =>
    setForms((list) => list.map((c) => (c.code === code ? { ...c, ...patch } : c)));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = forms.map((c) => {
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
      toast.success("Kargo firmaları ve ücretleri kaydedildi");
      await qc.invalidateQueries({ queryKey: ["admin", "shipping-carriers"] });
      await qc.invalidateQueries({ queryKey: adminSettingsQuery.queryKey });
      await qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e: unknown) => toast.error(formatError(e)),
  });

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Kargo firmaları yükleniyor…</p>;
  if (queryError) return <p className="p-6 text-sm text-destructive">Kargo firmaları yüklenemedi: {formatError(queryError)}</p>;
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
            {forms.map((c) => (
              <TableRow key={c.code}>
                <TableCell>
                  <input type="radio" name="default-carrier" aria-label={`${c.name} varsayılan`} checked={c.is_default}
                    onChange={() => setForms((list) => list.map((x) => ({ ...x, is_default: x.code === c.code, is_active: x.code === c.code ? true : x.is_active })))} />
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
      <Button type="button" variant="outline" onClick={() => save.mutate()} disabled={save.isPending || !forms.length}>
        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Kargo firmalarını kaydet
      </Button>
    </CardContent>
  );
}
