import { createFileRoute, Link, useRouter, useSearch } from "@tanstack/react-router";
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
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { adminSettingsQuery } from "@/lib/store-data";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { CheckCircle2, KeyRound, Loader2, Mail, Plus, Send, Trash2, Truck, Globe, Palette, CreditCard, Search } from "lucide-react";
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
import { EMAIL_PRESETS, normalizeEmailProvider, type EmailProvider } from "@/lib/email";
import { listEmailLogs, sendTestEmail } from "@/lib/email.functions";
import { saveGeliverSettings } from "@/lib/geliver.functions";
import { sendTestWhatsApp } from "@/lib/whatsapp.server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type StoreRow = Tables<"store_settings">;
type ProviderId = "iyzico" | "paytr";
type ProviderRow = Tables<"payment_provider_settings">;
type CarrierRow = Tables<"shipping_carriers">;

function formatError(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message?: unknown }).message);
  if (err && typeof err === "object") return JSON.stringify(err);
  return String(err);
}

export const Route = createFileRoute("/admin/ayarlar")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : "genel",
  }),
  component: SettingsPage,
});

type StoreForm = {
  store_name: string;
  logo_url: string | null;
  logo_height: number;
  header_logo_height: number;
  footer_logo_height: number;
  favicon_url: string | null;
  announcement_text: string;
  contact_phone: string;
  contact_email: string;
  sender_address: string;
  show_product_sku: boolean;
  ga4_measurement_id: string;
  meta_pixel_id: string;
  meta_capi_access_token: string;
  meta_test_event_code: string;
  payment_provider: string;
  cod_enabled: boolean;
  transfer_enabled: boolean;
  paytr_link_enabled: boolean;
  paytr_link_description: string;
  bank_accounts: BankAccount[];
  whatsapp_phone: string;
  whatsapp_floating_enabled: boolean;
  whatsapp_product_button_enabled: boolean;
  whatsapp_position: WhatsAppPosition;
  whatsapp_greeting: string;
  geliver_api_token: string;
  geliver_sender_address_id: string;
  geliver_strategy: GeliverStrategy;
  geliver_specific_carrier: string;
  email_provider: EmailProvider;
  smtp_host: string;
  smtp_port: string;
  smtp_secure: boolean;
  smtp_user: string;
  smtp_pass: string;
  email_from_name: string;
  email_from_address: string;
  marketing_from_address: string;
  resend_api_key: string;
  paytr_api_mode: string;
  whatsapp_provider: string;
  whatsapp_api_url: string;
  whatsapp_api_key: string;
  whatsapp_instance: string;
  whatsapp_send_payment_link: boolean;
  whatsapp_send_order_paid: boolean;
  whatsapp_payment_template: string;
};

type GeliverStrategy = "cheapest" | "specific" | "manual";

const GELIVER_STRATEGIES: { value: GeliverStrategy; label: string }[] = [
  { value: "cheapest", label: "En Ucuz Teklif Otomatik" },
  { value: "specific", label: "Belirli Firma" },
  { value: "manual", label: "Manuel Sabit Ücret" },
];

const emptyStore: StoreForm = {
  store_name: DEFAULT_STORE_NAME, logo_url: null, logo_height: 40, header_logo_height: 40, footer_logo_height: 48, favicon_url: null, announcement_text: "", contact_phone: "", contact_email: "",
  sender_address: "",   show_product_sku: true, ga4_measurement_id: "", meta_pixel_id: "", meta_capi_access_token: "", meta_test_event_code: "", payment_provider: "off",
  cod_enabled: true, transfer_enabled: true, paytr_link_enabled: false, paytr_link_description: DEFAULT_PAYTR_LINK_DESCRIPTION,
  bank_accounts: [], whatsapp_phone: "", whatsapp_floating_enabled: false, whatsapp_product_button_enabled: false,
  whatsapp_position: "right", whatsapp_greeting: DEFAULT_WHATSAPP_GREETING,
  geliver_api_token: "", geliver_sender_address_id: "", geliver_strategy: "cheapest", geliver_specific_carrier: "",
  email_provider: "smtp", smtp_host: "", smtp_port: "587", smtp_secure: false, smtp_user: "", smtp_pass: "",
  email_from_name: "", email_from_address: "", marketing_from_address: "", resend_api_key: "",
  paytr_api_mode: "iframe_api", whatsapp_provider: "none", whatsapp_api_url: "", whatsapp_api_key: "", whatsapp_instance: "default",
  whatsapp_send_payment_link: true, whatsapp_send_order_paid: true,
  whatsapp_payment_template: "Sayın {musteri_adi}, #{siparis_no} numaralı siparişiniz oluşturulmuştur. {tutar} tutarındaki ödemenizi aşağıdaki güvenli PayTR bağlantısından tamamlayabilirsiniz: {odeme_linki}",
};

