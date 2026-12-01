import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { StoreLayout } from "@/components/store/StoreLayout";
import { blogPostsQuery } from "@/lib/store-data";

export const Route = createFileRoute("/blog")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Kurumsal Tedarik Blogu | ${s}` },
      { name: "description", content: "Kurumsal tedarik, ofis, kırtasiye ve endüstriyel çözümler üzerine ilham veren yazılar." },
      { property: "og:title", content: `Kurumsal Tedarik Blogu | ${s}` },
      { property: "og:description", content: "Kurumsal tedarik, ofis, kırtasiye ve endüstriyel çözümler üzerine ilham veren yazılar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    };
  },
  component: BlogPage,
});

function BlogPage() {
  const { data: posts = [], isLoading } = useQuery(blogPostsQuery);
  return <StoreLayout><div className="mx-auto max-w-[1200px] px-4 py-16">
    <div className="mb-12 text-center"><h1 className="text-4xl font-medium md:text-[45px]">Kurumsal Tedarik Blogu</h1><p className="mt-2 text-lg text-muted-foreground">En yeni ve ilham veren yazılar</p></div>
    {isLoading && <p className="py-20 text-center text-muted-foreground">Yazılar yükleniyor…</p>}
    {!isLoading && !posts.length && <p className="py-20 text-center text-muted-foreground">Henüz yayınlanmış yazı yok.</p>}
    <div className="grid gap-10 md:grid-cols-3">{posts.map((post) => <article key={post.id}>
      <Link to="/blog/$slug" params={{ slug: post.slug }}><img src={post.image_url} alt={post.title} className="aspect-[6/7] w-full object-cover" /></Link>
      <p className="mt-5 text-xs font-medium uppercase tracking-wider text-muted-foreground">{post.tag} · {new Date(`${post.published_at}T00:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" })}</p>
      <h2 className="mt-3 text-2xl font-medium leading-tight"><Link to="/blog/$slug" params={{ slug: post.slug }} className="hover:underline">{post.title}</Link></h2>
      <p className="mt-3 text-base leading-7 text-muted-foreground">{post.excerpt}</p>
      {post.author && <p className="mt-4 text-sm font-medium">Yazan {post.author}</p>}
      <Link to="/blog/$slug" params={{ slug: post.slug }} className="mt-4 inline-block text-sm font-semibold uppercase tracking-wider underline underline-offset-4">Devamını oku</Link>
    </article>)}</div>
  </div></StoreLayout>;
}
