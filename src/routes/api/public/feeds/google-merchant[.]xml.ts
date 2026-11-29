import { createFileRoute } from "@tanstack/react-router";
import {
  buildGoogleMerchantFeedXml,
  resolveMerchantPrice,
  type GoogleMerchantProduct,
} from "@/lib/google-merchant-feed";

export const Route = createFileRoute("/api/public/feeds/google-merchant.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const [{ data: settings, error: settingsError }, { data: products, error: productsError }] =
            await Promise.all([
              supabaseAdmin.from("store_settings").select("store_name").limit(1).maybeSingle(),
              supabaseAdmin
                .from("products")
                .select(
                  "id,title,slug,description,base_price,brand,category_id,has_variants,stock_quantity,product_images(image_url,sort_order),product_variants(id,stock_quantity,price_override)",
                )
                .eq("is_active", true)
                .order("created_at", { ascending: false }),
            ]);

          if (settingsError) throw settingsError;
          if (productsError) throw productsError;

          const { data: categories } = await supabaseAdmin
            .from("categories")
            .select("id,name,parent_id")
            .eq("is_active", true);

          const categoryMap = new Map(categories?.map((c) => [c.id, c]) ?? []);

          const buildCategoryPath = (categoryId: string | null): string => {
            const parts: string[] = [];
            let current = categoryId ? categoryMap.get(categoryId) : undefined;
            const seen = new Set<string>();
            while (current && !seen.has(current.id)) {
              seen.add(current.id);
              parts.unshift(current.name);
              current = current.parent_id ? categoryMap.get(current.parent_id) : undefined;
            }
            return parts.join(" > ");
          };

          const inStockProducts = (products ?? []).filter((product) => {
            if (product.has_variants) {
              return (product.product_variants ?? []).some((variant) => variant.stock_quantity > 0);
            }
            return product.stock_quantity > 0;
          });

          const feedProducts: GoogleMerchantProduct[] = inStockProducts.map((product) => {
            const firstImage = [...(product.product_images ?? [])].sort(
              (a, b) => a.sort_order - b.sort_order,
            )[0];

            const price = resolveMerchantPrice({
              base_price: Number(product.base_price),
              has_variants: product.has_variants,
              product_variants: product.product_variants,
            });

            return {
              id: product.id,
              title: product.title,
              description: product.description,
              link: `${origin}/product/${encodeURIComponent(product.slug)}`,
              imageLink: firstImage?.image_url ?? `${origin}/placeholder-product.png`,
              availability: "in stock",
              price,
              currency: "TRY",
              brand: product.brand?.trim() || settings?.store_name || "Mağazam",
              googleProductCategory: buildCategoryPath(product.category_id) || "Mağaza",
            };
          });

          return new Response(
            buildGoogleMerchantFeedXml({
              origin,
              storeName: settings?.store_name || "Mağazam",
              products: feedProducts,
            }),
            {
              headers: {
                "content-type": "application/xml; charset=utf-8",
                "cache-control": "public, max-age=3600",
              },
            },
          );
        } catch (error) {
          console.error(error);
          return new Response("Feed oluşturulamadı", {
            status: 500,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }
      },
    },
  },
});
