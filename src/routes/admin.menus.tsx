import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CornerDownRight, FolderTree, Image, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  availableMenuParents,
  buildNavigationTree,
  flattenNavigationTree,
  type NavigationMenu,
} from "@/lib/navigation";

export const Route = createFileRoute("/admin/menus")({
  component: MenusPage,
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
      meta: [
        { title: `Menü Yönetimi — ${s}` },
        {
          name: "description",
          content:
            "Header ve footer menülerini, mega menü bağlantılarını ve kampanya görsellerini yönetin.",
        },
        { property: "og:title", content: `Menü Yönetimi — ${s}` },
        {
          property: "og:description",
          content: "Mağaza navigasyonunu ve üç seviyeli mega menüleri yönetin.",
        },
        { name: "robots", content: "noindex" },
      ],
    };
  },
});

type Location = "header" | "footer";
type MenuType = "link" | "categories";

type MenuForm = {
  menu_location: Location;
  menu_type: MenuType;
  title: string;
  url: string;
  parent_id: string | null;
  image_url: string | null;
  badge_text: string;
  sort_order: number;
  is_active: boolean;
};

const emptyForm = (location: Location): MenuForm => ({
  menu_location: location,
  menu_type: "link",
  title: "",
  url: "/",
  parent_id: null,
  image_url: null,
  badge_text: "",
  sort_order: 0,
  is_active: true,
});

