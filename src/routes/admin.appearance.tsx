import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Eye, Heart, Loader2, Mail, Search, ShoppingBag, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminSettingsQuery, productsQuery } from "@/lib/store-data";
import {
  ADD_TO_CART_STYLES,
  ASPECT_OPTIONS,
  CARD_HOVERS,
  CARD_SHADOWS,
  FONT_OPTIONS,
  FONT_SCALES,
  normalizeTheme,
  PRESETS,
  themeVars,
  type ThemeConfig,
} from "@/lib/theme";
import { formatTRY } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { normalizeHomepage, type HomepageConfig } from "@/lib/homepage";
import { normalizeHomepageSections, type HomepageSection } from "@/lib/homepage-sections";
import { HomepageSectionBuilder } from "@/components/admin/HomepageSectionBuilder";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/admin/appearance")({ component: AppearancePage });

const COLOR_FIELDS: { key: keyof ThemeConfig["colors"]; label: string }[] = [
  { key: "primary", label: "Marka ana rengi" },
  { key: "accent", label: "Kampanya vurgusu" },
  { key: "sale", label: "İndirim etiketi" },
  { key: "background", label: "Arka plan" },
  { key: "surface", label: "İkincil yüzey" },
  { key: "text", label: "Yazı rengi" },
  { key: "headerBg", label: "Header Arka Plan" },
  { key: "headerText", label: "Header Yazı" },
  { key: "footerBg", label: "Footer Arka Plan" },
  { key: "footerText", label: "Footer Yazı" },
  { key: "announcementBg", label: "Duyuru Bandı Arka Plan" },
  { key: "announcementText", label: "Duyuru Bandı Yazı" },
];
const CARD_SHADOW_LABEL: Record<(typeof CARD_SHADOWS)[number], string> = {
  none: "Yok",
  sm: "Hafif",
  md: "Belirgin",
};
const CARD_HOVER_LABEL: Record<(typeof CARD_HOVERS)[number], string> = {
  zoom: "Yakınlaştır",
  "second-image": "İkinci Görsel",
  none: "Yok",
};
const ADD_TO_CART_LABEL: Record<(typeof ADD_TO_CART_STYLES)[number], string> = {
  bottom: "Kart Altında",
  overlay: "Görsel Üzerinde",
};
const ASPECT_LABEL: Record<string, string> = {
  "3/4": "Dikey 3:4 — Moda",
  "1/1": "Kare 1:1 — Saat / Takı / Elektronik",
  "4/3": "Yatay 4:3 — Mobilya / Ekipman",
};
const RADIUS_LABEL: Record<string, string> = {
  "0px": "Keskin",
  "8px": "Modern",
  "16px": "Yumuşak",
};
const SECTION_LABEL: Record<keyof ThemeConfig["sections_visibility"], string> = {
  showAnnouncement: "Duyuru barı",
  showTrustBadges: "Güven rozetleri",
  showCategories: "Koleksiyon kartları",
  showEditorialBanner: "Editoryal banner",
  showBrands: "Marka şeridi",
  showDealOfTheDay: "Günün fırsatı",
  showBlog: "Blog",
  showNewsletter: "Bülten formu",
  showInstagram: "Instagram galerisi",
};

