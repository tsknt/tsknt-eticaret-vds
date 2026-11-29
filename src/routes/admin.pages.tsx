import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { slugify } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/admin/pages")({ component: PagesAdmin });

type Form = { title: string; slug: string; content: string; is_published: boolean };
const empty: Form = { title: "", slug: "", content: "", is_published: true };

function PagesAdmin() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-pages"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pages").select("*").order("title");
      if (error) throw error;
      return data;
    },
  });
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null);
  const set = (patch: Partial<Form>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-pages"] }); qc.invalidateQueries({ queryKey: ["store", "page"] }); };
  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const form = { ...editing.form, title: editing.form.title.trim(), slug: slugify(editing.form.slug.trim() || editing.form.title) };
      if (!form.title || !form.slug) throw new Error("Başlık zorunlu");
      const { error } = editing.id ? await supabase.from("pages").update(form).eq("id", editing.id) : await supabase.from("pages").insert(form);
      if (error) throw new Error(error.code === "23505" ? "Bu kısa bağlantı zaten kullanılıyor" : error.message);
    },
    onSuccess: () => { toast.success("Sayfa kaydedildi"); setEditing(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("pages").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Sayfa silindi"); refresh(); },
  });
  return (
    <div className="max-w-4xl">
      <AdminPageHeader title="Sayfalar (CMS)" description="Hakkımızda, sözleşmeler ve diğer kurumsal sayfalar. Mağazada /sayfa/kisa-baglanti adresinde yayınlanır." />
      <div className="mb-4 flex justify-end"><Button onClick={() => setEditing({ form: empty })}><Plus /> Yeni sayfa</Button></div>
      {isLoading && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
      <div className="space-y-2">
        {data.map((p) => (
          <Card key={p.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-48 flex-1"><p className="font-medium">{p.title}</p><p className="text-xs text-muted-foreground">/sayfa/{p.slug} · {p.is_published ? "Yayında" : "Taslak"}</p></div>
            <Button size="icon" variant="ghost" asChild aria-label="Mağazada aç"><a href={`/sayfa/${p.slug}`} target="_blank" rel="noreferrer"><ExternalLink /></a></Button>
            <Button size="icon" variant="ghost" aria-label="Düzenle" onClick={() => setEditing({ id: p.id, form: { title: p.title, slug: p.slug, content: p.content, is_published: p.is_published } })}><Pencil /></Button>
            <Button size="icon" variant="ghost" aria-label="Sil" onClick={() => confirm(`"${p.title}" silinsin mi? Menüdeki bağlantılar kırılabilir.`) && del.mutate(p.id)}><Trash2 /></Button>
          </Card>
        ))}
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Sayfayı düzenle" : "Yeni sayfa"}</DialogTitle></DialogHeader>
          {editing && <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="pg-title">Başlık</Label><Input id="pg-title" value={editing.form.title} onChange={(e) => set({ title: e.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="pg-slug">Kısa bağlantı</Label><Input id="pg-slug" value={editing.form.slug} onChange={(e) => set({ slug: e.target.value })} placeholder="Boşsa başlıktan üretilir" /></div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pg-content">İçerik</Label>
              <RichTextEditor id="pg-content" value={editing.form.content} onChange={(content) => set({ content })} placeholder="Sayfa içeriğini yazın…" minHeight={320} />
              <p className="text-xs text-muted-foreground">Başlık, liste, bağlantı ve tablo ekleyebilirsiniz; eski düz metin kayıtlar düzenlenebilir formatta açılır.</p>
            </div>
            <div className="flex items-center gap-3"><Switch id="pg-pub" checked={editing.form.is_published} onCheckedChange={(v) => set({ is_published: v })} /><Label htmlFor="pg-pub">Yayında</Label></div>
          </div>}
          <DialogFooter><Button variant="ghost" onClick={() => setEditing(null)}>Vazgeç</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Kaydet</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
