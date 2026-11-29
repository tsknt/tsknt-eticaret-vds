import { createFileRoute } from "@tanstack/react-router";
import { buildSitemapXml, type SitemapEntry } from "@/lib/sitemap";

// Public sitemap: every active product and category, built from the database on each hour.
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const [products, categories] = await Promise.all([
            supabaseAdmin
              .from("products")
              .select("slug,created_at")
              .eq("is_active", true)
              .order("created_at", { ascending: false }),
            supabaseAdmin
              .from("categories")
              .select("slug")
              .eq("is_active", true)
              .order("sort_order"),
          ]);
          if (products.error) throw products.error;
          if (categories.error) throw categories.error;

          const entries: SitemapEntry[] = [
            { path: "/" },
            { path: "/shop" },
            ...(categories.data ?? []).map((category) => ({
              path: `/shop?category=${encodeURIComponent(category.slug)}`,
            })),
            ...(products.data ?? []).map((product) => ({
              path: `/product/${encodeURIComponent(product.slug)}`,
              lastmod: product.created_at,
            })),
          ];

          return new Response(buildSitemapXml(origin, entries), {
            headers: {
              "content-type": "application/xml; charset=utf-8",
              "cache-control": "public, max-age=3600",
            },
          });
        } catch (error) {
          console.error(error);
          return new Response("Sitemap oluşturulamadı", {
            status: 500,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }
      },
    },
  },
});