function toStoreForm(d: StoreRow): StoreForm {
  return {
    store_name: d.store_name,
    logo_url: d.logo_url ?? null,
    logo_height: d.logo_height ?? 40,
    header_logo_height: normalizeHomepage(d.homepage_config).header_logo_height,
    footer_logo_height: normalizeHomepage(d.homepage_config).footer_logo_height,
    favicon_url: d.favicon_url ?? null,
    announcement_text: d.announcement_text ?? "",
    contact_phone: d.contact_phone ?? "",
    contact_email: d.contact_email ?? "",
    sender_address: d.sender_address ?? "",
    show_product_sku: d.show_product_sku,
      ga4_measurement_id: d.ga4_measurement_id ?? "",
      meta_pixel_id: d.meta_pixel_id ?? "",
      meta_capi_access_token: d.meta_capi_access_token ?? "",
      meta_test_event_code: d.meta_test_event_code ?? "",
      payment_provider: d.payment_provider,
    cod_enabled: d.cod_enabled,
    transfer_enabled: d.transfer_enabled,
    paytr_link_enabled: d.paytr_link_enabled,
    paytr_link_description: d.paytr_link_description || DEFAULT_PAYTR_LINK_DESCRIPTION,
    bank_accounts: normalizeBankAccounts(d.bank_accounts),
    whatsapp_phone: d.whatsapp_phone ?? "",
    whatsapp_floating_enabled: d.whatsapp_floating_enabled,
    whatsapp_product_button_enabled: d.whatsapp_product_button_enabled,
    whatsapp_position: normalizeWhatsAppPosition(d.whatsapp_position),
    whatsapp_greeting: d.whatsapp_greeting || DEFAULT_WHATSAPP_GREETING,
    geliver_api_token: d.geliver_api_token ?? "",
    geliver_sender_address_id: d.geliver_sender_address_id ?? "",
    geliver_strategy: normalizeGeliverStrategy(d.geliver_strategy),
    geliver_specific_carrier: d.geliver_specific_carrier ?? "",
    email_provider: normalizeEmailProvider(d.email_provider),
    smtp_host: d.smtp_host ?? "",
    smtp_port: d.smtp_port != null ? String(d.smtp_port) : "587",
    smtp_secure: d.smtp_secure ?? false,
    smtp_user: d.smtp_user ?? "",
    smtp_pass: d.smtp_pass ?? "",
    email_from_name: d.email_from_name ?? "",
    email_from_address: d.email_from_address ?? "",
    marketing_from_address: d.marketing_from_address ?? "",
    resend_api_key: d.resend_api_key ?? "",
    paytr_api_mode: (normalizeTheme(d.theme_config).paytr_api_mode as string) || "iframe_api",
    whatsapp_provider: (normalizeTheme(d.theme_config).whatsapp_provider as string) || "none",
    whatsapp_api_url: (normalizeTheme(d.theme_config).whatsapp_api_url as string) || "",
    whatsapp_api_key: (normalizeTheme(d.theme_config).whatsapp_api_key as string) || "",
    whatsapp_instance: (normalizeTheme(d.theme_config).whatsapp_instance as string) || "default",
    whatsapp_send_payment_link: normalizeTheme(d.theme_config).whatsapp_send_payment_link !== false,
    whatsapp_send_order_paid: normalizeTheme(d.theme_config).whatsapp_send_order_paid !== false,
    whatsapp_payment_template: (normalizeTheme(d.theme_config).whatsapp_payment_template as string) || "Sayın {musteri_adi}, #{siparis_no} numaralı siparişiniz oluşturulmuştur. {tutar} tutarındaki ödemenizi aşağıdaki güvenli PayTR bağlantısından tamamlayabilirsiniz: {odeme_linki}",
  };
}

function normalizeGeliverStrategy(value: string | null | undefined): GeliverStrategy {
  const v = (value ?? "").trim();
  if (v === "specific" || v === "manual") return v;
  return "cheapest";
}

type TextField = "store_name" | "announcement_text" | "contact_phone" | "contact_email" | "sender_address" | "ga4_measurement_id" | "meta_pixel_id" | "meta_capi_access_token" | "meta_test_event_code" | "whatsapp_phone" | "whatsapp_greeting";

type PosForm = { merchant_id: string; merchant_key: string; merchant_salt: string; is_3d_required: boolean; is_test_mode: boolean; key_saved: boolean; salt_saved: boolean };
const emptyPos: PosForm = { merchant_id: "", merchant_key: "", merchant_salt: "", is_3d_required: true, is_test_mode: true, key_saved: false, salt_saved: false };

type CarrierForm = { code: string; name: string; api_code: string; fixed_fee: string; free_shipping_threshold: string; is_active: boolean; is_default: boolean };

function toCarrierForm(c: CarrierRow): CarrierForm {
  return {
    code: c.code, name: c.name, api_code: c.api_code, fixed_fee: String(c.fixed_fee), free_shipping_threshold: String(c.free_shipping_threshold),
    is_active: c.is_active, is_default: c.is_default,
  };
}