function AppearancePage() {
  const qc = useQueryClient();
  const { data: settings, isLoading } = useQuery(adminSettingsQuery);
  const [theme, setTheme] = useState<ThemeConfig>(() => normalizeTheme(null));
  const [homepage, setHomepage] = useState<HomepageConfig>(() => normalizeHomepage(null));
  const [sections, setSections] = useState<HomepageSection[]>(() =>
    normalizeHomepageSections(null),
  );
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [popupPreviewOpen, setPopupPreviewOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (settings) {
      const nextHomepage = normalizeHomepage(settings.homepage_config);
      setTheme(normalizeTheme(settings.theme_config));
      setHomepage(nextHomepage);
      setSections(normalizeHomepageSections(settings.homepage_sections, nextHomepage));
    }
  }, [settings]);
  const setHomepageField = <K extends keyof HomepageConfig>(key: K, value: HomepageConfig[K]) =>
    setHomepage((h) => ({ ...h, [key]: value }));

  const custom = (fn: (t: ThemeConfig) => ThemeConfig) =>
    setTheme((t) => ({ ...fn(t), preset_name: "custom" }));
  const setColor = (k: keyof ThemeConfig["colors"], v: string) =>
    custom((t) => ({ ...t, colors: { ...t.colors, [k]: v.toUpperCase() } }));
  const setLayout = <K extends keyof ThemeConfig["layout"]>(k: K, v: ThemeConfig["layout"][K]) =>
    custom((t) => ({ ...t, layout: { ...t.layout, [k]: v } }));

  const save = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error("Mağaza ayarları bulunamadı");
      // Keep config keys this screen does not edit (bundles, checkout upsells, payment settings…).
      const rawHomepage =
        settings.homepage_config &&
        typeof settings.homepage_config === "object" &&
        !Array.isArray(settings.homepage_config)
          ? (settings.homepage_config as Record<string, unknown>)
          : {};
      // Keep config keys this screen does not edit (shipping, proforma, payment, WhatsApp…).
      const rawTheme =
        settings.theme_config &&
        typeof settings.theme_config === "object" &&
        !Array.isArray(settings.theme_config)
          ? (settings.theme_config as Record<string, unknown>)
          : {};
      const { error } = await supabase
        .from("store_settings")
        .update({
          theme_config: { ...rawTheme, ...theme } as unknown as NonNullable<Json>,
          homepage_config: { ...rawHomepage, ...homepage } as unknown as NonNullable<Json>,
          homepage_sections: sections as unknown as Json,
        })
        .eq("id", settings.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tema ve ana sayfa bölümleri yayınlandı");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportTheme = () => {
    const json = JSON.stringify(theme, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tema-${theme.preset_name || "custom"}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Tema JSON dosyası olarak dışa aktarıldı");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setImportJson(text);
      setImportError(null);
    } catch {
      setImportError("Dosya okunamadı. Lütfen geçerli bir JSON dosyası seçin.");
    }
  };

  const applyImportedTheme = () => {
    const raw = importJson.trim();
    if (!raw) {
      setImportError("Lütfen bir JSON dosyası seçin veya tema JSON metnini yapıştırın.");
      return;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setImportError("Geçersiz tema formatı: Kök değer bir JSON nesnesi olmalıdır.");
        return;
      }
      const normalized = normalizeTheme(parsed);
      setTheme(normalized);
      setImportOpen(false);
      setImportJson("");
      setImportError(null);
      toast.success("Tema içe aktarıldı. Yayınlamak için 'Kaydet ve Yayınla' butonuna tıklayın.");
    } catch {
      setImportError("Geçersiz JSON sözdizimi. Lütfen yapıştırdığınız metni kontrol edin.");
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Tema & Görünüm"
          description="Mağazanın renklerini, yazı tiplerini ve yerleşimini değiştirin."
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={exportTheme} disabled={isLoading}>
            <Download className="h-4 w-4" /> Temayı Dışa Aktar
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setImportError(null);
              setImportOpen(true);
            }}
            disabled={isLoading}
          >
            <Upload className="h-4 w-4" /> Temayı İçe Aktar
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || isLoading}>
            {save.isPending && <Loader2 className="animate-spin" />} Kaydet ve Yayınla
          </Button>
        </div>
      </div>
      <Tabs defaultValue="theme" className="mt-2">
        <TabsList>
          <TabsTrigger value="theme">Tema Ayarları</TabsTrigger>
          <TabsTrigger value="sections">Ana Sayfa Bölüm Sıralayıcı</TabsTrigger>
        </TabsList>
        <TabsContent value="sections" className="mt-5">
          <HomepageSectionBuilder sections={sections} onChange={setSections} />
        </TabsContent>
        <TabsContent value="theme" className="mt-5">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Hazır sektör şablonları</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  {Object.entries(PRESETS).map(([id, p]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTheme(p.theme)}
                      aria-pressed={theme.preset_name === id}
                      className={cn(
                        "rounded-lg border p-3 text-left transition",
                        theme.preset_name === id
                          ? "border-primary ring-2 ring-primary/30"
                          : "hover:border-primary/50",
                      )}
                    >
                      <div className="mb-2 flex gap-1">
                        {[
                          p.theme.colors.background,
                          p.theme.colors.surface,
                          p.theme.colors.primary,
                          p.theme.colors.accent,
                        ].map((c, k) => (
                          <span
                            key={k}
                            className="h-6 flex-1 rounded border"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <p className="flex items-center gap-1 text-sm font-semibold">
                        {theme.preset_name === id && <Check className="h-4 w-4" />}
                        {p.label}
                      </p>
                      <p className="text-xs text-muted-foreground">{p.description}</p>
                    </button>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Mağaza Sayfası (/shop) Banner Ayarları</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="shop-banner-title">Banner Başlığı</Label>
                    <Input
                      id="shop-banner-title"
                      value={homepage.shop_banner_title}
                      onChange={(e) => setHomepageField("shop_banner_title", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="shop-banner-subtitle">Banner Alt Başlığı</Label>
                    <Input
                      id="shop-banner-subtitle"
                      value={homepage.shop_banner_subtitle}
                      onChange={(e) => setHomepageField("shop_banner_subtitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Banner Arka Plan Görseli</Label>
                    <ImageUploadField
                      value={homepage.shop_banner_image_url}
                      onChange={(url) => setHomepageField("shop_banner_image_url", url ?? "")}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Renkler & yazı tipleri</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  {COLOR_FIELDS.map((f) => (
                    <ColorField
                      key={f.key}
                      id={`c-${f.key}`}
                      label={f.label}
                      value={theme.colors[f.key]}
                      onChange={(hex) => setColor(f.key, hex)}
                    />
                  ))}
                  {(["headingFont", "bodyFont"] as const).map((k) => (
                    <div key={k} className="space-y-2">
                      <Label>{k === "headingFont" ? "Başlık fontu" : "Gövde fontu"}</Label>
                      <Select
                        value={theme.typography[k]}
                        onValueChange={(v) =>
                          custom((t) => ({ ...t, typography: { ...t.typography, [k]: v } }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FONT_OPTIONS.map((f) => (
                            <SelectItem key={f} value={f} style={{ fontFamily: `"${f}"` }}>
                              {f}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Yerleşim & Kart Stili</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="space-y-2">
                    <Label>Ürün kartı görsel oranı</Label>
                    <Select
                      value={theme.layout.productAspectRatio}
                      onValueChange={(v) =>
                        setLayout(
                          "productAspectRatio",
                          v as ThemeConfig["layout"]["productAspectRatio"],
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ASPECT_OPTIONS.map((a) => (
                          <SelectItem key={a} value={a}>
                            {ASPECT_LABEL[a]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Segment
                    label="Köşe yuvarlaklığı"
                    value={theme.layout.borderRadius}
                    options={(["0px", "8px", "16px"] as const).map((v) => ({
                      v,
                      t: `${RADIUS_LABEL[v]} ${v}`,
                    }))}
                    onChange={(v) => setLayout("borderRadius", v)}
                  />
                  <Segment
                    label="Üst menü yerleşimi"
                    value={theme.layout.headerStyle}
                    options={
                      [
                        { v: "centered-logo", t: "Ortalı logo" },
                        { v: "left-logo-search", t: "Sol logo + arama" },
                      ] as const
                    }
                    onChange={(v) => setLayout("headerStyle", v)}
                  />
                  <Segment
                    label="Ürün sütun sayısı (geniş ekran)"
                    value={theme.layout.gridColumns}
                    options={
                      [
                        { v: 4, t: "4 sütun" },
                        { v: 5, t: "5 sütun" },
                      ] as const
                    }
                    onChange={(v) => setLayout("gridColumns", v)}
                  />
                  <Segment
                    label="Slider yüksekliği"
                    value={theme.layout.heroHeight}
                    options={
                      [
                        { v: "full", t: "Tam ekran" },
                        { v: "compact", t: "Kompakt" },
                      ] as const
                    }
                    onChange={(v) => setLayout("heroHeight", v)}
                  />
                  <Segment
                    label="Kart Gölgesi"
                    value={theme.layout.cardShadow}
                    options={CARD_SHADOWS.map((v) => ({ v, t: CARD_SHADOW_LABEL[v] }))}
                    onChange={(v) => setLayout("cardShadow", v)}
                  />
                  <Segment
                    label="Kart Hover Efekti"
                    value={theme.layout.cardHover}
                    options={CARD_HOVERS.map((v) => ({ v, t: CARD_HOVER_LABEL[v] }))}
                    onChange={(v) => setLayout("cardHover", v)}
                  />
                  <Segment
                    label="Sepete Ekle Buton Konumu"
                    value={theme.layout.addToCartStyle}
                    options={ADD_TO_CART_STYLES.map((v) => ({ v, t: ADD_TO_CART_LABEL[v] }))}
                    onChange={(v) => setLayout("addToCartStyle", v)}
                  />
                  <Segment
                    label="Genel Yazı Ölçeği"
                    value={theme.layout.fontScale}
                    options={FONT_SCALES.map((v) => ({ v, t: `%${v}` }))}
                    onChange={(v) => setLayout("fontScale", v)}
                  />
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                      Yapışkan Header
                      <Switch
                        checked={theme.layout.stickyHeader}
                        onCheckedChange={(v) => setLayout("stickyHeader", v)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                      Kart Çerçevesi
                      <Switch
                        checked={theme.layout.cardBorder}
                        onCheckedChange={(v) => setLayout("cardBorder", v)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium sm:col-span-2">
                      Başlıklar Büyük Harf
                      <Switch
                        checked={theme.layout.headingUppercase}
                        onCheckedChange={(v) => setLayout("headingUppercase", v)}
                      />
                    </label>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Ana sayfa metinleri & ürün sayısı</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="featured-title">Ürün bölümü başlığı</Label>
                    <Input
                      id="featured-title"
                      value={homepage.featuredTitle}
                      onChange={(e) => setHomepageField("featuredTitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="featured-subtitle">Ürün bölümü alt başlığı</Label>
                    <Input
                      id="featured-subtitle"
                      value={homepage.featuredSubtitle}
                      onChange={(e) => setHomepageField("featuredSubtitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Öne çıkan ürün sayısı</Label>
                    <Select
                      value={String(homepage.featuredProductCount)}
                      onValueChange={(v) =>
                        setHomepageField("featuredProductCount", Number(v) === 5 ? 5 : 10)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="5">5 ürün — tek sıra</SelectItem>
                        <SelectItem value="10">10 ürün — iki sıra</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="newsletter-title">Bülten başlığı</Label>
                    <Input
                      id="newsletter-title"
                      value={homepage.newsletterTitle}
                      onChange={(e) => setHomepageField("newsletterTitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="blog-title">Blog başlığı</Label>
                    <Input
                      id="blog-title"
                      value={homepage.blogTitle}
                      onChange={(e) => setHomepageField("blogTitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="blog-subtitle">Blog alt başlığı</Label>
                    <Input
                      id="blog-subtitle"
                      value={homepage.blogSubtitle}
                      onChange={(e) => setHomepageField("blogSubtitle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="instagram-handle">Instagram düğmesi metni</Label>
                    <Input
                      id="instagram-handle"
                      value={homepage.instagramHandle}
                      onChange={(e) => setHomepageField("instagramHandle", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="instagram-url">Instagram bağlantısı</Label>
                    <Input
                      id="instagram-url"
                      type="url"
                      value={homepage.instagramUrl}
                      onChange={(e) => setHomepageField("instagramUrl", e.target.value)}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Diğer mağaza alanları</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {(["showAnnouncement", "showNewsletter", "showInstagram"] as const).map((k) => (
                    <label
                      key={k}
                      className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium"
                    >
                      {SECTION_LABEL[k]}
                      <Switch
                        checked={theme.sections_visibility[k]}
                        onCheckedChange={(v) =>
                          custom((t) => ({
                            ...t,
                            sections_visibility: { ...t.sections_visibility, [k]: v },
                          }))
                        }
                      />
                    </label>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-display">Popup, Satış Bildirimi & Çerez</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                      Bülten Popup&apos;ı
                      <Switch
                        checked={homepage.newsletterPopupEnabled}
                        onCheckedChange={(v) => setHomepageField("newsletterPopupEnabled", v)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                      Satış Bildirimi
                      <Switch
                        checked={homepage.salesToastEnabled}
                        onCheckedChange={(v) => setHomepageField("salesToastEnabled", v)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                      Çerez Bildirimi
                      <Switch
                        checked={homepage.cookieBannerEnabled}
                        onCheckedChange={(v) => setHomepageField("cookieBannerEnabled", v)}
                      />
                    </label>
                  </div>

                  <div className="space-y-4 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Bülten Popup Ayarları</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPopupPreviewOpen(true)}
                      >
                        <Eye className="h-4 w-4" /> Popup&apos;ı Önizle
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <Label>Popup Kapak Görseli (Opsiyonel)</Label>
                      <ImageUploadField
                        value={homepage.newsletterPopupImage}
                        onChange={(url) => setHomepageField("newsletterPopupImage", url ?? "")}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="popup-title">Popup Başlığı</Label>
                        <Input
                          id="popup-title"
                          value={homepage.newsletterPopupTitle}
                          onChange={(e) => setHomepageField("newsletterPopupTitle", e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="popup-delay">Açılış Gecikmesi (sn)</Label>
                        <Input
                          id="popup-delay"
                          type="number"
                          min={0}
                          max={60}
                          value={homepage.newsletterPopupDelaySec}
                          onChange={(e) =>
                            setHomepageField(
                              "newsletterPopupDelaySec",
                              Math.min(60, Math.max(0, Number(e.target.value) || 0)),
                            )
                          }
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="popup-subtitle">Popup Alt Açıklaması</Label>
                      <Input
                        id="popup-subtitle"
                        value={homepage.newsletterPopupSubtitle}
                        onChange={(e) => setHomepageField("newsletterPopupSubtitle", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-4 rounded-lg border p-4">
                    <p className="text-sm font-semibold">Çerez Bildirimi Ayarları</p>
                    <div className="space-y-2">
                      <Label htmlFor="cookie-text">Açıklama Metni</Label>
                      <Textarea
                        id="cookie-text"
                        rows={3}
                        value={homepage.cookieBannerText}
                        onChange={(e) => setHomepageField("cookieBannerText", e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="cookie-policy-url">Çerez Politikası URL</Label>
                      <Input
                        id="cookie-policy-url"
                        value={homepage.cookiePolicyUrl}
                        onChange={(e) => setHomepageField("cookiePolicyUrl", e.target.value)}
                        placeholder="/gizlilik-politikasi"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="xl:sticky xl:top-20 xl:self-start">
              <p className="mb-2 text-sm font-medium text-muted-foreground">Canlı önizleme</p>
              <LivePreview theme={theme} storeName={settings?.store_name ?? "Mağazam"} />
            </div>
          </div>
        </TabsContent>
      </Tabs>
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Temayı İçe Aktar</DialogTitle>
            <DialogDescription>
              Başka bir mağazadan dışa aktardığınız tema <code>.json</code> dosyasını seçin veya JSON
              içeriğini aşağıya yapıştırın.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="theme-import-file">JSON Dosyası Seç</Label>
              <Input
                ref={fileInputRef}
                id="theme-import-file"
                type="file"
                accept=".json,application/json"
                onChange={(e) => handleImportFile(e.target.files?.[0])}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="theme-import-json">Tema JSON Metni</Label>
              <Textarea
                id="theme-import-json"
                rows={8}
                value={importJson}
                onChange={(e) => {
                  setImportJson(e.target.value);
                  if (importError) setImportError(null);
                }}
                placeholder='{"preset_name":"corporate-b2b","colors":{...}}'
                className="font-mono text-xs"
              />
            </div>
            {importError && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {importError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              İptal
            </Button>
            <Button type="button" onClick={applyImportedTheme}>
              Temayı Uygula
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={popupPreviewOpen} onOpenChange={setPopupPreviewOpen}>
        <DialogContent className="z-[70] max-w-md gap-0 overflow-hidden p-0">
          {homepage.newsletterPopupImage && (
            <div className="aspect-[16/9] w-full overflow-hidden bg-stone">
              <img
                src={homepage.newsletterPopupImage}
                alt={homepage.newsletterPopupTitle}
                className="h-full w-full object-cover"
              />
            </div>
          )}
          <div className="p-6 sm:p-8">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Mail className="h-5 w-5" />
            </div>
            <DialogTitle className="text-center text-xl font-semibold tracking-tight">
              {homepage.newsletterPopupTitle}
            </DialogTitle>
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {homepage.newsletterPopupSubtitle}
            </p>
            <div className="mt-5 space-y-3">
              <Input
                type="email"
                readOnly
                value="ornek@firma.com"
                className="h-11 rounded-theme"
              />
              <Button type="button" className="h-11 w-full rounded-theme">
                Abone Ol
              </Button>
            </div>
            <label className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" readOnly className="h-3.5 w-3.5 rounded border-border" />
              <span>Bu pencereyi bir daha gösterme</span>
            </label>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function ColorField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleHexChange = (raw: string) => {
    const normalized = raw.startsWith("#") ? raw : `#${raw}`;
    setDraft(normalized.toUpperCase());
    if (HEX_COLOR.test(normalized)) {
      onChange(normalized.toUpperCase());
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2 rounded-md border p-1.5">
        <input
          id={id}
          type="color"
          value={HEX_COLOR.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-8 w-10 shrink-0 cursor-pointer rounded bg-transparent"
        />
        <Input
          aria-label={`${label} HEX kodu`}
          value={draft}
          maxLength={7}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={() => {
            if (!HEX_COLOR.test(draft)) setDraft(value);
          }}
          className="h-8 border-0 px-1.5 font-mono text-xs uppercase shadow-none focus-visible:ring-0"
        />
      </div>
    </div>
  );
}

function Segment<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { v: T; t: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            onClick={() => onChange(o.v)}
            aria-pressed={value === o.v}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm transition",
              value === o.v
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:border-primary/50",
            )}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

function LivePreview({ theme, storeName }: { theme: ThemeConfig; storeName: string }) {
  const { data: products = [] } = useQuery(productsQuery);
  const cols = theme.layout.gridColumns;
  const items = products.slice(0, cols);
  const v = theme.sections_visibility;
  const left = theme.layout.headerStyle === "left-logo-search";
  const { cardBorder, cardShadow, addToCartStyle, headingUppercase, fontScale } = theme.layout;
  const cardShadowClass =
    cardShadow === "md" ? "shadow-md" : cardShadow === "sm" ? "shadow-sm" : "";
  return (
    <div
      data-theme-scope
      style={{
        ...(themeVars(theme) as React.CSSProperties),
        fontSize: `${fontScale}%`,
      }}
      className="overflow-hidden rounded-xl border shadow-sm"
    >
      {v.showAnnouncement && (
        <div
          className="py-1 text-center text-[10px]"
          style={{
            backgroundColor: "var(--theme-announcement-bg)",
            color: "var(--theme-announcement-text)",
          }}
        >
          Duyuru barı
        </div>
      )}
      {left ? (
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{
            backgroundColor: "var(--theme-header-bg)",
            color: "var(--theme-header-text)",
          }}
        >
          <span className={cn("text-sm font-bold", headingUppercase && "uppercase")}>
            {storeName}
          </span>
          <div className="flex flex-1 items-center gap-2 rounded-theme border bg-stone px-2 py-1 text-[10px] text-muted-foreground">
            <Search className="h-3 w-3" /> Ürün ara…
          </div>
          <Heart className="h-3.5 w-3.5" />
          <ShoppingBag className="h-3.5 w-3.5" />
        </div>
      ) : (
        <div
          className="grid grid-cols-[1fr_auto_1fr] items-center border-b px-4 py-3"
          style={{
            backgroundColor: "var(--theme-header-bg)",
            color: "var(--theme-header-text)",
          }}
        >
          <span className="text-[9px] font-semibold uppercase tracking-wider">Mağaza · Blog</span>
          <span className="text-sm font-bold uppercase tracking-[0.25em]">{storeName}</span>
          <span className="flex justify-end gap-2">
            <Search className="h-3.5 w-3.5" />
            <ShoppingBag className="h-3.5 w-3.5" />
          </span>
        </div>
      )}
      <div
        className={cn(
          "relative flex items-end bg-stone p-5",
          theme.layout.heroHeight === "full" ? "h-44" : "h-28",
        )}
      >
        <div>
          <p className="text-[9px] uppercase tracking-[0.25em] text-muted-foreground">Yeni sezon</p>
          <h3 className={cn("text-xl font-semibold", headingUppercase && "uppercase")}>
            Öne çıkan koleksiyon
          </h3>
          <span className="mt-2 inline-block rounded-theme bg-sale px-3 py-1 text-[10px] font-semibold text-sale-foreground">
            Keşfet
          </span>
        </div>
      </div>
      {v.showTrustBadges && (
        <div className="grid grid-cols-4 gap-2 border-b px-4 py-2 text-center text-[9px] text-muted-foreground">
          <span>Ücretsiz kargo</span>
          <span>İndirimler</span>
          <span>Güvenli ödeme</span>
          <span>Destek</span>
        </div>
      )}
      <div className="p-4">
        <h4 className={cn("mb-3 text-center text-sm font-semibold", headingUppercase && "uppercase")}>
          Öne çıkan ürünler
        </h4>
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {items.map((p) => (
            <div
              key={p.id}
              className={cn(
                "flex flex-col overflow-hidden rounded-theme bg-card",
                cardBorder && "border border-border",
                cardShadowClass,
              )}
            >
              <div
                className="relative overflow-hidden bg-stone"
                style={{ aspectRatio: theme.layout.productAspectRatio }}
              >
                {p.images[0] && (
                  <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                )}
                {addToCartStyle === "overlay" && (
                  <span className="absolute inset-x-1 bottom-1 rounded-sm bg-background/90 py-0.5 text-center text-[7px] font-semibold uppercase text-foreground shadow-sm">
                    Sepete ekle
                  </span>
                )}
              </div>
              <div className={cn("flex flex-1 flex-col", (cardBorder || cardShadow !== "none") && "p-1.5")}>
                <p
                  className={cn(
                    "mt-1 truncate text-[9px]",
                    headingUppercase && "uppercase",
                  )}
                >
                  {p.title}
                </p>
                <p className="text-[9px] font-semibold text-sale">{formatTRY(p.base_price)}</p>
                {addToCartStyle === "bottom" && (
                  <span className="mt-1.5 block rounded-theme bg-primary py-0.5 text-center text-[7px] font-semibold uppercase text-primary-foreground">
                    Sepete ekle
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-1.5">
          {[
            v.showCategories && "Kategori vitrini",
            v.showEditorialBanner && "Editoryal banner",
            v.showDealOfTheDay && "Günün fırsatı",
            v.showBlog && "Blog",
          ]
            .filter(Boolean)
            .map((s) => (
              <div
                key={s as string}
                className="rounded-theme bg-stone px-3 py-2 text-[10px] text-muted-foreground"
              >
                {s}
              </div>
            ))}
        </div>
      </div>
      <div
        className="flex items-center justify-between border-t px-4 py-2.5 text-[9px]"
        style={{
          backgroundColor: "var(--theme-footer-bg)",
          color: "var(--theme-footer-text)",
        }}
      >
        <span className={cn("font-semibold", headingUppercase && "uppercase")}>{storeName}</span>
        <span className="opacity-75">Footer Önizleme</span>
      </div>
    </div>
  );
}
