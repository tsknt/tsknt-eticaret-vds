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
  store_tagline: string;
  seo_title_template: string;
  seo_meta_description: string;
  blog_section_title: string;
  catalog_label: string;
  logo_url: string | null;
  logo_height: number;
  header_logo_height: number;
  footer_logo_height: number;
  favicon_url: string | null;
  announcement_text: string;
  contact_phone: string;
  contact_email: string;
  company_address: string;
  map_coordinates: string;
  map_embed_url: string;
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
  store_name: DEFAULT_STORE_NAME, store_tagline: "Kaliteli Ürünler ve Güvenilir Hizmet",
  seo_title_template: "{page_title} | {store_name}", seo_meta_description: "",
  blog_section_title: "Blog & Haberler", catalog_label: "Ürünler",
  logo_url: null, logo_height: 40, header_logo_height: 40, footer_logo_height: 48, favicon_url: null, announcement_text: "", contact_phone: "", contact_email: "",
  company_address: "", map_coordinates: "", map_embed_url: "",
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
  const hp = normalizeHomepage(d.homepage_config);
  return {
    store_name: d.store_name,
    store_tagline: hp.store_tagline ?? "",
    seo_title_template: hp.seo_title_template ?? "{page_title} | {store_name}",
    seo_meta_description: hp.seo_meta_description ?? "",
    blog_section_title: hp.blog_section_title ?? "Blog & Haberler",
    catalog_label: hp.catalog_label ?? "Ürünler",
    logo_url: d.logo_url ?? null,
    logo_height: d.logo_height ?? 40,
    header_logo_height: hp.header_logo_height,
    footer_logo_height: hp.footer_logo_height,
    favicon_url: d.favicon_url ?? null,
    announcement_text: d.announcement_text ?? "",
    contact_phone: d.contact_phone ?? "",
    contact_email: d.contact_email ?? "",
    company_address: hp.company_address ?? "",
    map_coordinates: hp.map_coordinates ?? "",
    map_embed_url: hp.map_embed_url ?? "",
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

type TextField = "store_name" | "store_tagline" | "seo_title_template" | "seo_meta_description" | "blog_section_title" | "catalog_label" | "announcement_text" | "contact_phone" | "contact_email" | "sender_address" | "ga4_measurement_id" | "meta_pixel_id" | "meta_capi_access_token" | "meta_test_event_code" | "whatsapp_phone" | "whatsapp_greeting";

type PosForm = { merchant_id: string; merchant_key: string; merchant_salt: string; is_3d_required: boolean; is_test_mode: boolean; key_saved: boolean; salt_saved: boolean };
const emptyPos: PosForm = { merchant_id: "", merchant_key: "", merchant_salt: "", is_3d_required: true, is_test_mode: true, key_saved: false, salt_saved: false };

type CarrierForm = { code: string; name: string; api_code: string; fixed_fee: string; free_shipping_threshold: string; is_active: boolean; is_default: boolean };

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

function SettingsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const search = useSearch({ from: "/admin/ayarlar" });
  const activeTab = search.tab ?? "genel";

  const { data: store, isLoading } = useQuery(adminSettingsQuery);
  const [f, setF] = useState<StoreForm>(emptyStore);

  useEffect(() => {
    if (store) setF(toStoreForm(store));
  }, [store]);

  const set = (field: TextField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setF((prev) => ({ ...prev, [field]: value }));
  };

  const saveStore = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error("Ayarlar yüklenmedi");
      const ga4 = f.ga4_measurement_id.trim() ? normalizeGa4MeasurementId(f.ga4_measurement_id) : null;
      if (f.ga4_measurement_id.trim() && !ga4) throw new Error("Geçersiz GA4 Ölçüm Kimliği (örn. G-XXXXXXXXXX)");

      const meta = f.meta_pixel_id.trim() ? normalizeMetaPixelId(f.meta_pixel_id) : null;
      if (f.meta_pixel_id.trim() && !meta) throw new Error("Geçersiz Meta Pixel ID (yalnızca rakam olmalı)");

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
          ...normalizeHomepage(store?.homepage_config),
          header_logo_height: clampLogoHeight(f.header_logo_height),
          footer_logo_height: clampLogoHeight(f.footer_logo_height),
          company_address: f.company_address.trim(),
          map_coordinates: f.map_coordinates.trim(),
          map_embed_url: f.map_embed_url.trim(),
          store_tagline: f.store_tagline.trim(),
          seo_title_template: f.seo_title_template.trim(),
          seo_meta_description: f.seo_meta_description.trim(),
          blog_section_title: f.blog_section_title.trim(),
          catalog_label: f.catalog_label.trim(),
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
        geliver_api_token: f.geliver_api_token.trim() || null,
        geliver_sender_address_id: f.geliver_sender_address_id.trim() || null,
        geliver_strategy: f.geliver_strategy,
        geliver_specific_carrier: f.geliver_specific_carrier.trim() || null,
        email_provider: f.email_provider,
        smtp_host: f.smtp_host.trim() || null,
        smtp_port: Number(f.smtp_port) || 587,
        smtp_secure: f.smtp_secure,
        smtp_user: f.smtp_user.trim() || null,
        smtp_pass: f.smtp_pass.trim() || null,
        email_from_name: f.email_from_name.trim() || null,
        email_from_address: f.email_from_address.trim() || null,
        marketing_from_address: f.marketing_from_address.trim() || null,
        resend_api_key: f.resend_api_key.trim() || null,
        theme_config: {
          ...normalizeTheme(store?.theme_config),
          paytr_api_mode: f.paytr_api_mode,
          whatsapp_provider: f.whatsapp_provider,
          whatsapp_api_url: f.whatsapp_api_url.trim(),
          whatsapp_api_key: f.whatsapp_api_key.trim(),
          whatsapp_instance: f.whatsapp_instance.trim() || "default",
          whatsapp_send_payment_link: f.whatsapp_send_payment_link,
          whatsapp_send_order_paid: f.whatsapp_send_order_paid,
          whatsapp_payment_template: f.whatsapp_payment_template.trim(),
        } as unknown as Json,
      };

      const { error } = await supabase.from("store_settings").update(payload).eq("id", store.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ayarlar başarıyla kaydedildi");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e) => toast.error(formatError(e)),
  });

  const LOGO_HEIGHT_MIN = 24;
  const LOGO_HEIGHT_MAX = 120;
  const clampLogoHeight = (n: number) => Math.min(LOGO_HEIGHT_MAX, Math.max(LOGO_HEIGHT_MIN, Math.round(n)));

  return (
    <div>
      <AdminPageHeader title="Mağaza Ayarları" description="Marka kimliği, iletişim bilgileri, ödeme, kargo ve e-posta entegrasyonları." />
      <Tabs value={activeTab} onValueChange={(t) => router.navigate({ to: "/admin/ayarlar", search: { tab: t }, replace: true })} className="mt-2">
        <TabsList className="flex-wrap">
          <TabsTrigger value="genel">Genel & İletişim</TabsTrigger>
          <TabsTrigger value="odeme">Ödeme (Sanal POS)</TabsTrigger>
          <TabsTrigger value="kargo">Kargo (Geliver)</TabsTrigger>
          <TabsTrigger value="eposta">E-posta (SMTP / Resend)</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp Entegrasyonu</TabsTrigger>
        </TabsList>
        <TabsContent value="genel" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Marka Kimliği & SEO Ayarları</CardTitle>
              <CardDescription>Mağaza adı, slogan, SEO başlık şablonu, meta açıklaması ve etiketler.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="store-name" label="Mağaza / Marka Adı"><Input id="store-name" value={f.store_name} onChange={set("store_name")} placeholder="örn. Meta Tedarik" /></F>
              <F id="store-tagline" label="Kısa Slogan / Alt Başlık"><Input id="store-tagline" value={f.store_tagline} onChange={set("store_tagline")} placeholder="örn. Kurumsal Tedarik ve B2B Çözümleri" /></F>
              <div className="sm:col-span-2">
                <F id="seo-title-tmpl" label="Tarayıcı Sekmesi Başlık Şablonu"><Input id="seo-title-tmpl" value={f.seo_title_template} onChange={set("seo_title_template")} placeholder="{page_title} | {store_name}" /></F>
                <p className="text-xs text-muted-foreground mt-1">Değişkenler: <code>{'{page_title}'}</code>, <code>{'{store_name}'}</code>, <code>{'{store_tagline}'}</code></p>
              </div>
              <div className="sm:col-span-2">
                <F id="seo-meta-desc" label="Varsayılan Site Açıklaması (Meta Description)"><Textarea id="seo-meta-desc" rows={2} value={f.seo_meta_description} onChange={(e) => setF((s) => ({ ...s, seo_meta_description: e.target.value }))} placeholder="Kurumsal tedarik, ofis, kırtasiye ve endüstriyel ürün çözümleri..." /></F>
              </div>
              <F id="blog-sec-title" label="Blog Bölümü Başlığı"><Input id="blog-sec-title" value={f.blog_section_title} onChange={set("blog_section_title")} placeholder="Blog & Haberler" /></F>
              <F id="catalog-label" label="Katalog / Ürünler Genel Adı"><Input id="catalog-label" value={f.catalog_label} onChange={set("catalog_label")} placeholder="Ürünler veya Koleksiyonlar" /></F>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>İletişim & Konum Bilgileri</CardTitle>
              <CardDescription>Açık adres, harita koordinatları ve iletişim kanalları.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
              <F id="tel" label="İletişim telefonu"><Input id="tel" value={f.contact_phone} onChange={set("contact_phone")} /></F>
              <F id="mail" label="İletişim e-postası"><Input id="mail" type="email" value={f.contact_email} onChange={set("contact_email")} /></F>
              <div className="sm:col-span-2">
                <F id="company-address" label="Açık Adres (İletişim & Fatura)"><Textarea id="company-address" rows={2} value={f.company_address} onChange={(e) => setF((s) => ({ ...s, company_address: e.target.value }))} placeholder="Şirket açık adresi..." /></F>
              </div>
              <F id="map-coords" label="Harita Koordinatı (Enlem, Boylam)"><Input id="map-coords" value={f.map_coordinates} onChange={(e) => setF((s) => ({ ...s, map_coordinates: e.target.value }))} placeholder="41.024567, 29.123456" /></F>
              <F id="map-embed" label="Harita Embed URL (Opsiyonel)"><Input id="map-embed" value={f.map_embed_url} onChange={(e) => setF((s) => ({ ...s, map_embed_url: e.target.value }))} placeholder="https://www.google.com/maps/embed?..." /></F>
              <div className="sm:col-span-2">
                <F id="sender" label="Gönderici adresi (kargo etiketi)"><Textarea id="sender" rows={2} value={f.sender_address} onChange={(e) => setF((s) => ({ ...s, sender_address: e.target.value }))} placeholder="Depo / kargo çıkış adresi" /></F>
              </div>
              <div className="space-y-3 sm:col-span-2">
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
              </div>
            </CardContent>
          </Card>
          <div className="flex justify-end">
            <Button onClick={() => saveStore.mutate()} disabled={saveStore.isPending || isLoading}>
              {saveStore.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Değişiklikleri Kaydet
            </Button>
          </div>
        </TabsContent>
        <TabsContent value="odeme" className="space-y-6">
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">Ödeme Ayarları</h3>
            <Button onClick={() => saveStore.mutate()} disabled={saveStore.isPending}>Kaydet</Button>
          </Card>
        </TabsContent>
        <TabsContent value="kargo" className="space-y-6">
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">Kargo Ayarları</h3>
            <Button onClick={() => saveStore.mutate()} disabled={saveStore.isPending}>Kaydet</Button>
          </Card>
        </TabsContent>
        <TabsContent value="eposta" className="space-y-6">
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">E-posta Ayarları</h3>
            <Button onClick={() => saveStore.mutate()} disabled={saveStore.isPending}>Kaydet</Button>
          </Card>
        </TabsContent>
        <TabsContent value="whatsapp" className="space-y-6">
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">WhatsApp Ayarları</h3>
            <Button onClick={() => saveStore.mutate()} disabled={saveStore.isPending}>Kaydet</Button>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function F({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
