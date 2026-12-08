import {
  absoluteStoreUrl,
  breadcrumbJsonLd,
  jsonLdScript,
  productJsonLd,
  storeNameFromMatches,
  storeSeoHead,
  truncateDescription,
} from "@/lib/store-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { VariantPicker } from "@/components/store/VariantPicker";
import { ProductBundlesSection } from "@/components/store/ProductBundlesSection";
import { ProductCard } from "@/components/store/ProductCard";
import { productQuery, productsQuery, useStoreSettings, totalStock } from "@/lib/store-data";
import { discountPercent } from "@/lib/catalog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { WhatsAppProductButton } from "@/components/store/WhatsAppButtons";
import { DEFAULT_WHATSAPP_GREETING } from "@/lib/whatsapp";
import { trackViewItem } from "@/lib/analytics";
import { descriptionToHtml } from "@/lib/html";
import { isInternalSpecKey, splitProductSpecifications } from "@/lib/product-meta";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ params, context }) => {
    try {
      return { product: await context.queryClient.ensureQueryData(productQuery(params.slug)) };
    } catch {
      return { product: null };
    }
  },
  head: ({ matches, loaderData, params }) => {
    const storeName = storeNameFromMatches(matches);
    const product = loaderData?.product ?? null;
    const requestedPath = `/product/${encodeURIComponent(params.slug)}`;

    if (!product) {
      return storeSeoHead({
        storeName,
        title: "Ürün bulunamadı",
        description: "Aradığınız ürün bulunamadı veya satıştan kaldırıldı.",
        path: requestedPath,
        noIndex: true,
      });
    }

    const path = `/product/${encodeURIComponent(product.slug)}`;
    const url = absoluteStoreUrl(path);
    const meta = splitProductSpecifications(product.specifications).meta;
    const title = meta.seoTitle.trim() || product.title;
    const description =
      truncateDescription(meta.seoDescription) ??
      truncateDescription(product.description) ??
      `${product.title} fiyatı, seçenekleri ve stok durumu. ${storeName} güvencesiyle hızlı teslimat.`;

    return {
      ...storeSeoHead({
        storeName,
        title,
        description,
        path,
        image: product.images.find((image) => /^https?:\/\//i.test(image)) ?? null,
      }),
      scripts: [
        jsonLdScript(
          productJsonLd(
            {
              title: product.title,
              slug: product.slug,
              description: meta.seoDescription.trim() || product.description,
              sku: product.sku ?? null,
              brand: product.brand,
              images: product.images.map((image) => absoluteStoreUrl(image)),
            },
            { url, storeName, price: product.base_price, inStock: totalStock(product) > 0 },
          ),
        ),
        jsonLdScript(
          breadcrumbJsonLd([
            { name: "Ana Sayfa", url: absoluteStoreUrl("/") },
            { name: "Mağaza", url: absoluteStoreUrl("/shop") },
            { name: product.title, url },
          ]),
        ),
      ],
    };
  },
  component: ProductPage,
});