const money = (value: string) => {
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

const LOGO_HEIGHT_MIN = 24;
const LOGO_HEIGHT_MAX = 120;
function clampLogoHeight(value: number): number {
  if (!Number.isFinite(value)) return 40;
  return Math.min(LOGO_HEIGHT_MAX, Math.max(LOGO_HEIGHT_MIN, Math.round(value)));
}

function SettingsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const { tab } = useSearch({ from: "/admin/ayarlar" });
  const { data, isLoading } = useQuery(adminSettingsQuery);
  const [f, setF] = useState<StoreForm>(emptyStore);

  const activeTab = tab || "genel";
  const setTab = (t: string) => {
    router.navigate({ search: (prev) => ({ ...prev, tab: t }) });
  };
  useEffect(() => {
    if (data) setF(toStoreForm(data));
  }, [data]);
  const set = (key: TextField) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [key]: e.target.value }));

  const save = useMutation({
    mutationFn: async () => {
      const ga4 = normalizeGa4MeasurementId(f.ga4_measurement_id);
      const meta = normalizeMetaPixelId(f.meta_pixel_id);
      if (f.ga4_measurement_id.trim() && !ga4) throw new Error("GA4 Ölçüm Kimliği G- ile başlamalı ve yalnız harf/rakam içermeli");
      if (f.meta_pixel_id.trim() && !meta) throw new Error("Meta Pixel ID 5–20 rakamdan oluşmalı");

      const whatsappPhone = f.whatsapp_phone.trim() ? normalizeStoreWhatsappPhone(f.whatsapp_phone) : null;
      if (f.whatsapp_phone.trim() && !whatsappPhone) throw new Error("WhatsApp numarası 905XXXXXXXXX biçiminde olmalı (ör. 0532 123 45 67)");
      if ((f.whatsapp_floating_enabled || f.whatsapp_product_button_enabled) && !whatsappPhone) throw new Error("WhatsApp butonları için telefon numarası girin");
      if (f.whatsapp_greeting.length > 300) throw new Error("WhatsApp karşılama mesajı en fazla 300 karakter olabilir");

      const accounts = f.bank_accounts.filter((a) => !isBlankBankAccount(a)).map(cleanBankAccount);
      for (const a of accounts) {
        const problem = bankAccountError(a);
        if (problem) throw new Error(problem);
      }
      if (f.payment_provider === "off" && !f.cod_enabled && !f.transfer_enabled && !f.paytr_link_enabled) throw new Error("En az bir ödeme yöntemi açık olmalı");

      const payload = {
        store_name: f.store_name.trim() || DEFAULT_STORE_NAME,
        logo_url: f.logo_url,
        logo_height: clampLogoHeight(f.header_logo_height),
        homepage_config: {
          ...normalizeHomepage(data?.homepage_config),
          header_logo_height: clampLogoHeight(f.header_logo_height),
          footer_logo_height: clampLogoHeight(f.footer_logo_height),
        } as unknown as NonNullable<Json>,
        favicon_url: f.favicon_url,
        announcement_text: f.announcement_text.trim() || null,
        contact_phone: f.contact_phone.trim() || null,
        contact_email: f.contact_email.trim() || null,
        sender_address: f.sender_address.trim() || null,
        show_product_sku: f.show_product_sku,
        ga4_measurement_id: ga4 || null,
        meta_pixel_id: meta || null,
        meta_capi_access_token: f.meta_capi_access_token.trim() || null,
        meta_test_event_code: f.meta_test_event_code.trim() || null,
        payment_provider: f.payment_provider,
        cod_enabled: f.cod_enabled,
        transfer_enabled: f.transfer_enabled,
        paytr_link_enabled: f.paytr_link_enabled,
        paytr_link_description: f.paytr_link_description.trim() || DEFAULT_PAYTR_LINK_DESCRIPTION,
        bank_accounts: accounts,
        whatsapp_phone: whatsappPhone,
        whatsapp_floating_enabled: f.whatsapp_floating_enabled,
        whatsapp_product_button_enabled: f.whatsapp_product_button_enabled,
        whatsapp_position: f.whatsapp_position,
        whatsapp_greeting: f.whatsapp_greeting.trim() || DEFAULT_WHATSAPP_GREETING,
        email_provider: f.email_provider,
        smtp_host: f.smtp_host.trim() || null,
        smtp_port: Number.isFinite(Number(f.smtp_port)) ? Number(f.smtp_port) : null,
        smtp_secure: f.smtp_secure,
        smtp_user: f.smtp_user.trim() || null,
        smtp_pass: f.smtp_pass.trim() || null,
        email_from_name: f.email_from_name.trim() || null,
        email_from_address: f.email_from_address.trim() || null,
        marketing_from_address: f.marketing_from_address.trim() || null,
        resend_api_key: f.resend_api_key.trim() || null,
        theme_config: {
          ...normalizeTheme(data?.theme_config),
          paytr_api_mode: f.paytr_api_mode,
          whatsapp_provider: f.whatsapp_provider,
          whatsapp_api_url: f.whatsapp_api_url.trim(),
          ...(f.whatsapp_api_key.trim() ? { whatsapp_api_key: f.whatsapp_api_key.trim() } : {}),
          whatsapp_instance: f.whatsapp_instance.trim() || "default",
          whatsapp_send_payment_link: f.whatsapp_send_payment_link,
          whatsapp_send_order_paid: f.whatsapp_send_order_paid,
          whatsapp_payment_template: f.whatsapp_payment_template.trim(),
        } as unknown as NonNullable<Json>,
      };
      const { error } = data
        ? await supabase.from("store_settings").update(payload).eq("id", data.id)
        : await supabase.from("store_settings").insert(payload);
      if (error) throw error;
      await saveGeliverSettings({
        data: {
          apiToken: f.geliver_api_token,
          senderAddressId: f.geliver_sender_address_id,
          strategy: f.geliver_strategy,
          specificCarrier: f.geliver_specific_carrier,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Mağaza ayarları (Geliver.io dahil) veritabanına kaydedildi.");
      await qc.invalidateQueries({ queryKey: adminSettingsQuery.queryKey });
      await router.invalidate(); // refreshes <title> and favicon
    },
    onError: (e: unknown) => toast.error(formatError(e) || "Ayarlar kaydedilirken bir hata oluştu"),
  });

  const saveGeliver = useMutation({
    mutationFn: () =>
      saveGeliverSettings({
        data: {
          apiToken: f.geliver_api_token,
          senderAddressId: f.geliver_sender_address_id,
          strategy: f.geliver_strategy,
          specificCarrier: f.geliver_specific_carrier,
        },
      }),
    onSuccess: async (result) => {
      setF((s) => ({
        ...s,
        geliver_api_token: result.apiToken ?? "",
        geliver_sender_address_id: result.senderAddressId ?? "",
        geliver_strategy: result.strategy,
        geliver_specific_carrier: result.specificCarrier ?? "",
      }));
      toast.success("Geliver ayarları veritabanına kaydedildi.");
      await qc.invalidateQueries({ queryKey: adminSettingsQuery.queryKey });
    },
    onError: (e: unknown) => toast.error(formatError(e) || "Geliver ayarları kaydedilemedi"),
  });

  return (
    <div className="max-w-6xl w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <AdminPageHeader title="Mağaza Ayarları" description="Değişiklikler mağazada anında görünür." />
        <Button onClick={() => save.mutate()} disabled={save.isPending || isLoading}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Değişiklikleri Kaydet
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setTab} className="space-y-6">
        <TabsList className="h-auto w-full flex flex-wrap gap-1.5 bg-transparent p-0 pb-2">
          {[
            { id: "genel", label: "Genel & Marka", icon: Globe },
            { id: "gorunum", label: "Görünüm & Vitrin", icon: Palette },
            { id: "eposta", label: "E-Posta & Şablonlar", icon: Mail },
            { id: "kargo", label: "Kargo & Teslimat", icon: Truck },
            { id: "odeme", label: "Ödeme & Fatura", icon: CreditCard },
            { id: "seo", label: "SEO & Entegrasyonlar", icon: Search },
          ].map((t) => (
            <TabsTrigger
              key={t.id}
              value={t.id}
              className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs sm:text-sm font-medium text-slate-600 shadow-none transition-colors hover:bg-slate-100 hover:text-slate-900 data-[state=active]:border-slate-900 data-[state=active]:bg-slate-900 data-[state=active]:text-white"
            >
              <t.icon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{t.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="genel" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Marka Kimliği</CardTitle>
              <CardDescription>Mağaza adı, logolar ve temel iletişim bilgileri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="name" label="Mağaza adı"><Input id="name" value={f.store_name} onChange={set("store_name")} disabled={isLoading} /></F>
              <F id="tel" label="İletişim telefonu"><Input id="tel" value={f.contact_phone} onChange={set("contact_phone")} /></F>
              <F id="mail" label="İletişim e-postası"><Input id="mail" type="email" value={f.contact_email} onChange={set("contact_email")} /></F>
              <div className="sm:col-span-2">
                <F id="sender" label="Gönderici adresi (kargo etiketi)"><Textarea id="sender" rows={2} value={f.sender_address} onChange={(e) => setF((s) => ({ ...s, sender_address: e.target.value }))} placeholder="Depo / mağaza adresi" /></F>
              </div>
              <div className="space-y-3">
                <Label>Header & Footer Logoları</Label>
                <div className="grid gap-6 rounded-lg border p-4 sm:grid-cols-2">
                  <div className="space-y-4">
                    <Label>Ana Logo</Label>
                    <ImageUploadField folder="store" value={f.logo_url} onChange={(url) => setF((s) => ({ ...s, logo_url: url }))} />
                  </div>
                  <div className="space-y-4">
                    <Label>Favicon (tarayıcı sekmesi)</Label>
                    <ImageUploadField folder="store" value={f.favicon_url} onChange={(url) => setF((s) => ({ ...s, favicon_url: url }))} />
                  </div>
                </div>
                <div className="grid gap-6 rounded-lg border p-4 sm:grid-cols-2">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <Label htmlFor="header-logo-height">Header Logo Yüksekliği</Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id="header-logo-height"
                          type="number"
                          min={LOGO_HEIGHT_MIN}
                          max={LOGO_HEIGHT_MAX}
                          value={f.header_logo_height}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            setF((s) => ({ ...s, header_logo_height: Number.isFinite(n) ? n : s.header_logo_height }));
                          }}
                          onBlur={() => setF((s) => ({ ...s, header_logo_height: clampLogoHeight(s.header_logo_height) }))}
                          className="h-8 w-20"
                        />
                        <span className="text-xs text-muted-foreground">px</span>
                      </div>
                    </div>
                    <Slider
                      min={LOGO_HEIGHT_MIN}
                      max={LOGO_HEIGHT_MAX}
                      step={1}
                      value={[clampLogoHeight(f.header_logo_height)]}
                      onValueChange={([v]) => setF((s) => ({ ...s, header_logo_height: v }))}
                    />
                  </div>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <Label htmlFor="footer-logo-height">Footer Logo Yüksekliği</Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id="footer-logo-height"
                          type="number"
                          min={LOGO_HEIGHT_MIN}
                          max={LOGO_HEIGHT_MAX}
                          value={f.footer_logo_height}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            setF((s) => ({ ...s, footer_logo_height: Number.isFinite(n) ? n : s.footer_logo_height }));
                          }}
                          onBlur={() => setF((s) => ({ ...s, footer_logo_height: clampLogoHeight(s.footer_logo_height) }))}
                          className="h-8 w-20"
                        />
                        <span className="text-xs text-muted-foreground">px</span>
                      </div>
                    </div>
                    <Slider
                      min={LOGO_HEIGHT_MIN}
                      max={LOGO_HEIGHT_MAX}
                      step={1}
                      value={[clampLogoHeight(f.footer_logo_height)]}
                      onValueChange={([v]) => setF((s) => ({ ...s, footer_logo_height: v }))}
                    />
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2">
                <Toggle label="Ürün kartlarında ve ürün detayında SKU göster" hint="Ürün kodu küçük ve sade bir etiket olarak görünür; boş SKU alanları gösterilmez." checked={f.show_product_sku} onChange={(v) => setF((s) => ({ ...s, show_product_sku: v }))} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="gorunum" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Vitrin & Görünüm</CardTitle>
              <CardDescription>Mağaza ön yüzündeki duyurular ve görünürlük ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6">
              <F id="ann" label="Üst duyuru barı metni">
                <Input id="ann" value={f.announcement_text} onChange={set("announcement_text")} placeholder="Kampanyaları burada duyurun..." />
              </F>
              <div className="rounded-lg border p-4 bg-muted/30">
                <p className="text-sm font-medium mb-2">Tema & Modüller</p>
                <p className="text-xs text-muted-foreground mb-4">Gelişmiş tema ayarları ve ana sayfa bölümleri için "Tema & Görünüm" sayfasını ziyaret edin.</p>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/admin/appearance">Görünüm Ayarlarına Git</Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>WhatsApp Müşteri İletişimi</CardTitle>
              <CardDescription>Vitrindeki WhatsApp butonları ve mesaj ayarları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="wa-phone" label="WhatsApp telefon numarası"><Input id="wa-phone" type="tel" value={f.whatsapp_phone} onChange={set("whatsapp_phone")} placeholder="905321234567" /></F>
              <F id="wa-pos" label="Yüzen buton konumu">
                <Select value={f.whatsapp_position} onValueChange={(v) => setF((s) => ({ ...s, whatsapp_position: normalizeWhatsAppPosition(v) }))}>
                  <SelectTrigger id="wa-pos"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="right">Sağ alt</SelectItem><SelectItem value="left">Sol alt</SelectItem></SelectContent>
                </Select>
              </F>
              <Toggle label="Vitrinde yüzen WhatsApp butonu" hint="Tüm mağaza sayfalarının köşesinde görünür." checked={f.whatsapp_floating_enabled} onChange={(v) => setF((s) => ({ ...s, whatsapp_floating_enabled: v }))} />
              <Toggle label="Ürün sayfasında 'WhatsApp ile Sor' butonu" hint="Mesaja ürün adı, SKU kodu ve ürün linki otomatik eklenir." checked={f.whatsapp_product_button_enabled} onChange={(v) => setF((s) => ({ ...s, whatsapp_product_button_enabled: v }))} />
              <div className="sm:col-span-2">
                <F id="wa-greeting" label="Varsayılan karşılama mesajı">
                  <Textarea id="wa-greeting" rows={2} maxLength={300} value={f.whatsapp_greeting} onChange={(e) => setF((s) => ({ ...s, whatsapp_greeting: e.target.value }))} />
                </F>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="eposta" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>E-Posta Sağlayıcı</CardTitle>
              <CardDescription>Sipariş bildirimleri ve pazarlama mailleri için bağlantı ayarları.</CardDescription>
            </CardHeader>
            <EmailPanel f={f} setF={setF} />
          </Card>
          <div className="mt-4">
            <EmailTemplatesPanel />
          </div>
        </TabsContent>

        <TabsContent value="kargo" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Geliver.io Entegrasyonu</CardTitle>
              <CardDescription>Otomatik kargo etiketi ve gönderi yönetimi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Kargo Seçim Stratejisi</Label>
                <Select value={f.geliver_strategy} onValueChange={(v) => {
                  const strategy = normalizeGeliverStrategy(v);
                  setF((s) => ({
                    ...s,
                    geliver_strategy: strategy,
                    geliver_specific_carrier: strategy === "specific" && !s.geliver_specific_carrier ? "yurtici" : s.geliver_specific_carrier,
                  }));
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {GELIVER_STRATEGIES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {f.geliver_strategy === "specific" && (
                <div className="space-y-2 sm:col-span-2">
                  <Label>Kargo Firması</Label>
                  <Select value={f.geliver_specific_carrier || "yurtici"} onValueChange={(v) => setF((s) => ({ ...s, geliver_specific_carrier: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CARGO_CARRIERS.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <F id="geliver-token" label="Geliver.io API Token">
                <Input id="geliver-token" type="password" value={f.geliver_api_token} onChange={(e) => setF((s) => ({ ...s, geliver_api_token: e.target.value }))} autoComplete="off" placeholder="glv_..." />
              </F>
              <F id="geliver-sender" label="Geliver Gönderici Adres ID (UUID)">
                <Input id="geliver-sender" value={f.geliver_sender_address_id} onChange={(e) => setF((s) => ({ ...s, geliver_sender_address_id: e.target.value }))} autoComplete="off" placeholder="örn. 123e4567-e89b-12d3-a456-426614174000" />
              </F>
              <div className="sm:col-span-2">
                <Button type="button" onClick={() => saveGeliver.mutate()} disabled={saveGeliver.isPending || isLoading}>
                  {saveGeliver.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Geliver Ayarlarını Kaydet
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kargo Firmaları & Ücretler</CardTitle>
              <CardDescription>Aktif kargo firmaları ve ücretsiz kargo baremi.</CardDescription>
            </CardHeader>
            <CarrierPanel />
          </Card>
        </TabsContent>

        <TabsContent value="odeme" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Ödeme Yöntemleri</CardTitle>
              <CardDescription>Müşterilere sunulan ödeme seçenekleri.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Aktif Sanal POS Sağlayıcısı</Label>
                <Select value={f.payment_provider} onValueChange={(v) => setF((s) => ({ ...s, payment_provider: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="off">Kapalı</SelectItem><SelectItem value="iyzico">iyzico</SelectItem><SelectItem value="paytr">PayTR</SelectItem></SelectContent>
                </Select>
              </div>
              <Toggle label="Kapıda Ödeme" checked={f.cod_enabled} onChange={(v) => setF((s) => ({ ...s, cod_enabled: v }))} />
              <Toggle label="Havale / EFT" checked={f.transfer_enabled} onChange={(v) => setF((s) => ({ ...s, transfer_enabled: v }))} />
              <div className="space-y-3 rounded-md border p-4 sm:col-span-2">
                <Toggle label="PayTR Ödeme Linki" hint="API onaylanana kadar manuel link ile satış yapın." checked={f.paytr_link_enabled} onChange={(v) => setF((s) => ({ ...s, paytr_link_enabled: v }))} />
                <F id="paytr-link-description" label="Ödeme Linki Açıklaması">
                  <Textarea id="paytr-link-description" rows={2} maxLength={300} value={f.paytr_link_description} onChange={(e) => setF((s) => ({ ...s, paytr_link_description: e.target.value }))} />
                </F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sanal POS Yapılandırması</CardTitle>
              <CardDescription>API anahtarları ve POS mod ayarları.</CardDescription>
            </CardHeader>
            <PosPanel activeProvider={f.payment_provider} />
          </Card>

          <PaytrApiModeCard f={f} setF={setF} />

          <WhatsAppAutomationPanel f={f} setF={setF} />

          <Card>
            <CardHeader>
              <CardTitle>Banka Hesapları</CardTitle>
              <CardDescription>Havale/EFT için kullanılacak banka bilgileri.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">Kayıtlı Hesaplar</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setF((s) => ({ ...s, bank_accounts: [...s.bank_accounts, emptyBankAccount()] }))}><Plus /> Hesap ekle</Button>
              </div>
              {f.bank_accounts.map((a, i) => {
                const upd = (k: keyof BankAccount) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, [k]: e.target.value } : b)) }));
                return (
                  <div key={i} className="grid gap-3 rounded-md bg-muted/40 p-4 sm:grid-cols-2">
                    <Input aria-label="Banka adı" placeholder="Banka adı" value={a.bank_name} onChange={upd("bank_name")} />
                    <Input aria-label="Hesap sahibi" placeholder="Hesap sahibi" value={a.account_holder} onChange={upd("account_holder")} />
                    <Input aria-label="IBAN" placeholder="IBAN" value={a.iban} onChange={upd("iban")} className="font-mono sm:col-span-2" />
                    <div className="flex gap-2 sm:col-span-2">
                      <Select value={a.currency} onValueChange={(v) => setF((s) => ({ ...s, bank_accounts: s.bank_accounts.map((b, j) => (j === i ? { ...b, currency: v as BankCurrency } : b)) }))}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>{BANK_CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button type="button" size="icon" variant="ghost" onClick={() => setF((s) => ({ ...s, bank_accounts: s.bank_accounts.filter((_, j) => j !== i) }))}><Trash2 /></Button>
                    </div>
                  </div>
                );
              })}
              {!f.bank_accounts.length && <p className="text-xs text-muted-foreground">Henüz banka hesabı eklenmedi.</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="seo" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Analitik & Takip</CardTitle>
              <CardDescription>Google, Meta ve diğer entegrasyonlar.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6">
              <F id="ga4" label="Google Analytics 4 (GA4) ID"><Input id="ga4" value={f.ga4_measurement_id} onChange={set("ga4_measurement_id")} placeholder="G-XXXXXXXXXX" /></F>
              <F id="meta" label="Meta Pixel ID"><Input id="meta" value={f.meta_pixel_id} onChange={set("meta_pixel_id")} placeholder="1234567890" /></F>
              <F id="meta_capi" label="Meta Conversions API Token"><Input id="meta_capi" type="password" value={f.meta_capi_access_token} onChange={set("meta_capi_access_token")} /></F>
              <F id="meta_test" label="CAPI Test Kodu"><Input id="meta_test" value={f.meta_test_event_code} onChange={set("meta_test_event_code")} /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Site Genel SEO</CardTitle>
              <CardDescription>Varsayılan arama motoru görünümü.</CardDescription>
            </CardHeader>
            <CardContent className="p-6">
              <p className="text-sm text-muted-foreground">Mağaza ana sayfası ve ürün bulunmayan sayfalar için bu ayarlar kullanılır. Ürün sayfaları kendi SEO ayarlarını kullanır.</p>
              <div className="mt-4 space-y-4">
                <F id="seo-title" label="Varsayılan Site Başlığı"><Input id="seo-title" value={f.store_name} disabled /></F>
                <p className="text-xs text-muted-foreground italic">Site başlığı "Marka Kimliği" sekmesindeki mağaza adından alınır.</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end border-t pt-6">
        <Button onClick={() => save.mutate()} disabled={save.isPending || isLoading}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Mağaza Ayarlarını Kaydet
        </Button>
      </div>
    </div>
  );
}

function EmailPanel({ f, setF }: { f: StoreForm; setF: React.Dispatch<React.SetStateAction<StoreForm>> }) {
  const [testTo, setTestTo] = useState("");
  const { data: logs = [], refetch: refetchLogs } = useQuery({
    queryKey: ["admin", "email-logs"],
    queryFn: () => listEmailLogs(),
  });

  const applyPreset = (provider: Exclude<EmailProvider, "smtp" | "resend">) => {
    const preset = EMAIL_PRESETS[provider];
    setF((s) => ({ ...s, email_provider: provider, smtp_host: preset.host, smtp_port: String(preset.port), smtp_secure: preset.secure }));
  };

  const test = useMutation({
    mutationFn: async () => {
      if (!testTo.trim()) throw new Error("Test e-posta adresi girin");
      const result = await sendTestEmail({ data: { to: testTo.trim() } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => {
      toast.success("Test e-postası gönderildi; log tablosundan sonucu kontrol edebilirsiniz.");
      void refetchLogs();
    },
    onError: (e: unknown) => toast.error(formatError(e)),
  });

  const showSmtp = f.email_provider !== "resend";
  const fromLabel = f.email_provider === "resend" ? "Gönderen adı (Resend'de doğrulanmış domain gerekir)" : "Gönderen adı";

  return (
    <Card>
      <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label>Sağlayıcı</Label>
          <Select value={f.email_provider} onValueChange={(v) => setF((s) => ({ ...s, email_provider: normalizeEmailProvider(v) }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="smtp">Özel SMTP</SelectItem>
              <SelectItem value="brevo">Brevo (SMTP)</SelectItem>
              <SelectItem value="ses">Amazon SES (SMTP)</SelectItem>
              <SelectItem value="resend">Resend (API)</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("brevo")}>Brevo ayarlarını doldur</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("ses")}>Amazon SES ayarlarını doldur</Button>
          </div>
        </div>

        {showSmtp && (
          <>
            <F id="smtp-host" label="SMTP Sunucu"><Input id="smtp-host" value={f.smtp_host} onChange={(e) => setF((s) => ({ ...s, smtp_host: e.target.value }))} placeholder="smtp.example.com" /></F>
            <div className="grid grid-cols-2 gap-4">
              <F id="smtp-port" label="Port"><Input id="smtp-port" value={f.smtp_port} onChange={(e) => setF((s) => ({ ...s, smtp_port: e.target.value }))} /></F>
              <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.smtp_secure} onChange={(e) => setF((s) => ({ ...s, smtp_secure: e.target.checked }))} /> TLS/SSL (secure)</label></div>
            </div>
            <F id="smtp-user" label="SMTP Kullanıcı"><Input id="smtp-user" value={f.smtp_user} onChange={(e) => setF((s) => ({ ...s, smtp_user: e.target.value }))} autoComplete="off" /></F>
            <F id="smtp-pass" label="SMTP Şifre / API Anahtar"><Input id="smtp-pass" type="password" value={f.smtp_pass} onChange={(e) => setF((s) => ({ ...s, smtp_pass: e.target.value }))} autoComplete="off" /></F>
          </>
        )}

        {f.email_provider === "resend" && (
          <F id="resend-key" label="Resend API Anahtar" className="sm:col-span-2">
            <Input id="resend-key" type="password" value={f.resend_api_key} onChange={(e) => setF((s) => ({ ...s, resend_api_key: e.target.value }))} autoComplete="off" placeholder="re_..." />
          </F>
        )}

        <F id="from-name" label={fromLabel}><Input id="from-name" value={f.email_from_name} onChange={(e) => setF((s) => ({ ...s, email_from_name: e.target.value }))} placeholder="Mağaza Adı" /></F>
        <F id="from-address" label="Gönderen e-posta adresi"><Input id="from-address" type="email" value={f.email_from_address} onChange={(e) => setF((s) => ({ ...s, email_from_address: e.target.value }))} placeholder="bilgi@alanadiniz.com" /></F>
        <F id="marketing-from" label="Pazarlama / terk edilmiş sepet gönderen adresi" className="sm:col-span-2">
          <Input id="marketing-from" type="email" value={f.marketing_from_address} onChange={(e) => setF((s) => ({ ...s, marketing_from_address: e.target.value }))} placeholder="bildirim@mail.alanadiniz.com" />
        </F>

        <div className="flex gap-3 rounded-md border bg-muted/40 p-4 text-sm sm:col-span-2">
          <Mail className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Otomatik e-postalar</p>
            <p className="mt-1 text-muted-foreground">Sipariş alındığında müşteri ve yöneticiye, kargoya verildiğinde müşteriye; terk edilmiş sepetler için ise cron/endpoint ile hatırlatma e-postası gönderilir. Her gönderim email_logs tablosuna kaydedilir.</p>
          </div>
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label>Test E-Postası Gönder</Label>
          <div className="flex flex-wrap gap-2">
            <Input type="email" placeholder="test@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} className="max-w-xs" />
            <Button type="button" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}><Send className="mr-1 h-4 w-4" /> Test Gönder</Button>
          </div>
        </div>

        <div className="sm:col-span-2">
          <p className="mb-2 text-sm font-medium">Son Gönderim Logları</p>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Şablon</TableHead><TableHead>Alıcı</TableHead><TableHead>Konu</TableHead><TableHead>Durum</TableHead><TableHead>Tarih</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {logs.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Henüz log yok</TableCell></TableRow>}
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>{log.template}</TableCell>
                    <TableCell>{log.to_address}</TableCell>
                    <TableCell>{log.subject}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={log.status === "sent" ? "bg-success/15 text-success border-success/40" : log.status === "failed" ? "bg-destructive/10 text-destructive border-destructive/30" : "bg-warning/15 text-foreground border-warning/40"}>
                        {log.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{log.created_at ? new Date(log.created_at).toLocaleString("tr-TR") : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PosPanel({ activeProvider }: { activeProvider: string }) {
  const qc = useQueryClient();
  const [provider, setProvider] = useState<ProviderId>(activeProvider === "paytr" ? "paytr" : "iyzico");
  const { data: rows = [] } = useQuery({
    queryKey: ["admin", "payment-providers"],
    queryFn: async (): Promise<ProviderRow[]> => {
      const { data, error } = await supabase.from("payment_provider_settings").select("*");
      if (error) throw error;
      return data;
    },
  });
  const row = rows.find((r) => r.provider === provider);
  const [pos, setPos] = useState<PosForm>(emptyPos);
  useEffect(() => {
    setPos(row
      ? { merchant_id: row.merchant_id, merchant_key: "", merchant_salt: "", is_3d_required: row.is_3d_required, is_test_mode: row.is_test_mode, key_saved: row.merchant_key !== "", salt_saved: row.merchant_salt !== "" }
      : emptyPos);
  }, [row?.provider, row?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async () => {
      const payload: Partial<ProviderRow> = {
        merchant_id: pos.merchant_id.trim(),
        is_3d_required: pos.is_3d_required,
        is_test_mode: pos.is_test_mode,
      };
      if (pos.merchant_key.trim()) payload.merchant_key = pos.merchant_key.trim();
      if (pos.merchant_salt.trim()) payload.merchant_salt = pos.merchant_salt.trim();
      if (provider === "iyzico") payload.is_3d_required = true; // iyzico Checkout Form always runs 3D Secure
      const { error } = await supabase.from("payment_provider_settings").update(payload).eq("provider", provider);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sanal POS ayarları kaydedildi");
      qc.invalidateQueries({ queryKey: ["admin", "payment-providers"] });
    },
    onError: (e: unknown) => toast.error(formatError(e)),
  });

  const label = provider === "iyzico" ? { id: "API Key", key: "Secret Key" } : { id: "Mağaza No (merchant_id)", key: "Mağaza Parolası (merchant_key)" };
  return (
    <Card>
      <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label>Düzenlenecek sağlayıcı</Label>
          <Select value={provider} onValueChange={(v) => setProvider(v as ProviderId)}>
            <SelectTrigger aria-label="Sanal POS sağlayıcısı"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="iyzico">iyzico</SelectItem><SelectItem value="paytr">PayTR</SelectItem></SelectContent>
          </Select>
          {activeProvider !== provider && <p className="text-xs text-muted-foreground">Bu sağlayıcı şu an aktif değil. Aktif sağlayıcıyı yukarıdaki "Aktif sanal POS sağlayıcısı" alanından seçin.</p>}
        </div>
        <F id="pos-id" label={label.id}><Input id="pos-id" value={pos.merchant_id} onChange={(e) => setPos((s) => ({ ...s, merchant_id: e.target.value }))} autoComplete="off" /></F>
        <F id="pos-key" label={`${label.key}${pos.key_saved ? " — kayıtlı" : ""}`}>
          <Input id="pos-key" type="password" value={pos.merchant_key} onChange={(e) => setPos((s) => ({ ...s, merchant_key: e.target.value }))} placeholder={pos.key_saved ? "Değiştirmek için yeni değer girin" : "Girilmedi"} autoComplete="new-password" />
        </F>
        {provider === "paytr" && (
          <F id="pos-salt" label={`Mağaza Gizli Anahtarı (merchant_salt)${pos.salt_saved ? " — kayıtlı" : ""}`}>
            <Input id="pos-salt" type="password" value={pos.merchant_salt} onChange={(e) => setPos((s) => ({ ...s, merchant_salt: e.target.value }))} placeholder={pos.salt_saved ? "Değiştirmek için yeni değer girin" : "Girilmedi"} autoComplete="new-password" />
          </F>
        )}
        <Toggle label={pos.is_test_mode ? "Test modu (Sandbox)" : "Canlı mod (Live)"} hint="Test modunda gerçek para çekilmez." checked={!pos.is_test_mode} onChange={(v) => setPos((s) => ({ ...s, is_test_mode: !v }))} />
        {provider === "paytr" ? (
          <Toggle label="3D Secure zorunlu" hint="Kapalıysa Non-3D işlem istenir; bu yetki PayTR tarafından mağazaya tanımlanmış olmalıdır." checked={pos.is_3d_required} onChange={(v) => setPos((s) => ({ ...s, is_3d_required: v }))} />
        ) : (
          <Toggle label="3D Secure" hint="iyzico Checkout Form her zaman 3D Secure kullanır; bu ayar iyzico için uygulanmaz." checked disabled />
        )}
        <div className="flex gap-3 rounded-md border bg-muted/40 p-4 text-sm sm:col-span-2">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Gizli anahtarlar sadece yönetici tarafından görülebilir</p>
            <p className="mt-1 text-muted-foreground">Anahtarlar yalnızca bu panel ve sunucu tarafında kullanılır; vitrine ve diğer kullanıcılara gönderilmez. Boş bırakılan alanlar için sunucudaki ortam değişkenleri kullanılır (<code>IYZICO_API_KEY</code>, <code>IYZICO_SECRET_KEY</code>, <code>PAYTR_MERCHANT_ID</code>, <code>PAYTR_MERCHANT_KEY</code>, <code>PAYTR_MERCHANT_SALT</code>).</p>
            {provider === "paytr" && <p className="mt-2 text-muted-foreground">PayTR mağaza panelinde Bildirim URL'si: <code className="break-all">{typeof window !== "undefined" ? window.location.origin : ""}/api/public/payment/paytr</code></p>}
          </div>
        </div>
        <div className="sm:col-span-2">
          <Button type="button" onClick={() => save.mutate()} disabled={save.isPending}>Sanal POS ayarlarını kaydet</Button>
        </div>
      </CardContent>
    </Card>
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
  const update = (code: string, patch: Partial<CarrierForm>) => setForms((list) => list.map((c) => (c.code === code ? { ...c, ...patch } : c)));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = forms.map((c) => {
        const fee = money(c.fixed_fee);
        const threshold = money(c.free_shipping_threshold);
        if (fee === null) throw new Error(`${c.name}: sabit kargo ücreti geçersiz`);
        if (threshold === null) throw new Error(`${c.name}: ücretsiz kargo barajı geçersiz`);
        if (c.is_default && !c.is_active) throw new Error("Varsayılan kargo firması pasif yapılamaz");
        return { code: c.code, payload: { name: c.name, api_code: c.api_code.trim(), fixed_fee: fee, free_shipping_threshold: threshold, is_active: c.is_active, is_default: c.is_default } };
      });
      if (!parsed.some((p) => p.payload.is_default)) throw new Error("Bir varsayılan kargo firması seçin");
      // Non-default rows first so the default row's trigger (which mirrors fee and threshold to the storefront) runs last.
      const ordered = [...parsed.filter((p) => !p.payload.is_default), ...parsed.filter((p) => p.payload.is_default)];
      for (const p of ordered) {
        const { error } = await supabase.from("shipping_carriers").update(p.payload).eq("code", p.code);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success("Kargo ayarları kaydedildi");
      await qc.invalidateQueries({ queryKey: ["admin", "shipping-carriers"] });
      await qc.invalidateQueries({ queryKey: adminSettingsQuery.queryKey });
    },
    onError: (e: unknown) => toast.error(formatError(e)),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Kargo firmaları yükleniyor…</p>;
  if (queryError) return <p className="text-sm text-destructive">Kargo firmaları yüklenemedi: {formatError(queryError)}</p>;
  return (
    <Card>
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
        <Button type="button" variant="outline" onClick={() => save.mutate()} disabled={save.isPending || !forms.length}>Kargo ayarlarını kaydet</Button>
      </CardContent>
    </Card>
  );
}

function F({ id, label, children, className }: { id: string; label: string; children: React.ReactNode; className?: string }) {
  return <div className={["space-y-2", className].filter(Boolean).join(" ")}><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-md border p-3">
      <span><span className="block text-sm font-medium">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

function PaytrApiModeCard({ f, setF }: { f: StoreForm; setF: React.Dispatch<React.SetStateAction<StoreForm>> }) {
  const apiModes = [
    { value: "iframe_api", label: "iframe_api (API tabanlı iframe ödeme)" },
    { value: "link_api", label: "link_api (API tabanlı ödeme linki)" },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>PayTR API Modu</CardTitle>
        <CardDescription>iframe_api veya link_api entegrasyonu.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 p-6">
        <F id="paytr-api-mode" label="Ödeme API Modu">
          <Select value={f.paytr_api_mode} onValueChange={(v) => setF((s) => ({ ...s, paytr_api_mode: v }))}>
            <SelectTrigger id="paytr-api-mode"><SelectValue /></SelectTrigger>
            <SelectContent>
              {apiModes.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </F>
      </CardContent>
    </Card>
  );
}

function WhatsAppAutomationPanel({ f, setF }: { f: StoreForm; setF: React.Dispatch<React.SetStateAction<StoreForm>> }) {
  const [testPhone, setTestPhone] = useState("");
  const test = useMutation({
    mutationFn: async () => {
      if (!testPhone.trim()) throw new Error("Test WhatsApp numarası girin");
      const result = await sendTestWhatsApp({ data: { phone: testPhone.trim() } });
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: () => toast.success("Test WhatsApp mesajı gönderildi."),
    onError: (e: unknown) => toast.error(formatError(e)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>WhatsApp Otomasyonu</CardTitle>
        <CardDescription>Sipariş sonrası otomatik WhatsApp mesajları.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
        <F id="wa-provider" label="WhatsApp Sağlayıcı">
          <Select value={f.whatsapp_provider} onValueChange={(v) => setF((s) => ({ ...s, whatsapp_provider: v }))}>
            <SelectTrigger id="wa-provider"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Kapalı</SelectItem>
              <SelectItem value="evolution">Evolution API</SelectItem>
              <SelectItem value="waha">Waha</SelectItem>
            </SelectContent>
          </Select>
        </F>
        {f.whatsapp_provider !== "none" && (
          <>
            <F id="wa-instance" label="Instance / Cihaz ID">
              <Input id="wa-instance" value={f.whatsapp_instance} onChange={(e) => setF((s) => ({ ...s, whatsapp_instance: e.target.value }))} placeholder="default" />
            </F>
            <F id="wa-api-url" label="WhatsApp API URL">
              <Input id="wa-api-url" value={f.whatsapp_api_url} onChange={(e) => setF((s) => ({ ...s, whatsapp_api_url: e.target.value }))} placeholder="https://example.com" />
            </F>
            <F id="wa-api-key" label="WhatsApp API Key">
              <Input id="wa-api-key" type="password" value={f.whatsapp_api_key} onChange={(e) => setF((s) => ({ ...s, whatsapp_api_key: e.target.value }))} autoComplete="off" />
            </F>
            <Toggle label="Sipariş oluşturulduğunda ödeme linki gönder" hint="Müşteriye sipariş ödeme linki içeren WhatsApp mesajı gönderilir." checked={f.whatsapp_send_payment_link} onChange={(v) => setF((s) => ({ ...s, whatsapp_send_payment_link: v }))} />
            <Toggle label="Sipariş ödemesi sonrası teşvik mesajı gönder" hint="Müşteri ödeme tamamladığında teşvik mesajı gönderilir." checked={f.whatsapp_send_order_paid} onChange={(v) => setF((s) => ({ ...s, whatsapp_send_order_paid: v }))} />
            <F id="wa-template" label="Ödeme Linki WhatsApp Şablonu">
              <Textarea id="wa-template" rows={4} value={f.whatsapp_payment_template} onChange={(e) => setF((s) => ({ ...s, whatsapp_payment_template: e.target.value }))} />
            </F>
          </>
        )}
        <div className="sm:col-span-2">
          <Label>Test WhatsApp Gönder</Label>
          <div className="flex flex-wrap gap-2">
            <Input type="tel" placeholder="905XXXXXXXXX" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} className="max-w-xs" />
            <Button type="button" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}><Send className="mr-1 h-4 w-4" /> Test Gönder</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