function MenusPage() {
  const qc = useQueryClient();
  const [location, setLocation] = useState<Location>("header");
  const [editing, setEditing] = useState<{ id?: string; form: MenuForm } | null>(null);
  const [toDelete, setToDelete] = useState<NavigationMenu | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-navigation-menus"],
    queryFn: async (): Promise<NavigationMenu[]> => {
      const { data, error } = await supabase
        .from("navigation_menus")
        .select("*")
        .order("sort_order");
      if (error) throw error;
      return data as NavigationMenu[];
    },
  });
  const locationItems = useMemo(
    () => data.filter((item) => item.menu_location === location),
    [data, location],
  );
  const rows = useMemo(
    () => flattenNavigationTree(buildNavigationTree(locationItems)),
    [locationItems],
  );
  const parentOptions = useMemo(
    () => (editing ? availableMenuParents(data, editing.form.menu_location, editing.id) : []),
    [data, editing],
  );
  const set = (patch: Partial<MenuForm>) =>
    setEditing((current) =>
      current ? { ...current, form: { ...current.form, ...patch } } : current,
    );
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-navigation-menus"] });
    qc.invalidateQueries({ queryKey: ["store", "navigation"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const form = editing.form;
      if (!form.title.trim()) throw new Error("Menü başlığı zorunlu");
      if (!form.url.trim()) throw new Error("Bağlantı adresi zorunlu");
      const cleanBadge = form.badge_text.trim();
      const payload = {
        menu_location: form.menu_location,
        menu_type: form.menu_type,
        title: form.title.trim(),
        url: form.url.trim(),
        parent_id: form.parent_id,
        image_url: form.image_url,
        badge_text: cleanBadge && !/kategori\s*mega/i.test(cleanBadge) ? cleanBadge : null,
        sort_order: form.sort_order,
        is_active: form.is_active,
      };
      const result = editing.id
        ? await (supabase.from("navigation_menus") as any).update(payload).eq("id", editing.id)
        : await (supabase.from("navigation_menus") as any).insert(payload);
      if (result.error) throw result.error;
    },
    onSuccess: () => {
      toast.success("Menü kaydedildi");
      setEditing(null);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("navigation_menus").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Menü ve alt bağlantıları silindi");
      setToDelete(null);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function openNew(parent?: NavigationMenu) {
    setEditing({
      form: {
        ...emptyForm(location),
        parent_id: parent?.id ?? null,
        sort_order: locationItems.length,
      },
    });
  }
  function openEdit(item: NavigationMenu) {
    const isCatMega =
      item.menu_type === "categories" ||
      Boolean(item.badge_text && /kategori\s*mega/i.test(item.badge_text));
    const cleanBadge =
      item.badge_text && !/kategori\s*mega/i.test(item.badge_text) ? item.badge_text : "";
    setEditing({
      id: item.id,
      form: {
        menu_location: item.menu_location as Location,
        menu_type: isCatMega ? "categories" : "link",
        title: item.title,
        url: item.url,
        parent_id: item.parent_id,
        image_url: item.image_url,
        badge_text: cleanBadge,
        sort_order: item.sort_order,
        is_active: item.is_active,
      },
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Menü Yönetimi"
          description="Header ve footer bağlantılarını, üç seviyeli mega menüleri ve kampanya görsellerini yönetin."
        />
        <Button onClick={() => openNew()}>
          <Plus /> Yeni Ana Menü
        </Button>
      </div>
      <Tabs value={location} onValueChange={(value) => setLocation(value as Location)}>
        <TabsList>
          <TabsTrigger value="header">Header Menüsü</TabsTrigger>
          <TabsTrigger value="footer">Footer Menüsü</TabsTrigger>
        </TabsList>
      </Tabs>
      <Card className="mt-4 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Menü</TableHead>
              <TableHead>Bağlantı</TableHead>
              <TableHead>Davranış / Rozet</TableHead>
              <TableHead>Görsel</TableHead>
              <TableHead className="text-center">Sıra</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead className="text-right">İşlemler</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Bu konumda henüz menü yok.
                </TableCell>
              </TableRow>
            )}
            {rows.map(({ node, depth }) => {
              const isCatMega =
                node.menu_type === "categories" ||
                Boolean(node.badge_text && /kategori\s*mega/i.test(node.badge_text));
              const cleanBadge =
                node.badge_text && !/kategori\s*mega/i.test(node.badge_text)
                  ? node.badge_text
                  : null;
              return (
                <TableRow key={node.id}>
                  <TableCell>
                    <div
                      className="flex min-w-48 items-center gap-2 font-medium"
                      style={{ paddingLeft: depth * 24 }}
                    >
                      {depth > 0 && (
                        <CornerDownRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <span>{node.title}</span>
                      <span className="text-xs text-muted-foreground">{depth + 1}. seviye</span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-52 truncate font-mono text-xs text-muted-foreground">
                    {node.url}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isCatMega && (
                        <Badge variant="outline" className="gap-1">
                          <FolderTree className="h-3 w-3" /> Kategori Ağacı
                        </Badge>
                      )}
                      {cleanBadge && <Badge variant="secondary">{cleanBadge}</Badge>}
                      {!isCatMega && !cleanBadge && "—"}
                    </div>
                  </TableCell>
                  <TableCell>
                    {node.image_url ? (
                      <Image className="h-4 w-4" aria-label="Kampanya görseli var" />
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-center">{node.sort_order}</TableCell>
                  <TableCell>
                    {node.is_active ? (
                      <Badge variant="secondary">Aktif</Badge>
                    ) : (
                      <Badge variant="outline">Pasif</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {depth < 2 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${node.title} alt menü ekle`}
                          onClick={() => openNew(node)}
                        >
                          <Plus />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${node.title} düzenle`}
                        onClick={() => openEdit(node)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${node.title} sil`}
                        onClick={() => setToDelete(node)}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Menüyü Düzenle" : "Yeni Menü Bağlantısı"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              id="menu-form"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Konum</Label>
                  <Select
                    value={editing.form.menu_location}
                    onValueChange={(value) =>
                      set({ menu_location: value as Location, parent_id: null })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="header">Header</SelectItem>
                      <SelectItem value="footer">Footer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Üst Menü</Label>
                  <Select
                    value={editing.form.parent_id ?? "none"}
                    onValueChange={(value) => set({ parent_id: value === "none" ? null : value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Ana menü" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Ana menü (1. seviye) —</SelectItem>
                      {parentOptions.map((parent) => (
                        <SelectItem key={parent.id} value={parent.id}>
                          {parent.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="menu-title">Başlık</Label>
                  <Input
                    id="menu-title"
                    required
                    value={editing.form.title}
                    onChange={(event) => set({ title: event.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="menu-url">Bağlantı</Label>
                  <Input
                    id="menu-url"
                    required
                    value={editing.form.url}
                    onChange={(event) => set({ url: event.target.value })}
                    placeholder="/shop veya https://…"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Menü Davranışı</Label>
                  <Select
                    value={editing.form.menu_type}
                    onValueChange={(val) => set({ menu_type: val as MenuType })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="link">Standart Bağlantı / Özel Alt Menü</SelectItem>
                      <SelectItem value="categories">Dinamik Kategori Ağacı (Mega Menü)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="menu-badge">Vitrin Rozeti (İsteğe Bağlı)</Label>
                  <Input
                    id="menu-badge"
                    value={editing.form.badge_text}
                    onChange={(event) => set({ badge_text: event.target.value })}
                    placeholder="Örn: Yeni, İndirim (boş bırakılabilir)"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="menu-sort">Sıra Numarası</Label>
                  <Input
                    id="menu-sort"
                    type="number"
                    min={0}
                    value={editing.form.sort_order}
                    onChange={(event) => set({ sort_order: Number(event.target.value) })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Menü İçi Kampanya Görseli</Label>
                <ImageUploadField
                  folder="menus"
                  value={editing.form.image_url}
                  onChange={(url) => set({ image_url: url })}
                />
                <Input
                  value={editing.form.image_url ?? ""}
                  onChange={(event) => set({ image_url: event.target.value || null })}
                  placeholder="veya görsel URL'si"
                />
              </div>
              <label className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
                Vitrinde aktif
                <Switch
                  checked={editing.form.is_active}
                  onCheckedChange={(value) => set({ is_active: value })}
                />
              </label>
            </form>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Vazgeç
            </Button>
            <Button type="submit" form="menu-form" disabled={save.isPending}>
              {save.isPending ? "Kaydediliyor…" : "Kaydet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{toDelete?.title}” silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Bu menünün tüm alt bağlantıları da silinir. Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                if (toDelete) remove.mutate(toDelete.id);
              }}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
