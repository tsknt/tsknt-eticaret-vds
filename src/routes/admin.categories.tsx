import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CornerDownRight, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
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
type Row = Category & { productCount: number; children: Row[]; subCount: number; depth: number };

export const Route = createFileRoute("/admin/categories")({ component: CategoriesPage });

async function fetchCategories(): Promise<(Category & { productCount: number })[]> {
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
  const [toDelete, setToDelete] = useState<(Category & { productCount: number }) | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const roots = useMemo(() => {
    const map = new Map<string, Row>();
    data.forEach((c) => {
      map.set(c.id, { ...c, children: [], subCount: 0, depth: 0 });
    });
    const treeRoots: Row[] = [];
    data.forEach((c) => {
      const node = map.get(c.id)!;
      if (c.parent_id && map.has(c.parent_id)) {
        map.get(c.parent_id)!.children.push(node);
      } else {
        treeRoots.push(node);
      }
    });
    const decorate = (node: Row, depth: number) => {
      node.depth = depth;
      node.subCount = node.children.length;
      node.children.forEach((child) => decorate(child, depth + 1));
    };
    treeRoots.forEach((r) => decorate(r, 0));
    return treeRoots;
  }, [data]);

  const allParentIds = useMemo(() => {
    const ids: string[] = [];
    const collect = (nodes: Row[]) => {
      nodes.forEach((n) => {
        if (n.children.length > 0) {
          ids.push(n.id);
          collect(n.children);
        }
      });
    };
    collect(roots);
    return ids;
  }, [roots]);

  function expandAll() {
    setExpandedIds(new Set(allParentIds));
  }

  function collapseAll() {
    setExpandedIds(new Set());
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchingIds = new Set<string>();
    const ancestorIds = new Set<string>();

    const checkMatch = (node: Row, ancestors: string[]) => {
      const matches = !q || node.name.toLowerCase().includes(q) || node.slug.toLowerCase().includes(q);
      if (matches) {
        matchingIds.add(node.id);
        ancestors.forEach((a) => ancestorIds.add(a));
      }
      node.children.forEach((child) => checkMatch(child, [...ancestors, node.id]));
    };
    roots.forEach((r) => checkMatch(r, []));

    const result: { row: Row; visible: boolean }[] = [];

    const traverse = (node: Row, isVisible: boolean) => {
      const isExpanded = q ? (ancestorIds.has(node.id) || matchingIds.has(node.id)) : expandedIds.has(node.id);
      result.push({ row: node, visible: isVisible });
      node.children.forEach((child) => {
        traverse(child, isVisible && isExpanded);
      });
    };

    roots.forEach((r) => traverse(r, true));
    return result.filter((item) => item.visible);
  }, [roots, expandedIds, search]);

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const normalizedSlug = slugify(editing.form.slug || editing.form.name);
      const payload = { ...editing.form, slug: normalizedSlug };
      const res = editing.id
        ? await supabase.from("categories").update(payload).eq("id", editing.id)
        : await supabase.from("categories").insert(payload);
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      toast.success("Kategori kaydedildi");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["admin-categories"] });
      qc.invalidateQueries({ queryKey: ["store", "categories"] });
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
      qc.invalidateQueries({ queryKey: ["store", "categories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function openNew(parentId?: string | null) {
    setSlugTouched(false);
    setEditing({ form: { ...empty, parent_id: parentId ?? null, sort_order: data.length + 1 } });
  }
  function openEdit(c: Category) {
    setSlugTouched(true);
    setEditing({ id: c.id, form: { name: c.name, slug: c.slug, parent_id: c.parent_id, sort_order: c.sort_order, is_active: c.is_active, image_url: c.image_url } });
  }
  const set = (patch: Partial<typeof empty>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));

  // 1. ve 2. seviye kategorileri üst kategori olarak seçmeye izin ver (kendisi ve alt dalları hariç)
  const parentOptions = useMemo(() => {
    const excluded = new Set<string>(editing?.id ? [editing.id] : []);
    let changed = true;
    while (changed) {
      changed = false;
      for (const c of data) {
        if (c.parent_id && excluded.has(c.parent_id) && !excluded.has(c.id)) {
          excluded.add(c.id);
          changed = true;
        }
      }
    }
    const list: { id: string; label: string }[] = [];
    const walk = (nodes: Row[]) => {
      for (const n of nodes) {
        if (!excluded.has(n.id) && n.depth < 2) {
          list.push({ id: n.id, label: n.depth === 0 ? n.name : `— ${n.name}` });
          walk(n.children);
        }
      }
    };
    walk(roots);
    return list;
  }, [roots, data, editing?.id]);

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
        <AdminPageHeader title="Kategoriler" description="Ana ve alt kategorileri 3 seviyeye kadar katlanabilir ağaç yapısıyla düzenleyin." />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={expandAll}>Tümünü Aç</Button>
          <Button variant="outline" size="sm" onClick={collapseAll}>Tümünü Daralt</Button>
          <Button onClick={() => openNew(null)}><Plus className="mr-1 h-4 w-4" /> Yeni Kategori</Button>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Kategori veya slug ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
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
              <TableHead className="w-32 text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
            {!isLoading && visibleRows.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Kategori bulunamadı.</TableCell></TableRow>}
            {visibleRows.map(({ row: c }) => {
              const hasChildren = c.children.length > 0;
              const isExpanded = search.trim() ? true : expandedIds.has(c.id);
              return (
                <TableRow key={c.id} className="group">
                  <TableCell>
                    <div className="h-10 w-10 overflow-hidden rounded-md bg-muted">{c.image_url && <img src={c.image_url} alt="" className="h-full w-full object-cover" />}</div>
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2" style={{ paddingLeft: c.depth * 24 }}>
                      {c.depth > 0 && <CornerDownRight className="h-4 w-4 text-muted-foreground shrink-0" />}
                      {hasChildren ? (
                        <button
                          onClick={() => toggleExpand(c.id)}
                          className="flex items-center gap-1 hover:text-primary transition-colors text-left font-medium"
                          type="button"
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                          <span>{c.name}</span>
                        </button>
                      ) : (
                        <span>{c.name}</span>
                      )}
                      {c.subCount > 0 && (
                        <Badge variant="outline" className="ml-2 text-xs font-normal">
                          {c.subCount} alt kategori
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{c.slug}</TableCell>
                  <TableCell className="text-center">{c.sort_order}</TableCell>
                  <TableCell className="text-center">{c.productCount}</TableCell>
                  <TableCell>{c.is_active ? <Badge variant="secondary">Aktif</Badge> : <Badge variant="outline">Pasif</Badge>}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {c.depth < 2 && (
                        <Button variant="ghost" size="icon" title="Alt Kategori Ekle" onClick={() => openNew(c.id)}><Plus className="h-4 w-4" /></Button>
                      )}
                      <Button variant="ghost" size="icon" title="Düzenle" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" title="Sil" onClick={() => setToDelete(c)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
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
                <Input
                  id="cat-name"
                  required
                  value={editing.form.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    set({
                      name: val,
                      ...(!editing.id && !slugTouched ? { slug: slugify(val) } : {}),
                    });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cat-slug">Slug</Label>
                <div className="flex gap-2">
                  <Input
                    id="cat-slug"
                    required
                    value={editing.form.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      set({ slug: e.target.value });
                    }}
                    onBlur={() => {
                      set({ slug: slugify(editing.form.slug) });
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title="Kategori adından slug oluştur"
                    onClick={() => {
                      set({ slug: slugify(editing.form.name) });
                      setSlugTouched(false);
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Üst Kategori</Label>
                  <Select value={editing.form.parent_id ?? "none"} onValueChange={(v) => v && set({ parent_id: v === "none" ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Ana kategori (1. seviye) —</SelectItem>
                      {parentOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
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
              {toDelete && data.some((c) => c.parent_id === toDelete.id) && " Alt kategoriler üst seviyeye taşınır."}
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