function ProductPage() {
  const { slug } = Route.useParams();
  const { data: product, isLoading } = useQuery(productQuery(slug));
  const { data: all = [] } = useQuery(productsQuery);
  const { data: settings } = useStoreSettings();
  const [active, setActive] = useState(0);

  if (isLoading) return <StoreLayout><div className="container-store grid gap-12 py-12 md:grid-cols-2"><div className="aspect-[3/4] animate-pulse bg-stone" /><div /></div></StoreLayout>;
  if (!product) return (
    <StoreLayout>
      <div className="container-store py-32 text-center">
        <h1 className="text-3xl font-semibold">Ürün bulunamadı</h1>
        <Link to="/shop" className="mt-6 inline-block underline underline-offset-4">Mağazaya dön</Link>
      </div>
    </StoreLayout>
  );

  useEffect(() => {
    trackViewItem({ id: product.sku?.trim() || product.slug, name: product.title, price: product.base_price, currency: "TRY" });
  }, [product.id, product.base_price]);

  const off = discountPercent(product.base_price, product.compare_at_price);
  const related = all.filter((p) => p.id !== product.id && p.category_id === product.category_id).slice(0, 4);
  const stock = totalStock(product);
  const fmt = (d: number) => new Date(Date.now() + d * 864e5).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
  const excerpt = product.description ? (() => {
    const plain = product.description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return plain.length > 160 ? plain.slice(0, 160).trimEnd() + "…" : plain || null;
  })() : null;
  const descriptionHtml = descriptionToHtml(product.description);
  const visibleSpecs = product.specifications.filter((spec) => !isInternalSpecKey(spec.key));
  const b2bMeta = splitProductSpecifications(product.specifications).meta;

  return (
    <StoreLayout>
      <div className="border-t">
        <div className="container-store pt-6">
          <nav className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Link to="/" className="hover:text-foreground">Ana Sayfa</Link><ChevronRight className="h-3.5 w-3.5" />
            <Link to="/shop" className="hover:text-foreground">Mağaza</Link><ChevronRight className="h-3.5 w-3.5" />
            <span className="text-foreground/80">{product.title}</span>
          </nav>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
            <div className="grid gap-4 md:grid-cols-[110px_1fr]">
              <div className="order-2 flex gap-3 overflow-x-auto md:order-1 md:max-h-[640px] md:flex-col md:overflow-y-auto">
                {product.images.map((img, k) => (
                  <button key={img} onClick={() => setActive(k)} className={cn("w-20 shrink-0 border bg-[#F7F7F7] md:w-full", k === active ? "border-foreground" : "border-border hover:border-foreground/40")}>
                    <img src={img} alt="" className="aspect-[4/5] w-full object-contain p-1" />
                  </button>
                ))}
              </div>
              <div className="relative order-1 self-start border bg-[#F7F7F7] md:order-2">
                {product.images[active] && <img src={product.images[active]} alt={product.title} className="aspect-[4/5] w-full object-contain p-4" />}
                {off && <span className="absolute left-4 top-4 bg-sale px-2.5 py-1 text-xs font-bold text-sale-foreground">-%{off}</span>}
              </div>
            </div>
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h1 className="text-4xl font-medium leading-tight md:text-[2.6rem]">{product.title}</h1>
              {(settings?.show_product_sku ?? true) && product.sku && (
                <p className="mt-2 text-xs uppercase tracking-wide text-muted-foreground">Ürün Kodu: <span className="font-medium text-foreground">{product.sku}</span></p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                <span className={cn("border px-2 py-0.5 text-[11px] font-semibold uppercase", stock > 0 ? "border-success text-success" : "border-sale text-sale")}>{stock > 0 ? "Stokta" : "Tükendi"}</span>
              </div>
              {excerpt && <p className="mt-5 leading-relaxed text-muted-foreground">{excerpt}</p>}
              <div className="mt-6">
                <VariantPicker key={product.id} product={product} detailed moq={b2bMeta.moq} priceTiers={b2bMeta.priceTiers} />
              </div>
              {settings?.whatsapp_product_button_enabled && settings.whatsapp_phone && (
                <WhatsAppProductButton
                  phone={settings.whatsapp_phone}
                  greeting={settings.whatsapp_greeting || DEFAULT_WHATSAPP_GREETING}
                  title={product.title}
                  sku={product.sku}
                  slug={product.slug}
                />
              )}
              <div className="mt-8 space-y-3 border-t pt-6 text-sm">
                <p className="flex items-center gap-2.5"><Truck className="h-4 w-4" strokeWidth={1.5} /><span className="font-medium">Tahmini teslimat:</span><span className="text-muted-foreground">{fmt(3)} – {fmt(6)}</span></p>
                <p className="flex items-center gap-2.5"><RotateCcw className="h-4 w-4" strokeWidth={1.5} /><span className="text-muted-foreground">Satın alımdan itibaren <span className="font-semibold text-foreground">14 gün</span> içinde ücretsiz iade.</span></p>
              </div>
              <div className="mt-6 flex items-center gap-3 bg-stone px-6 py-5 text-sm"><ShieldCheck className="h-5 w-5 shrink-0" strokeWidth={1.5} />256-bit SSL ve 3D Secure ile güvenli ödeme</div>
            </div>
          </div>

          <ProductBundlesSection productId={product.id} />

          <Tabs defaultValue="desc" className="mt-20">
            <TabsList className="h-auto w-full justify-center gap-8 rounded-none border-b bg-transparent p-0">
              {[["desc", "Açıklama"], ...(visibleSpecs.length ? [["specs", "Teknik Özellikler"]] : []), ["ship", "Kargo & İade"]].map(([v, l]) => (
                <TabsTrigger key={v} value={v!} className="rounded-none border-b-2 border-transparent bg-transparent px-1 pb-4 [font-family:var(--theme-font-heading)] text-xl shadow-none data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none">{l}</TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value="desc" className="mx-auto max-w-3xl py-10 leading-relaxed text-muted-foreground">
              {descriptionHtml ? (
                <div className="rich-text" dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
              ) : (
                "Açıklama bulunmuyor."
              )}
            </TabsContent>
            <TabsContent value="specs" className="mx-auto max-w-3xl py-10">
              <dl className="divide-y border">
                {visibleSpecs.map((s, k) => (
                  <div key={k} className="grid grid-cols-2 gap-4 px-5 py-3 text-sm odd:bg-stone"><dt className="font-medium">{s.key}</dt><dd className="text-muted-foreground">{s.value}</dd></div>
                ))}
              </dl>
            </TabsContent>
            <TabsContent value="ship" className="mx-auto max-w-3xl py-10 leading-relaxed text-muted-foreground">Siparişleriniz 1-3 iş günü içinde kargoya verilir. Teslimattan itibaren 14 gün içinde ücretsiz iade edebilirsiniz.</TabsContent>
          </Tabs>

          {related.length > 0 && (
            <section className="border-t py-20">
              <p className="mb-2 text-center text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Koleksiyon</p>
              <h2 className="mb-12 text-center text-4xl font-medium">Benzer ürünler</h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">{related.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            </section>
          )}
        </div>
      </div>
    </StoreLayout>
  );
}
