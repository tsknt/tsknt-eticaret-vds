import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CornerDownRight, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { slugify } from "@/lib/catalog";

type Category = Tables<"categories">;
type Row = Category & { productCount: number };

export const Route = createFileRoute("/admin/categories")({ component: CategoriesPage });

async function fetchCategories(): Promise<Row[]> {
  const [cats, prods] = await Promise.all([
    supabase.from("categories").select("*").order("sort_order"),
    supabase.from("products").select("category_id"),
  ]);
  if (cats.error) throw cats.error;
  if (prods.error) throw prods.error;
  const counts = new Map<string, number>();
  prods.data.forEach((p) => p.category_id && counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1));
  return cats.data.map((c) => ({ ...c, productCount: counts.get(c.id) ?? 0 }));
}

const empty = { name: "", slug: "", parent_id: null as string | null, sort_order: 0, is_active: true, image_url: null as string | null };

function CategoriesPage() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-categories"], queryFn: fetchCategories });
  const [editing, setEditing] = useState<{ id?: string; form: typeof empty } | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [toDelete, setToDelete] = useState<Row | null>(null);

  const tree = useMemo(() => {
    const roots = data.filter((c) => !c.parent_id || !data.some((p) => p.id === c.parent_id));
    return roots.flatMap((r) => [{ ...r, depth: 0 }, ...data.filter((c) => c.parent_id === r.id).map((c) => ({ ...c, depth: 1 }))]);
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const payload = { ...editing.form, slug: editing.form.slug || slugify(editing.form.name) };
      const res = editing.id
        ? await supabase.from("categories").update(payload).eq("id", editing.id)
        : await supabase.from("categories").insert(payload);
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      toast.success("Kategori kaydedildi");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["admin-categories"] });
    },
    onError: (e: Error) => toast.error(e.message.includes("duplicate") ? "Bu slug zaten kullanılıyor" : e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Kategori silindi");
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ["admin-categories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function openNew() {
    setSlugTouched(false);
    setEditing({ form: { ...empty, sort_order: data.length + 1 } });
  }
  function openEdit(c: Category) {
    setSlugTouched(true);
    setEditing({ id: c.id, form: { name: c.name, slug: c.slug, parent_id: c.parent_id, sort_order: c.sort_order, is_active: c.is_active, image_url: c.image_url } });
  }
  const set = (patch: Partial<typeof empty>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const parentOptions = data.filter((c) => !c.parent_id && c.id !== editing?.id);

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <AdminPageHeader title="Kategoriler" description="Ana ve alt kategorileri düzenleyin." />
        <Button onClick={openNew}><Plus /> Yeni Kategori</Button>
      </div>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Görsel</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead>Slug</TableHead>
              <TableHead className="text-center">Sıra</TableHead>
              <TableHead className="text-center">Ürün</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
            {!isLoading && tree.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Henüz kategori yok.</TableCell></TableRow>}
            {tree.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <div className="h-10 w-10 overflow-hidden rounded-md bg-muted">{c.image_url && <img src={c.image_url} alt="" className="h-full w-full object-cover" />}</div>
                </TableCell>
                <TableCell className="font-medium">
                  <span className="flex items-center gap-2" style={{ paddingLeft: c.depth * 20 }}>
                    {c.depth > 0 && <CornerDownRight className="h-4 w-4 text-muted-foreground" />}
                    {c.name}
                  </span>
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{c.slug}</TableCell>
                <TableCell className="text-center">{c.sort_order}</TableCell>
                <TableCell className="text-center">{c.productCount}</TableCell>
                <TableCell>{c.is_active ? <Badge variant="secondary">Aktif</Badge> : <Badge variant="outline">Pasif</Badge>}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" aria-label="Düzenle" onClick={() => openEdit(c)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label="Sil" onClick={() => setToDelete(c)}><Trash2 className="text-destructive" /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.id ? "Kategoriyi Düzenle" : "Yeni Kategori"}</DialogTitle></DialogHeader>
          {editing && (
            <form id="cat-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <div className="space-y-2">
                <Label htmlFor="cat-name">Kategori Adı</Label>
                <Input id="cat-name" required value={editing.form.name} onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cat-slug">Slug</Label>
                <Input id="cat-slug" required value={editing.form.slug} onChange={(e) => { setSlugTouched(true); set({ slug: slugify(e.target.value) }); }} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Üst Kategori</Label>
                  <Select value={editing.form.parent_id ?? "none"} onValueChange={(v) => v && set({ parent_id: v === "none" ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Ana kategori —</SelectItem>
                      {parentOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cat-sort">Sıra No</Label>
                  <Input id="cat-sort" type="number" value={editing.form.sort_order} onChange={(e) => set({ sort_order: Number(e.target.value) })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Kategori Görseli</Label>
                <ImageUploadField value={editing.form.image_url} onChange={(url) => set({ image_url: url })} />
              </div>
              <label className="flex items-center justify-between rounded-lg border p-3">
                <span className="text-sm font-medium">Aktif</span>
                <Switch checked={editing.form.is_active} onCheckedChange={(v) => set({ is_active: v })} />
              </label>
            </form>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Vazgeç</Button>
            <Button type="submit" form="cat-form" disabled={save.isPending}>{save.isPending ? "Kaydediliyor…" : "Kaydet"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>"{toDelete?.name}" silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete && toDelete.productCount > 0
                ? `Dikkat: Bu kategoride ${toDelete.productCount} ürün var. Silerseniz bu ürünler kategorisiz kalır.`
                : "Bu işlem geri alınamaz."}
              {toDelete && data.some((c) => c.parent_id === toDelete.id) && " Alt kategoriler ana kategoriye dönüşür."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); if (toDelete) remove.mutate(toDelete.id); }}>
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
