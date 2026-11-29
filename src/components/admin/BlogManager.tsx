import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { StoreBlogPost } from "@/lib/store-data";
import { slugify } from "@/lib/catalog";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const empty = { title: "", slug: "", excerpt: "", content: "", tag: "Moda", author: "", image_url: "", published_at: new Date().toISOString().slice(0, 10), is_active: true };

export function BlogManager() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-blog-posts"],
    queryFn: async (): Promise<StoreBlogPost[]> => {
      const { data, error } = await supabase.from("blog_posts").select("*").order("sort_order").order("published_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const [editing, setEditing] = useState<{ id?: string; form: typeof empty } | null>(null);
  const set = (patch: Partial<typeof empty>) => setEditing((e) => e ? { ...e, form: { ...e.form, ...patch } } : e);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-blog-posts"] }); qc.invalidateQueries({ queryKey: ["store", "blog-posts"] }); };
  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const form = { ...editing.form, slug: editing.form.slug.trim() || slugify(editing.form.title) };
      if (!form.title.trim() || !form.slug || !form.image_url) throw new Error("Başlık ve görsel zorunlu");
      const { error } = editing.id
        ? await supabase.from("blog_posts").update(form).eq("id", editing.id)
        : await supabase.from("blog_posts").insert({ ...form, sort_order: data.length });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Blog yazısı kaydedildi"); setEditing(null); refresh(); }, onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("blog_posts").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Blog yazısı silindi"); refresh(); },
  });
  const toggle = useMutation({
    mutationFn: async (post: StoreBlogPost) => { const { error } = await supabase.from("blog_posts").update({ is_active: !post.is_active }).eq("id", post.id); if (error) throw error; }, onSuccess: refresh,
  });
  return <div className="mt-4">
    <div className="mb-4 flex justify-end"><Button onClick={() => setEditing({ form: empty })}><Plus /> Yeni yazı</Button></div>
    {isLoading && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
    <div className="space-y-3">{data.map((post) => <Card key={post.id} className="flex flex-wrap items-center gap-4 p-3">
      <img src={post.image_url} alt="" className="h-20 w-24 rounded object-cover" /><div className="min-w-48 flex-1"><p className="font-medium">{post.title}</p><p className="text-xs text-muted-foreground">{post.tag} · {post.published_at} · {post.author}</p></div>
      <Switch checked={post.is_active} onCheckedChange={() => toggle.mutate(post)} aria-label="Yayında" />
      <Button size="icon" variant="ghost" aria-label="Düzenle" onClick={() => setEditing({ id: post.id, form: { title: post.title, slug: post.slug, excerpt: post.excerpt, content: post.content, tag: post.tag, author: post.author, image_url: post.image_url, published_at: post.published_at, is_active: post.is_active } })}><Pencil /></Button>
      <Button size="icon" variant="ghost" aria-label="Sil" onClick={() => confirm("Blog yazısı silinsin mi?") && del.mutate(post.id)}><Trash2 /></Button>
    </Card>)}</div>
    <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing?.id ? "Yazıyı düzenle" : "Yeni blog yazısı"}</DialogTitle></DialogHeader>
      {editing && <div className="space-y-4">
        <div className="space-y-2"><Label>Görsel</Label><ImageUploadField folder="banners" value={editing.form.image_url || null} onChange={(url) => set({ image_url: url ?? "" })} /><Input value={editing.form.image_url} onChange={(e) => set({ image_url: e.target.value })} placeholder="veya görsel URL'si" /></div>
        <div className="space-y-2"><Label htmlFor="post-title">Başlık</Label><Input id="post-title" value={editing.form.title} onChange={(e) => set({ title: e.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="post-slug">Kısa bağlantı</Label><Input id="post-slug" value={editing.form.slug} onChange={(e) => set({ slug: e.target.value })} placeholder="Boş bırakılırsa başlıktan üretilir" /></div>
        <div className="space-y-2"><Label htmlFor="post-excerpt">Özet</Label><Textarea id="post-excerpt" rows={4} value={editing.form.excerpt} onChange={(e) => set({ excerpt: e.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="post-content">Tam yazı içeriği</Label><RichTextEditor id="post-content" value={editing.form.content} onChange={(content) => set({ content })} placeholder="Blog yazısını yazın…" minHeight={300} /><p className="text-xs text-muted-foreground">Başlık, liste, bağlantı ve görsel ekleyebilirsiniz; eski düz metin yazılar düzenlenebilir formatta açılır.</p></div>
        <div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2"><Label htmlFor="post-tag">Kategori</Label><Input id="post-tag" value={editing.form.tag} onChange={(e) => set({ tag: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="post-author">Yazar</Label><Input id="post-author" value={editing.form.author} onChange={(e) => set({ author: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="post-date">Yayın tarihi</Label><Input id="post-date" type="date" value={editing.form.published_at} onChange={(e) => set({ published_at: e.target.value })} /></div></div>
        <div className="flex items-center gap-3"><Switch id="post-active" checked={editing.form.is_active} onCheckedChange={(v) => set({ is_active: v })} /><Label htmlFor="post-active">Yayında</Label></div>
      </div>}
      <DialogFooter><Button variant="ghost" onClick={() => setEditing(null)}>Vazgeç</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Kaydet</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
