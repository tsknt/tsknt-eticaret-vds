# Sistem Analiz Raporu — Teknik Mimari ve Özellik Envanteri

> Oluşturma tarihi: 11 Aralık 2026
> Kapsam: Proje kök dizinindeki tüm kaynak kodlar, `supabase/migrations`, `drizzle/migrations`, `types.ts`, Docker/Coolify yapılandırması.
> Amaç: Projeye geri dönüldüğünde "hangi özellik nasıl çalışıyor, hangi dosyada, hangi tablo/JSON anahtarıyla bağlı, neresi yarım/riskli" sorularını tek kaynaktan yanıtlamak.

---

## 1. Altyapı, Teknoloji Yığını ve Sunucu Kapasite Özeti

### 1.1 Framework ve Çalışma Zamanı
| Katman | Teknoloji | Referans |
|---|---|---|
| Full-stack framework | **TanStack Start** (`@tanstack/react-start` 1.168.60) + **TanStack Router** 1.170.41 | `package.json` |
| Sunucu motoru | **Nitro** (`nitro` 3.0.260603-beta), output: `.output/server/index.mjs` | `package.json` → `"start": "node .output/server/index.mjs"`, `Dockerfile` CMD |
| Build | **Vite 8.1.5** (rolldown override 1.2.1), `@lovable.dev/vite-tanstack-config` | `vite.config.ts`, `package.json` overrides |
| UI | React 19.2, Radix UI seti, Tailwind CSS 4.2, shadcn benzeri bileşenler (`components.json`), lucide-react, sonner, recharts, TipTap 2 (zengin metin) | `package.json` |
| Veri erişimi | `@supabase/supabase-js` 2.119 (anon + service-role iki client) | `src/integrations/supabase/client.ts`, `client.server.ts` |
| Durum/veri | TanStack Query 5 (tüm vitrin verisi client-side query), tanımlar `src/lib/store-data.ts` | — |
| Form/doğrulama | react-hook-form + zod 3.25 | — |
| Dosya işleme | papaparse (CSV), xlsx 0.18 (Excel), @xmldom/xmldom (XML) | `src/lib/import-export.ts` |
| E-posta | resend 6.39 + nodemailer 10.6 (multi-provider) | `src/lib/email.functions.ts`, `src/lib/email.ts` |
| Barkod/PDF | jsbarcode (barkod), tarayıcı tarafı PDF üretimi | `src/lib/shipping-label.ts`, `src/components/admin/ProformaQuoteModal.tsx` |
| Test | Vitest 4 + Testing Library (`src/lib/*.test.ts` dosyaları geniş kapsamlı) | `vitest.config.ts` |
| ORM (ikincil) | Drizzle (`drizzle/` klasörü + drizzle-kit) — migrations aynalanmış; gerçek kaynak `supabase/migrations` | — |

### 1.2 Veritabanı
- **Self-hosted Supabase PostgreSQL** (GoTrue auth + PostgREST + Storage + pg_cron uyumlu RPC katmanı).
- Şema tek doğruluk kaynağı: `supabase/migrations/` (24 dosya, 20261101000000 → 20261208120000). `all_migrations.sql` ve `tum_tablolar.sql` bu migrasyonların birleştirilmiş dökümüdür.
- `types.ts` otomatik üretim; **migration'larla senkron değil** (bkz. Bölüm 7.3).

### 1.3 Dağıtım (Coolify + Docker)
- `Dockerfile`: 2 aşamalı build (`node:22-alpine` builder + runner). Yalnızca `.output` kopyalanır → **~254 MB uygulama imajı**.
- Build arg'ları: `VITE_SITE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Runner env: `NODE_ENV=production`, `PORT=3000`, `HOST=0.0.0.0`.
- Sunucu kapasitesi: **4 vCPU / 9.7 GiB RAM / 69 GB disk**. Çoklu proje ölçekleme kuralı: her mağaza ayrı Coolify uygulaması + ayrı Supabase projesi (white-label; bkz. Bölüm 9.4). Bu kapasitede aynı VDS üzerinde ~4-6 e-ticaret konteyneri + paylaşımlı PostgreSQL önerilir; disk 69 GB ile ürün görselleri Storage bucket'ında (`product-images`) büyüdükçe izlenmelidir.

