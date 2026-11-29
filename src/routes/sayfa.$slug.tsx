import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { StoreLayout } from "@/components/store/StoreLayout";
import { RichText } from "@/components/store/RichText";
import { pageQuery } from "@/lib/store-data";

export const Route = createFileRoute("/sayfa/$slug")({
  loader: async ({ params, context }) => {
    const page = await context.queryClient.ensureQueryData(pageQuery(params.slug));
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData, matches }) => {
    const s = storeNameFromMatches(matches);
    const title = loaderData ? `${loaderData.title} | ${s}` : `Sayfa bulunamadı | ${s}`;
    const desc = loaderData ? loaderData.content.replace(/<[^>]*>/g, " ").replace(/[#\-\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 155) : "Aradığınız sayfa bulunamadı.";
    return { meta: [
      { title }, { name: "description", content: desc },
      { property: "og:title", content: title }, { property: "og:description", content: desc },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" },
      ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
    ] };
  },
  notFoundComponent: () => (
    <StoreLayout><div className="container-store py-28 text-center"><h1 className="text-3xl font-semibold">Sayfa bulunamadı</h1><Link to="/" className="mt-6 inline-block underline">Ana sayfaya dön</Link></div></StoreLayout>
  ),
  component: CmsPage,
});

function CmsPage() {
  const { slug } = Route.useParams();
  const { data: page } = useSuspenseQuery(pageQuery(slug));
  if (!page) return null;
  return (
    <StoreLayout>
      <article className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="text-4xl font-medium md:text-5xl">{page.title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">Son güncelleme: {new Date(page.updated_at).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" })}</p>
        <div className="mt-10"><RichText content={page.content} /></div>
      </article>
    </StoreLayout>
  );
}
