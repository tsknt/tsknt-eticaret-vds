import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { StoreLayout } from "@/components/store/StoreLayout";
import { RichText } from "@/components/store/RichText";
import { blogPostQuery } from "@/lib/store-data";

export const Route = createFileRoute("/blog_/$slug")({
  loader: async ({ params, context }) => {
    const post = await context.queryClient.ensureQueryData(blogPostQuery(params.slug));
    if (!post) throw notFound();
    return post;
  },
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.title} | Kurumsal Tedarik Blogu` : "Yazı bulunamadı | Kurumsal Tedarik Blogu";
    const desc = loaderData?.excerpt?.slice(0, 160) || "Kurumsal tedarik blogumuzdan yazılar.";
    const img = loaderData?.image_url?.startsWith("https://") ? loaderData.image_url : null;
    return { meta: [
      { title }, { name: "description", content: desc },
      { property: "og:title", content: title }, { property: "og:description", content: desc },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary_large_image" },
      ...(img ? [{ property: "og:image", content: img }, { name: "twitter:image", content: img }] : []),
      ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
    ] };
  },
  notFoundComponent: () => (
    <StoreLayout><div className="container-store py-28 text-center"><h1 className="text-3xl font-semibold">Yazı bulunamadı</h1><Link to="/blog" className="mt-6 inline-block underline">Bloga dön</Link></div></StoreLayout>
  ),
  component: BlogPostPage,
});

function BlogPostPage() {
  const { slug } = Route.useParams();
  const { data: post } = useSuspenseQuery(blogPostQuery(slug));
  if (!post) return null;
  return (
    <StoreLayout>
      <article className="mx-auto max-w-3xl px-4 py-16">
        <Link to="/blog" className="text-sm text-muted-foreground hover:underline">← Kurumsal Tedarik Blogu</Link>
        <p className="mt-6 text-xs font-medium uppercase tracking-wider text-muted-foreground">{post.tag} · {new Date(`${post.published_at}T00:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" })}</p>
        <h1 className="mt-3 text-4xl font-medium leading-tight md:text-5xl">{post.title}</h1>
        {post.author && <p className="mt-3 text-sm">Yazan {post.author}</p>}
        <img src={post.image_url} alt={post.title} className="mt-8 aspect-[16/9] w-full object-cover" />
        <div className="mt-10">{post.content.trim() ? <RichText content={post.content} /> : <p className="text-lg leading-8 text-muted-foreground">{post.excerpt}</p>}</div>
      </article>
    </StoreLayout>
  );
}