### 1.4 Çevresel Değişkenler (yalnızca adlar; sırlar yazılmadı)
| Değişken | Nerede kullanılıyor | Amaç |
|---|---|---|
| `SUPABASE_URL` | `client.server.ts`, `client.ts`, `checkout.functions.ts`, `auth-middleware.ts` | Sunucu tarafı Supabase adresi |
| `SUPABASE_SERVICE_ROLE_KEY` | `client.server.ts` (supabaseAdmin) | RLS bypass — tüm admin sunucu işlemleri |
| `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY` | `client.ts`, `auth-middleware.ts` | Anon istemci anahtarı |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL` | `Dockerfile` build args, `client.ts` | İstemci bundle'ına gömülü değerler |
| `SHIPPING_API_KEY`, `SHIPPING_API_BASE_URL` | `shipping-provider.server.ts:67-69` | Geliver/özel webhook kargo API kimliği (JWT Bearer + x-api-key) |
| `GELIVER_WEBHOOK_SECRET` | `api/public/webhooks/geliver.ts:9` | Geliver durum webhook doğrulaması |
| `PUBLIC_SITE_URL` / `SITE_URL` | `order-emails.server.ts:25`, `geliver.server.ts:393` | E-posta/Gönderi bağlantı tabanı |
| `LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS` | `integrations/supabase/cron-auth.ts` | Cron uç doğrulaması (Bearer) |
| SMTP/SES/Brevo/Resend anahtarları, PayTR/İyzico anahtarları | `payments/credentials.server.ts` (env veya `store_settings` üzerinden çözülür) | Ödeme/e-posta kimlikleri |

> Not: Kargo kimlik bilgileri **asla** `theme_config` içinden okunmaz; yalnızca süreç env'inden gelir (`shipping-provider.server.ts:72-75` yorumu). Buna karşılık WhatsApp ve PayTR Link bazı ayarları `theme_config` JSON'undan okunur (`payment-gateway.server.ts:187-203`) — bu bir tutarsızlıktır (Bölüm 7.6).

---

## 2. Mağaza Vitrini (Storefront) Rotaları ve Bileşen Mimarisi

Tüm vitrin rotaları `src/routes/` altında TanStack file-based routing ile tanımlı; kök layout `__root.tsx` + `StoreLayout` (`src/components/store/StoreLayout.tsx`). Veri çekimi ağırlıklı **istemci tarafı TanStack Query** (SSR yalnızca `head()` meta ve birkaç server function'da).

| URL | Dosya | Veri çekme | Filtre/Parametre | Ana bileşenler |
|---|---|---|---|---|
| `/` | `index.tsx` | `useStoreSettings` + `bannerSectionQuery`, `productsQuery`, `categoriesQuery`, `blogPostsQuery` (client) | — | `HomeSectionView` switch: hero_slider, trust_badges, category_grid, product_carousel, wide_banner, dual_banner, collection_tabs, brand_strip, deal_of_day, blog (`src/lib/homepage-sections.ts` tip sistemi) |
| `/shop` | `shop.tsx` | `productsQuery` + client filtre | `?kategori`, fiyat, marka, özellik (`src/lib/shop-filters.ts`, `spec-filters.ts`) | `ProductCard`, filtre paneli |
| `/product/$slug` | `product.$slug.tsx` | productsQuery içinde slug ile bulma | varyant seçimi, adet, B2B kademe | `ProductCard` benzeri detay, `ProformaQuoteModal` |
| `/checkout` | `checkout.tsx` | server functions: `checkout.functions.ts` (sepet normalizasyon + iskonto önizleme), `payment.functions.ts` | kupon, kampanya, ödeme yöntemi, fatura tipi | Adres/ödeme formları, upsell (`checkout-upsell.ts`) |
| `/order-success` | `order-success.tsx` | `?order_no=` parametresi + sipariş sorgusu | — | Teşekkür + ödeme linki yönlendirmesi |
| `/account` | `account.tsx` | Supabase auth session | siparişlerim, adresler, favoriler | `customer_addresses`, `wishlists` tabloları |
| `/login` | `login.tsx` | supabase.auth | — | Giriş/kayıt formları |
| `/favorites` | `favorites.tsx` | `wishlists` | — | Ürün ızgarası |
| `/blog`, `/blog/$slug` | `blog.tsx`, `blog_.$slug.tsx` | `blog_posts` (src/lib/blog.ts) | tag, sayfalama | Blog kartları |
| `/sayfa/$slug` | `sayfa.$slug.tsx` | `pages` tablosu (yasal/kurumsal sayfalar) | — | TipTap HTML render (`rich-text.ts`) |
| `/contact` | `contact.tsx` | `contact_messages` insert + `bank_accounts` | — | İletişim formu |
| `/siparis-takip`, `/track-order` | `siparis-takip.tsx`, `track-order.tsx` | RPC `track_order(order_number, email)` | form | Sipariş durum kartı |
| `/sitemap.xml` | `sitemap[.]xml.ts` | server route → `src/lib/sitemap.ts` | — | Dinamik XML |
| API (vitrinle ilişkili) | `api/public/payment.iyzico.ts`, `api/public/payment.paytr.ts`, `api/public/payment.paytr.callback.ts` (`api/payment.*` altındaki yönlendirme sarmalayıcıları) | server handlers | — | `finalize.server.ts`, `payment-gateway.server.ts` |
| `api/public/feeds/google-merchant[.]xml` | server handler | `google-merchant-feed.ts` | — | Google Merchant XML feed |
| `api/public/webhooks/geliver` | server handler | `geliver-webhook.ts` | imza/secret | Kargo durum güncelleme |
| `api/public/supplier-sync` | server handler | `supplier-sync.server.ts` | — | Tedarikçi XML senkron tetikleme |

Ana ortak bileşenler: `src/components/store/` (StoreLayout, ProductCard, header/footer), tema sistemi `src/lib/theme/use-theme.ts` → `store_settings.theme_config` okur.

---

## 3. Yönetim Paneli (`/admin`) Modülleri ve RBAC Matrisi

### 3.1 Roller ve İzin Motoru
- Kaynak: `src/lib/admin-permissions.ts`, `src/lib/admin-roles.ts`. Veritabanı: `user_roles` (enum `app_role`: `admin` | `customer`) + Phaze-3 RBAC migrasyonu (`20261101000210_drizzle_0021_phase3_staff_rbac.sql`) ile gelen staff rolleri.
- Mantık: ham rol metni regex ile sınıflandırılır (`NON_STAFF_ROLE_PATTERN` müşteri benzeri rolleri eler; `STAFF_ROLE_PATTERN` admin/operasyon/katalog Rollerini yakalar), `normalizeAdminRole` → `super_admin`→`admin`, `operations`→`order_manager`, aksi hâlde `catalog_editor`.

| Rol | Etiket | İzinler | Panel ana sayfası (`adminHomeFor`) |
|---|---|---|---|
| `admin` | Tam Yönetici | dashboard, catalog, orders, customers, marketing, abandoned, storefront, menus, pages, messages, appearance, settings, users | `/admin` |
| `order_manager` | Operasyon & Sipariş | dashboard, orders, customers, messages | `/admin/siparisler` |
| `catalog_editor` | Katalog & Ürün Editörü | dashboard, catalog, storefront, pages | `/admin/products` |
| `customer` | Müşteri | panel erişimi yok → `/account` | — |

Bilinmeyen admin yolları **fail-closed**: yalnızca `admin` rolü girebilir (`adminPermissionForPath` null dönerse `canAccessAdminPath` tam admin ister).

### 3.2 22 Admin Sayfası Envanteri

| # | URL | Dosya | İşlemler | Okunan/Yazılan Tablolar | `store_settings` JSON anahtarları |
|---|---|---|---|---|---|
| 1 | `/admin` | `admin.index.tsx` | Dashboard: KPI'lar, grafikler | `orders`, `products`, `abandoned_carts` (view: `dashboard-metrics.ts`, `admin-dashboard-stats.ts`) | — |
| 2 | `/admin/siparisler` | `admin.siparisler.tsx` | Sipariş listesi, durum değiştirme, fatura, **kargo barkod üretimi** (tek tık PDF), Geliver gönderisi | `orders`, `order_items`, `shipping_carriers` | — |
| 3 | `/admin/musteriler` | `admin.musteriler.tsx` | Müşteri listesi, B2B onay (status approved/pending) | RPC `admin_customers`, `profiles`, `user_roles`, `b2b_groups` | — |
| 4 | `/admin/kurumsal-fiyat` | `admin.kurumsal-fiyat.tsx` | Kurumsal gruplar, atamalar, özel ürün fiyatları | `store_settings.homepage_config` (aşağıda) | `homepage_config.corporate_pricing.{groups,assignments,productPrices}` |
| 5 | `/admin/products` | `admin.products.index.tsx` | Ürün listesi, toplu işlemler | `products`, `product_variants`, `product_images`, `categories` | — |
| 6 | `/admin/products/new` | `admin.products.new.tsx` | Yeni ürün formu (varyant, MOQ, kademe fiyat, SEO) | `products` insert | — |
| 7 | `/admin/products/$id` | `admin.products.$id.tsx` | Ürün düzenleme, `specifications` `_meta_*` anahtarları | `products`, `product_variants`, `product_images` | — |
| 8 | `/admin/categories` | `admin.categories.tsx` | Kategori ağacı CRUD | `categories` | — |
| 9 | `/admin/import-export` | `admin.import-export.tsx` | XML/CSV/XLSX içe-dışa aktarım, toplu fiyat/stok, demo seed | `products`, `categories`, `product_variants`, `product_images` | — |
| 10 | `/admin/entegrasyonlar` | `admin.entegrasyonlar.tsx` | Tedarikçi XML senkron kuralları, kâr marjı (`pricing_rules`), Google feed URL | `suppliers`/`pricing_rules` (Faz-3b migrasyonu) | `theme_config.supplier_sync*` |
| 11 | `/admin/kuponlar` | `admin.kuponlar.tsx` | Kupon CRUD | `coupons` | — |
| 12 | `/admin/kampanyalar` | `admin.kampanyalar.tsx` | Kampanya motoru (sepette %, sabit, kargo bedava; `campaign_combination` best/stack) | `campaigns`, `campaign_rules` | — |
| 13 | `/admin/bundle-kampanyalar` | `admin.bundle-kampanyalar.tsx` | Ürün bundle/hediye kampanyaları | `campaigns` (gift_product), `bundles` (`src/lib/bundles.ts`) | — |
| 14 | `/admin/kasa-onu` | `admin.kasa-onu.tsx` | Checkout upsell önerileri | `store_settings` | `homepage_config.checkout_upsell` |
| 15 | `/admin/terk-edilen-sepetler` | `admin.terk-edilen-sepetler.tsx` | Terk edilen sepet listesi, manuel hatırlatma | `abandoned_carts` | — |
| 16 | `/admin/vitrin` | `admin.vitrin.tsx` | Ana sayfa bölüm sıralaması/içeriği | `store_settings` | `homepage_sections`, `homepage_config` |
| 17 | `/admin/menus` | `admin.menus.tsx` | Navigasyon menüleri | `navigation_menus` (migrasyon 0014) | — |
| 18 | `/admin/pages` | `admin.pages.tsx` | Yasal/kurumsal sayfalar (TipTap editör) | `pages` | — |
| 19 | `/admin/mesajlar` | `admin.mesajlar.tsx` | İletişim formu mesajları | `contact_messages` | — |
| 20 | `/admin/appearance` | `admin.appearance.tsx` | Tema, renk, tipografi, kargo ayarları UI | `store_settings` | `theme_config.{colors,typography,layout,sections_visibility,shipping_config,whatsapp_*}` |
| 21 | `/admin/ayarlar` | `admin.ayarlar.tsx` | Mağaza adı, para birimi, kargo eşik/ücret, ödeme sağlayıcı, banka hesapları, e-posta sağlayıcı, Meta CAPI | `store_settings` kolonları + `bank_accounts` | `theme_config` (whatsapp_*, meta_capi*) |
| 22 | `/admin/kullanicilar` | `admin.kullanicilar.tsx` | Personel rolleri (RBAC), RPC `set_admin_role` | `user_roles`, `profiles` | — |

Ayrıca layout koruması `admin.tsx` (guard: `canAccessAdminPath`), navigasyon `src/components/admin/` altında.

---

## 4. Veritabanı Şeması, JSON Yapıları ve RPC Fonksiyonları

### 4.1 Tablolar (29 tablo) ve İlişkiler
Çekirdek (`all_migrations.sql` + `20261101000000_ecommerce_core_schema.sql` ve sonraki 24 migrasyon):

| Tablo | Önemli kolonlar | FK / ilişki |
|---|---|---|
| `profiles` | id (=auth.users), full_name, phone, status, company_name, b2b_group_id | → auth.users CASCADE |
| `user_roles` | user_id, role (app_role) | → auth.users; UNIQUE(user_id, role) |
| `categories` | name, slug UNIQUE, parent_id, image_url, is_active, sort_order | self FK parent_id (SET NULL) |
| `products` | title, slug UNIQUE, base_price, compare_at_price, sku, is_featured, is_active, **has_variants, stock_quantity, option_label, specifications jsonb**, brand, vat_rate, unit, desi, short_description, seo_title, seo_description, tags, min_order_qty, barcode | → categories (SET NULL); CHECK stock≥0, specifications dizi |
| `product_variants` | product_id, color_name, color_hex (varyant meta JSON taşıyıcı), size, stock_quantity, price_override, sku | → products CASCADE |
| `product_images` | product_id, image_url, sort_order | → products CASCADE |
| `banners` | section (hero_slider/promo_grid/editorial), title, subtitle, button_text, link_url, image_url, mobile_image_url, content jsonb, is_active, sort_order | — |
| `coupons` | code UNIQUE, discount_type (percentage/fixed), discount_value, min_order_amount, usage_limit, used_count, expires_at, is_active | — |
| `store_settings` | tek satır; store_name, currency, free_shipping_threshold, shipping_fee, announcement_text, contact_*, payment_provider, payment_test_mode, cod_enabled, transfer_enabled, paytr_link_*, **theme_config jsonb**, **homepage_config jsonb**, homepage_sections jsonb, marketing_from_address, email_provider, sender_address, geliver_sender_address_id, geliver_strategy, geliver_specific_carrier, whatsapp_* | — |
| `orders` | order_number (SP-YYMMDD-xxxxxx UNIQUE), user_id, customer_*, shipping_address, city, payment_method, payment_provider, payment_status, payment_token, payment_link, payment_url, status (confirmed/…/refunded), subtotal, shipping_amount, discount_amount, coupon_code, campaign_discount, campaign_name, invoice_type, company_name, tax_office, tax_number, legal_consent_at/ip, cargo_company, tracking_number, barcode_url | → profiles SET NULL |
| `order_items` | order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity | → orders CASCADE; product/variant SET NULL |
| `newsletter_subscribers` | email (regex CHECK, lower unique index) | — |
| `customer_addresses` | user_id, title, full_name, phone, city, district, address_line, is_default (kısmi unique index: kullanıcıda tek default) | → auth.users |
| `wishlists` | user_id, product_id; UNIQUE(user_id, product_id) | → products CASCADE |
| `blog_posts` (migrasyon 0012/0015) | title, slug, tag, author, published_at, image_url | — |
| `pages` (0015) | slug, title, content (HTML) | — |
| `contact_messages` (0015) | name, email, phone, message, is_read | — |
| `bank_accounts` (0015) | bank_name, iban, holder | — |
| `navigation_menus` (0014) | location, items jsonb | — |
| `homepage_sections` → `store_settings.homepage_sections` (0012/0014) | — | — |
| `campaigns` (0016/0017) | name, campaign_type, campaign_combination (best/stack), coupon_combination, starts_at, ends_at, is_active, rules | — |
| `campaign_rules` (0017/0019) | campaign_id, kural alanları (min tutar, kategori, ödeme yöntemi…) zorunlu alan CHECK'leri | → campaigns |
| `abandoned_carts` (0016) | session_id, customer_email, customer_name, cart_items jsonb, cart_total, status (abandoned/converted/recovered) | — |
| `email_logs` (20261204) | provider, to, subject, status, error, related_order | — |
| `shipping_carriers` (20261201) | carrier seed + Geliver ayarları | — |
| `suppliers`, `pricing_rules` (20261201120000 Faz-3b) | tedarikçi tanımı, kâr marjı kuralları | — |
| `meta_capi_settings` → `theme_config.meta_capi` (20261203) | — | — |
| `orders.barcode_url` (20261202) | barkod PDF linki | — |

RLS: tüm tablolarda etkin; katalog tablolarında `public read` + `has_role('admin')` yazma; siparişlerde "own orders read"; `place_order`/RPC'ler SECURITY DEFINER. Storage: `product-images` bucket politikaları (anon okuma, admin yazma).

### 4.2 JSON Şema Sözlüğü

**`store_settings.theme_config`** (migrasyon 0006 default'u + sonraki ek anahtarlar):
```jsonc
{
  "preset_name": "hongo-minimal",
  "colors": { "primary", "accent", "background", "surface", "text" },
  "typography": { "headingFont", "bodyFont" },
  "layout": { "borderRadius", "productAspectRatio", "gridColumns", "headerStyle", "heroHeight" },
  "sections_visibility": { "showTrustBadges", "showCategories", "showEditorialBanner", "showDealOfTheDay", "showBlog" },
  // Çalışma zamanında eklenen özel anahtarlar:
  "shipping_config": {
    "provider": "manual_table | geliver | kargonomi | custom_webhook",
    "pricing_mode": "fixed | manual_desi | live_api",
    "security_margin_percent": 10,          // canlı fiyata eklenir (0-100 clamp)
    "preferred_carrier": "auto_cheapest | <firma kodu>",
    "sender_warehouse": { "name", "phone", "address", "city", "geliver_address_id" }
  },
  "whatsapp_provider": "none | <sağlayıcı>",
  "whatsapp_api_url", "whatsapp_api_key", "whatsapp_instance",
  "whatsapp_send_payment_link": true,
  "whatsapp_payment_template": "{musteri_adi} {siparis_no} {tutar} {odeme_linki}",
  "meta_capi": { /* Meta Conversion API anahtarları (20261203 migrasyonu) */ }
}
```
> Beklenen: `theme_config` nesne CHECK'i var (`store_settings_theme_object`), alt anahtar şemaları yok — doğrulama yalnızca uygulama katmanında.

**`store_settings.homepage_config`**:
```jsonc
{
  "corporate_pricing": {          // B2B kurumsal fiyatlandırma (pricing.ts normalizeCorporatePricing)
    "groups":      [{ "id", "name", "discountPercent", "description" }],
    "assignments": [{ "id", "email", "userId", "groupId" }],
    "productPrices": [{ "id", "targetType": "user|group", "targetId", "email", "productId", "specialPrice" }]
  },
  "checkout_upsell": { /* /admin/kasa-onu */ }
}
```

**`products.specifications`** (jsonb dizi; her eleman `{key, value}`) — özel `_meta_*` anahtarları:
| Anahtar | Tip | Tüketici |
|---|---|---|
| `_meta_moq` | string→int (1–100000 clamp) | RPC `resolve_b2b_moq`, `normalized_cart_items`, `place_order` |
| `_meta_price_tiers` | JSON string veya dizi: `[{ "minQty", "unitPrice" | "discountPercent" }]` | RPC `resolve_b2b_unit_price`, `calculateTieredUnitPrice` (pricing.ts) |
| `_meta_vat_rate` | sayı | checkout/fatura hesapları, ürün meta (`product-meta.ts`) |
| `_meta_price_locked` | boolean | XML güncellemelerinde fiyat koruma (`isPriceLocked`) |
| `_meta_seo_title` / `_meta_seo_description` | string | vitrin `<head>` meta |
| `_meta_seo_*` (diğer) | string | sitemap/OG alanları |
| `_meta_desi`, `_meta_unit` | sayı/string | kargo desi tablosu |
| priceMode / marginPercent / fixedAdd / vatPercent | sayı | XML içe aktarımda fiyat kuralı izi (`admin.import-export.tsx:425-431`) |

**`product_variants.color_hex`**: legacy hex kolonu üzerine JSON meta taşıyıcı — `encodeVariantMeta/decodeVariantMeta` (`src/lib/variant-attributes.ts`): `{ attributes, compare_at_price, is_active, image_url, color_hex }`.

### 4.3 RPC Fonksiyonları
| Fonksiyon | Girdi | İş mantığı / yan etki |
|---|---|---|
| `has_role(uuid, app_role)` | user, role | RLS politikalarında kullanılan STABLE yardımcı |
| `handle_new_user()` (trigger) | auth.users INSERT | profiles + customer rolü; ilk kullanıcı admin (seed'de) |
| `grant_admin_by_email(text)` | email | Sadece backend SQL; PUBLIC'den revoke |
| `set_admin_role(uuid, bool)` | user, flag | Admin rolü ver/al; kendi yetkisini kaldıramaz |
| `place_order(jsonb _customer, jsonb _items)` | müşteri + sepet | **4 kez yeniden yazılmış nihai sürüm** (20261208): fatura doğrulama (TCKN/VKN), `legal_consent`, MOQ guard (`resolve_b2b_moq`), kademe fiyat (`resolve_b2b_unit_price`), stok kilidi (`FOR UPDATE`), stok düşümü, hediye ürün kalem stoğu, `calculate_cart_discounts_internal` ile kupon+kampanya, kargo eşiği, `abandoned_carts` → converted |
| `order_status_stock()` (trigger) | orders.status UPDATE | cancelled/refunded → stok iade; reaktivasyonda stok yeterli değilse EXCEPTION |
| `coupon_discount(text, numeric, bool)` | kod, ara toplam, kilit | Kupon doğrulama + iskonto hesabı; `_lock=true` → FOR UPDATE |
| `validate_coupon(text, jsonb)` | kod, sepet | DB fiyatlarından ara toplam yeniden hesaplar (güvenli halka açık doğrulama) |
| `calculate_cart_discounts_internal(jsonb, text, bool, text)` | sepet, kupon, kilit, ödeme | Kupon + kampanya kombinasyon motoru: `campaign_discount_for` çağırır, best/stack gruplar, en avantajlı kombinasyonu seçer; kilitleme modunda `used_count` artırır |
| `normalized_cart_items(jsonb)` | sepet | MOQ guard + kademe birim fiyat; 50 satır/10000 adet limiti |
| `campaign_discount_for / campaign_gifts_internal` | kampanya, sepet | Kampanya indirimi ve hediye ürün üretimi (0017 migrasyonu) |
| `resolve_b2b_moq(jsonb)` | specifications | `_meta_moq` → int (1–100000); IMMUTABLE, yalnızca service_role |
| `resolve_b2b_unit_price(numeric, jsonb, int)` | fiyat, specs, adet | `_meta_price_tiers` → uygun kademe birim fiyatı; IMMUTABLE, service_role |
| `track_order(text, text)` | sipariş no, e-posta | Halka açık sipariş takibi (e-posta eşleşmesi zorunlu) |
| `admin_customers()` | — | Admin: müşteri listesi + sipariş sayısı + ciro |
| `get_effective_discount(p_user_id)` | user | b2b_groups + profiles üzerinden etkin iskonto (b2b-pricing.ts çağırır) |
| `is_valid_tckn(text)`, `is_valid_vkn(text)` | numara | 20261207 migrasyonu place_order'ında çağrılır — **bkz. Bölüm 7.3 risk** |

---

## 5. Çekirdek İş Mantığı ve Entegrasyon Akışları (Metinsel)

### 5.1 Sipariş & Ödeme Akışı
```
Sepet (client, localStorage+supabase)
  → checkout.tsx: RPC validate_coupon / calculate_cart_discounts önizleme
  → "Siparişi Onayla": server function (checkout.functions.ts)
      └─ RPC place_order(_customer, _items)   [place_order: fatura doğrulaması,
          MOQ + kademe fiyat, stok FOR UPDATE + düşüm, kupon/kampanya, kargo]
  → Ödeme yöntemi dalı:
      cod            → payment_provider='cod', sipariş pending, e-posta
      transfer       → 'bank_transfer' + Havale bilgileri (bank_accounts)
      card + iyzico  → payment-gateway.server.ts:createIyzicoCheckoutForm
                       (iyzico checkoutform init → token saklanır → callback
                        /api/public/payment/iyzico → finalize.server.ts)
      card + paytr   → createPaytrIframeToken (get-token; non_3d/3D test modu)
                       → iframe → callback /api/public/payment.paytr.callback
                       (hash doğrulama) → finalize
      paytr_link     → createPaytrLink (odeme/api/link/create; 24s expiry;
                       payment_url saklanır; WhatsApp link mesajı opsiyonel)
  → finalize.server.ts: payment_status='paid', status='confirmed',
      e-posta (order-emails.server.ts), stok zaten place_order'da düşüldü
  → Sipariş iptal/iade → trigger order_status_stock stoğu geri koyar
