import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Heart, Loader2, Search, ShoppingBag } from "lucide-react";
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
  ASPECT_OPTIONS,
  FONT_OPTIONS,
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

export const Route = createFileRoute("/admin/appearance")({ component: AppearancePage });

const COLOR_FIELDS: { key: keyof ThemeConfig["colors"]; label: string }[] = [
  { key: "primary", label: "Marka ana rengi" },
  { key: "accent", label: "Kampanya vurgusu" },
  { key: "sale", label: "İndirim etiketi" },
  { key: "background", label: "Arka plan" },
  { key: "surface", label: "İkincil yüzey" },
  { key: "text", label: "Yazı rengi" },
];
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
      const { error } = await supabase
        .from("store_settings")
        .update({
          theme_config: theme as unknown as NonNullable<Json>,
          homepage_config: homepage as unknown as NonNullable<Json>,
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

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Tema & Görünüm"
          description="Mağazanın renklerini, yazı tiplerini ve yerleşimini değiştirin."
        />
        <Button onClick={() => save.mutate()} disabled={save.isPending || isLoading}>
          {save.isPending && <Loader2 className="animate-spin" />} Kaydet ve Yayınla
        </Button>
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
                    <div key={f.key} className="space-y-2">
                      <Label htmlFor={`c-${f.key}`}>{f.label}</Label>
                      <div className="flex items-center gap-2 rounded-md border p-1.5">
                        <input
                          id={`c-${f.key}`}
                          type="color"
                          value={theme.colors[f.key]}
                          onChange={(e) => setColor(f.key, e.target.value)}
                          className="h-8 w-10 cursor-pointer rounded bg-transparent"
                        />
                        <span className="font-mono text-xs">{theme.colors[f.key]}</span>
                      </div>
                    </div>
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
                  <CardTitle className="font-display">Yerleşim</CardTitle>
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
            </div>

            <div className="xl:sticky xl:top-20 xl:self-start">
              <p className="mb-2 text-sm font-medium text-muted-foreground">Canlı önizleme</p>
              <LivePreview theme={theme} storeName={settings?.store_name ?? "Mağazam"} />
            </div>
          </div>
        </TabsContent>
      </Tabs>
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
  return (
    <div
      data-theme-scope
      style={themeVars(theme) as React.CSSProperties}
      className="overflow-hidden rounded-xl border shadow-sm"
    >
      {v.showAnnouncement && (
        <div className="bg-primary py-1 text-center text-[10px] text-primary-foreground">
          Duyuru barı
        </div>
      )}
      {left ? (
        <div className="flex items-center gap-3 border-b px-4 py-3">
          <span className="text-sm font-bold">{storeName}</span>
          <div className="flex flex-1 items-center gap-2 rounded-theme border bg-stone px-2 py-1 text-[10px] text-muted-foreground">
            <Search className="h-3 w-3" /> Ürün ara…
          </div>
          <Heart className="h-3.5 w-3.5" />
          <ShoppingBag className="h-3.5 w-3.5" />
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b px-4 py-3">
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
          <h3 className="text-xl font-semibold">Öne çıkan koleksiyon</h3>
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
        <h4 className="mb-3 text-center text-sm font-semibold">Öne çıkan ürünler</h4>
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {items.map((p) => (
            <div key={p.id}>
              <div
                className="overflow-hidden rounded-theme bg-stone"
                style={{ aspectRatio: theme.layout.productAspectRatio }}
              >
                {p.images[0] && (
                  <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <p className="mt-1 truncate text-[9px]">{p.title}</p>
              <p className="text-[9px] font-semibold text-sale">{formatTRY(p.base_price)}</p>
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
    </div>
  );
}
