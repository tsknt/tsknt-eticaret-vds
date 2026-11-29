import { storeNameFromMatches } from "@/lib/store-head";
import { gridColsClass, useStoreTheme } from "@/lib/theme/use-theme";
import { cn } from "@/lib/utils";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { StoreLayout } from "@/components/store/StoreLayout";
import { ProductCard } from "@/components/store/ProductCard";
import { productsQuery } from "@/lib/store-data";
import { useCart } from "@/lib/cart";

export const Route = createFileRoute("/favorites")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Favorilerim | ${s}` },
      { name: "description", content: "Beğendiğiniz ürünleri tek yerde görün." },
      { property: "og:title", content: `Favorilerim | ${s}` },
      { property: "og:description", content: "Beğendiğiniz ürünleri tek yerde görün." },
    ],
    };
  },
  component: FavoritesPage,
});

function FavoritesPage() {
  const cols = useStoreTheme().layout.gridColumns;
  const { favorites } = useCart();
  const { data: products = [] } = useQuery(productsQuery);
  const list = products.filter((p) => favorites.includes(p.id));
  return (
    <StoreLayout>
      <div className="container-store py-14">
        <h1 className="mb-10 text-center text-4xl font-semibold">Favorilerim</h1>
        {list.length === 0 ? (
          <p className="py-16 text-center text-muted-foreground">Henüz favori ürününüz yok. <Link to="/shop" className="underline underline-offset-4">Mağazaya göz atın</Link></p>
        ) : (
          <div className={cn("grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3", gridColsClass(cols))}>{list.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        )}
      </div>
    </StoreLayout>
  );
}