```
Ödeme kimlik bilgileri: `src/lib/payments/credentials.server.ts` (env veya store_settings), imzalar `payments/signing.ts` (PayTR HMAC b64, iyzico SHA1 auth).

### 5.2 Canlı Kargo & Barkod Akışı
```
Checkout kargo teklifi:
  shipping-calculator.ts (desi tablosu, eşik) 
  → shipping-provider.functions.ts (server function)
  → fetchBestLiveShippingRate (shipping-provider.server.ts)
      readRuntimeShippingConfig: store_settings.theme_config.shipping_config + env SHIPPING_API_KEY
      pricing_mode=live_api değilse → null → desi tablosu fallback
      POST {base_url}/rates (custom_webhook'ta base_url direkt) — 3 sn timeout (SHIPPING_API_TIMEOUT_MS)
      extractBestRate: offers/rates/quotes/… çok biçimli ayrıştırma, en ucuz seçilir
      fiyat = canlı × (1 + security_margin_percent)

Admin barkod:
  /admin/siparisler → createShipmentLabelForOrder(orderId, preferredCarrier)
      → provider=geliver: geliver.server.ts dispatchGeliverShipment
         (gönderici adres ID: sender_warehouse.geliver_address_id || geliver_sender_address_id;
          strateji: cheapest/specific; sipariş satırındaki taşıyıcı seçimi mağaza stratejisini ezer)
      → provider=custom_webhook: POST /shipments payload (15 sn timeout) → extractShipmentLabel
      → orders.cargo_company/tracking_number/barcode_url güncelle; status → 'shipped'
      → notifyShipment e-postası (hata olsa da akış bozulmaz)
Geliver webhook: /api/public/webhooks/geliver → GELIVER_WEBHOOK_SECRET → durum senkronu
```
Yan etki riski: barkod üretimi `status='shipped'` yazar ancak `payment_status`'a dokunmaz; kapıda ödemede akış admin'e bağlıdır.

### 5.3 B2B Fiyatlandırma & Proforma Teklif
- **Veri iki yerde:** (a) `profiles.status + b2b_groups + get_effective_discount` (DB), (b) `store_settings.homepage_config.corporate_pricing` (JSON: groups/assignments/productPrices). `b2b-pricing.ts useB2BPricing()` ikisini birleştirir: `discountRate = max(dbRate, group.discountPercent)`, özel ürün fiyatı önce "user" sonra "group" eşleşmesi (`findSpecialProductPrice`).
- **Vitrin fiyatı:** `pricing.ts resolveEffectiveUnitPrice` — öncelik: sabit özel fiyat > grup iskontosu × kademe (min'i seçer) > liste/kademe. Kademe: `calculateTieredUnitPrice` (`minQty <= quantity` olan en yüksek kademe; `unitPrice` veya `discountPercent`).
- **Sunucu:** `place_order` yalnızca `_meta_price_tiers` kademesini uygular; **JSON grubu iskontosunu uygulamaz** (bkz. 7.2).
- **Proforma:** `src/components/admin/ProformaQuoteModal.tsx` — kurumsal müşteriye adet kademeli proforma teklifi üretir; PDF tarayıcıda oluşturulur (`proforma-config.ts` şablon/firma bilgileri `store_settings`'ten).

### 5.4 Tedarikçi XML Senkronizasyonu & Toplu İçe/Dışa Aktarım
- Manuel: `admin.import-export.tsx` → `import-export.ts` (analyzeXml/xmlGrid/guessMapping/buildRows; CSV/XLSX/XML; 150 MB limit; localStorage'da tedarikçi şablonları `import-templates`). Fiyat: `adjustPrice` (yüzde + sabit + KDV + yuvarlama 90/99/00). Varyantlar `attributeSignature` ile eşleştirilir.
- Otomatik: `supplier-sync.server.ts` + `xml-sync.server.ts` (`/api/public/supplier-sync` tetikleme; kural tablosu `pricing_rules` — kâr marjı, KDV, yuvarlama, fiyat kilidi `_meta_price_locked`).
- Dışa aktarım: CSV/XLSX/XML (pazaryeri şeması) + Google Merchant feed (`google-merchant-feed.ts`, `/api/public/feeds/google-merchant.xml`).
- "XML'de olmayanların stoğunu 0 yap/pasife al" seçeneği eksik SKU'ları `stock_quantity=0, is_active=false` yapar.

### 5.5 E-posta, WhatsApp ve Cron Otomasyonları
- **Sağlayıcı yönlendirme:** `email.functions.ts` — store_settings.email_provider: `resend` (REST API), `brevo`, `ses`/`smtp` (nodemailer). Tüm gönderimler `email_logs` tablosuna yazılır (provider, to, subject, status, error).
- **Şablonlar:** `email-templates.ts` — sipariş onayı, kargo bildirimi (`notifyShipment`), terk edilen sepet hatırlatması, iletişim formu, yönetici bildirimleri. `order-emails.server.ts` tetikleyiciler.
- **WhatsApp:** `whatsapp.server.ts` + `theme_config.whatsapp_*`; PayTR Link ödemesinde müşteriye ödeme linki mesajı (`payment-gateway.server.ts:187-203`).
- **Cron:** `POST /api/cron/abandoned-cart-emails` — `Authorization: Bearer $LOVABLE_CRON_SECRET` (veya previous secret). Mantık: `abandoned_carts` where status='abandoned' and created_at < now()-24h, limit 100 → ilk 5 kalemle e-posta → başarılıysa status='recovered'. Coolify'da günlük cron ile çağrılmalı (Bölüm 9.2).

---

## 6. Geleneksel Ticari SaaS E-Ticaret Paketiyle Karşılaştırma Matrisi

| Yetenek | Bu sistem | Tipik SaaS (Shopify/İdeasoft/Ticimax vb.) |
|---|---|---|
| Lisans/maliyet | Açık kaynak kod, kendi VDS'i (~254 MB imaj, 4 vCPU paylaşımlı) — aylık SaaS bedeli yok; bakım yükü bizde | Aylık abonelik + komisyon; tema/uygulama maliyetleri |
| B2B teklif/proforma | ✔ Kurumsal gruplar, özel ürün fiyatı, adet kademeleri, MOQ, ProformaQuoteModal PDF — **çoğu SaaS'ta ek modül** | Genelde ek ücretli uygulama gerekir |
| Çoklu kargo sağlayıcı | ✔ Geliver/özel webhook canlı fiyat + 3 sn fallback desi tablosu + tek tık barkod PDF + webhook durum | Entegrasyon mağazasından kiralama |
| XML/Excel içe-dışa | ✔ Tedarikçi XML URL, şablonlar, kâr marjı motoru, Google Merchant feed | Pakete göre değişir, genelde sınırlı |
| Bayi grupları / ödeme kısıtı | Kısmi: grup iskontosu var; **grup bazlı ödeme yöntemi kısıtı yok** (roadmap) | Bazı SaaS'larda eklenti |
| Sepet birimleri/limitler | MOQ + 50 satır/10000 adet limiti, tek birim tipi (Adet) | SaaS'ta çoklu birim genelde yok |
| Terk edilen sepet / stok alarmı | ✔ abandoned_carts + cron e-posta; stok alarmları dashboard'da sinyal düzeyinde | Uygulama gerekir |
| SEO / 301 | Dinamik sitemap.xml, `_meta_seo_*`; **robots.txt Sitemap yolu göreli, 301 yönetimi yok** (7.4) | Otomatik yönetim |
| Ön muhasebe / e-fatura | Sipariş fatura alanları (TCKN/VKN doğrulamalı), proforma PDF; **e-Fatura entegrasyonu yok** (roadmap Faz 3) | Entegratör eklentisi |
| Çoklu mağaza / white-label | ✔ Aynı kod tabanı, mağaza başına ayrı env+DB (Bölüm 9.4) | Enterprise paket gerekir |
| Elenen B2C kalabalığı | Sade B2B odaklı vitrin; ağır kampanya/oyunlaştırma kasıtlı olarak yok | B2C odaklı |

---

## 7. Tespit Edilen Bug'lar, Tutarsızlıklar ve Teknik Borçlar

1. **`admin.import-export.tsx` sütun uyuşmazlığı (yüksek).** Şablon başlığı ve `loadAll()` select'i `unit`, `vat_rate`, `desi`, `seo_title`, `seo_description`, `min_order_qty`, `barcode`, `brand`, `short_description`, `tags` kolonlarını **ürün tablosundaki düz kolonlar** gibi yazar/günceller (`admin.import-export.tsx:386-394, 415-424, 762`). Oysa B2B migrasyonundan sonra bu değerler `products.specifications` içindeki `_meta_vat_rate`, `_meta_desi`, `_meta_unit`, `_meta_seo_*` anahtarlarıyla taşınıyor (Bölüm 4.2). Sonuç: kolon varsa veri ikiye bölünür/kolon yoksa import hata üretir; dışa aktarım da `_meta_*`'dan okumadığı için eksik/yanlış doldurur. `product-meta.ts` yardımcıları kullanılarak normalize edilmeli.

2. **Kurumsal grup iskontosu vitrin-sunucu kopukluğu (yüksek).** Vitrin `pricing.ts resolveEffectiveUnitPrice` ile `homepage_config.corporate_pricing` grup iskontosunu uygular; ancak `place_order` (20261208) yalnızca `_meta_price_tiers` kademesini hesaplar — **JSON tabanlı grup iskontosu ve özel ürün fiyatı sipariş sunucusunda yok.** Müşteri vitrindind e düşük fiyat görür, sipariş listesinde tam fiyat oluşur. `calculate_cart_discounts_internal` / `place_order` içine `get_effective_discount` + corporate_pricing çözümü eklenmeli.

3. **`types.ts` ↔ migration RPC açığı (orta).** `place_order` (20261207/20261208) `public.is_valid_tckn`, `public.is_valid_vkn` çağırır; `b2b-pricing.ts` `get_effective_discount` RPC'sini çağırır; migrasyon dizininde bu üç fonksiyonun CREATE tanımı **bulunamadı** (yalnızca `resolve_b2b_moq`/`resolve_b2b_unit_price` 20261208 içinde tanımlı). Bunlar canlı DB'ye manuel uygulanmışsa `types.ts` ve migration geçmişi eksik kalır; sıfır kurulumda `place_order` çalışma zamanı hatası verir. `types.ts` otomatik üretim olduğu için de supabase/migrations'dan dokunmadan yeniden üretim gerekir.

4. **`public/robots.txt` göreli sitemap yolu + 301 yok (düşük-orta).** `Sitemap: /sitemap.xml` göreli — bazı tarayıcılar mutlak URL ister. Ayrıca eski alan adları için 301 yönlendirme tablosu/araç yok; SEO taşıma riski. Çözüm: mutlak `PUBLIC_SITE_URL` kullanımı + Coolify redirect kuralı.

5. **JSON-config bakım riski (orta, yapısal).** `theme_config` ve `homepage_config` şemasız jsonb; alt anahtarlar (`shipping_config`, `whatsapp_*`, `meta_capi`, `corporate_pricing`) yalnızca uygulama normalizasyonuyla doğrulanıyor (`normalizeCorporatePricing`, `normalizeSenderWarehouse`). Hatalı yazım sessizce default'a düşer (ör. `pricing_mode` bilinmeyen değer → "fixed", canlı kargo sessizce kapanır). Buna bağlı ikinci tutarsızlık: kargo kimliği env'den, WhatsApp/PayTR-Link ayarları JSON'dan okunur (Bölüm 1.4 notu).

6. **Diğer tespitler:**
   - `place_order` 4 ayrı tanım migrasyon geçmişinde; en güncel olanın `CREATE OR REPLACE` sırası kritik — `all_migrations.sql` sırasıyla yüklenmeli.
   - `payment-gateway.server.ts:132` e-posta yoksa fallback **sabit adres** (`musteri@taskentgroup.com`) — white-label kurulumlarda sızar.
   - `normalized_cart_items` adet limiti 10000, `place_order` eski sürümlerinde 99 — sürüm uyumsuzluğu karışıklığa yol açabilir (yalnız 20261208 sürümü 10000).
   - Barkod üretimi `status='shipped'` yazar; kapıda ödemede `payment_status` bağımsız — raporlama tutarsızlığı olabilir.
   - `admin-permissions.ts:47-48` regex tabanlı rol sınıflandırması kırılgan (ör. "customer_support" rolü NON_STAFF'a yakalanır).
   - Cron e-posta sonrası `status='recovered'` yazılması, manuel hatırlatma akışıyla çakışabilir.

---

## 8. Önceliklendirilmiş Geliştirme Yol Haritası

### Faz 1 — Düzeltmeler (şema değişikliği: hayır, migration: kısmi)
| İş paketi | Etkilenen dosyalar | Şema? |
|---|---|---|
| Import-export kolonlarını `_meta_*` sözlüğüne bağla | `admin.import-export.tsx`, `import-export.ts`, `product-meta.ts` | Hayır |
| `place_order`/`calculate_cart_discounts_internal` içine kurumsal grup iskontosu + özel fiyat ekle | migrasyon (yeni SQL), `checkout.functions.ts` | RPC güncelleme (yeni migrasyon) |
| Eksik RPC'leri migration'a yaz (`is_valid_tckn`, `is_valid_vkn`, `get_effective_discount`) + `types.ts` yeniden üret | `supabase/migrations` (yeni), `types.ts` | Evet (fonksiyon) |
| robots.txt mutlak sitemap + 301 yönlendirme planı | `public/robots.txt`, Coolify ayarları | Hayır |
| PayTR fallback e-postası kaldır → zorunlu e-posta doğrulaması | `payment-gateway.server.ts` | Hayır |

### Faz 2 — Sağlamlaştırma (şema: kısmi)
- JSON-config doğrulama katmanı (zod şemaları + admin UI'da uyarı): `theme.ts`, `homepage-sections.ts`, `pricing.ts`, `admin.appearance.tsx`.
- Grup bazlı ödeme yöntemi kısıtı (bayi gruplarına havale/zorunlu ödeme): migrasyon + `place_order` + `checkout.tsx`.
- Kargo/WhatsApp kimlik bilgilerinin env'e tam taşınması; `store_settings` JSON'ından sır temizliği.
- Barkod/kargo akışında `payment_status` politikası; `email_logs` üzerinde retry mekanizması.
- E2E test seti (vitest + keyingi akışlar: place_order × 5 ödeme yöntemi, MOQ, kademe).

### Faz 3 — Büyüme (şema: evet)
- e-Fatura/e-Arşiv entegratörü (yeni tablo: `einvoice_documents`) + sipariş→fatura zinciri.
- Stok alarm ve satın alma önerileri (dashboard modülü, `products.stock_quantity` eşiği kolonu).
- Çoklu para birimi/kur; pazaryeri feed'leri genişletme (Trendyol/Hepsiburada şemaları).
- White-label kurulum sihirbazı (Bölüm 9.4'ün otomasyonu).

---

## 9. Canlıya Alma (Deploy) ve Operasyonel Kontrol Listesi

### 9.1 Coolify Environment Variables (tam liste — sırsız)
```
# Supabase (build + runtime)
VITE_SITE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY        # Dockerfile ARG/ENV
SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_PUBLISHABLE_KEY      # runtime
# Kargo
SHIPPING_API_KEY, SHIPPING_API_BASE_URL, GELIVER_WEBHOOK_SECRET
# Site
PUBLIC_SITE_URL (veya SITE_URL)
# Cron
LOVABLE_CRON_SECRET, LOVABLE_CRON_SECRET_PREVIOUS (rotasyon sırasında ikisi birden)
# Ödeme (credentials.server.ts çözümüne göre)
PAYTR_MERCHANT_ID, PAYTR_MERCHANT_KEY, PAYTR_MERCHANT_SALT, IYZICO_* (adlar credentials.server.ts'te), SMTP/RESEND/BREVO/SES anahtarları
```
Kontrol: deploy sonrası `/api/health` benzeri bir probe yok — Coolify health check'i `/` 200'e bağlayın.

### 9.2 Cron Tanımları
- `POST {PUBLIC_SITE_URL}/api/cron/abandoned-cart-emails` — `Authorization: Bearer $LOVABLE_CRON_SECRET` — öneri: günlük 09:00. Alternatif: DB tarafında `pg_cron` ile http uzantısı; ancak mevcut kod HTTP uç bekliyor.

### 9.3 Docker / Bakım Komutları
```
docker build -t ecommerce-app .          # ~254 MB imaj
docker run -p 3000:3000 --env-file .env ecommerce-app
# Coolify: "npm run build" yerine Dockerfile kullanılır; health: GET /
# Log: Coolify UI → Logs; manuel: docker logs -f <container>
# Supabase yedek: pg_dump self-hosted instance (günlük), product-images bucket rsync/rclone
```

### 9.4 Yeni White-Label Kurulum Adımları
1. Yeni Supabase projesi aç → `supabase/migrations` sırayla uygula (24 dosya; `all_migrations.sql` sırası doğrulanmalı) → seed SQL.
2. İlk kullanıcıyı oluştur (ilk kullanıcı admin olur; `handle_new_user` trigger'ı) veya `grant_admin_by_email` backend SQL'i ile yükselt.
3. Coolify'da yeni uygulama: Dockerfile build + 9.1'deki env seti (yeni DB anahtarlarıyla).
4. `store_settings` tek satırını doldur: store_name, contact_*, free_shipping_threshold, shipping_fee, payment_provider, email_provider + `theme_config` (renk/tipografi/shipping_config/whatsapp_*) + `homepage_config.corporate_pricing` + `homepage_sections`.
5. Admin panelde: kategoriler → ürünler (XML şablonuyla) → kupon/kampanya → menüler → yasal sayfalar (`/admin/pages`) → banka hesapları.
6. Kargo: Geliver gönderici adres ID'sini `/admin/appearance` (veya `geliver_sender_address_id`) + `SHIPPING_API_KEY` env ile tanımla → "Bağlantı testi" butonu (`testShippingConnectionServer`).
7. PayTR/İyzico test modunu aç (`payment_test_mode=true`), test siparişi geçir, ardından canlıya al.
8. Cron kaydını ekle; `PUBLIC_SITE_URL` alan adını doğrula; robots/sitemap kontrolü.

---

### Ek: Hızlı "Nerede?" İndeksi
| Ne | Nerede |
|---|---|
| RBAC motoru | `src/lib/admin-permissions.ts`, `admin-roles.ts` |
| Vitrin veri sorguları | `src/lib/store-data.ts` |
| Ana sayfa bölüm tipleri | `src/lib/homepage-sections.ts`, `homepage.ts` |
| Sepet matematiği | `src/lib/cart-math.ts` |
| Kampanya istemci mantığı | `src/lib/campaigns.ts`, `bundles.ts` |
| Ödeme imza/credential | `src/lib/payments/*` |
| Callback finalize | `src/lib/payments/finalize.server.ts` |
| E-posta gönderim + log | `src/lib/email.functions.ts`, `email-templates.ts`, `order-emails.server.ts` |
| Kargo hesap/etiket | `src/lib/shipping-calculator.ts`, `shipping-provider.server.ts`, `shipping-label.ts`, `geliver.server.ts` |
| XML/CSV motoru | `src/lib/import-export.ts`, `xml-tree.ts`, `xml-sync.server.ts`, `supplier-sync.server.ts` |
| B2B | `src/lib/pricing.ts`, `b2b-pricing.ts`, `product-meta.ts`, `proforma-config.ts` |
| Terk edilen sepet | `src/lib/abandoned-cart.ts`, `routes/api/cron/abandoned-cart-emails.ts` |
| Sitemap/SEO | `src/lib/sitemap.ts`, `store-head.ts`, `public/robots.txt` |
