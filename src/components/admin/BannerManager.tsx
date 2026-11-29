import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { StoreBanner } from "@/lib/store-data";
import { dateTimeLocalToIso, isoToDateTimeLocal, normalizeBannerContent } from "@/lib/homepage";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type BannerForm = {
  title: string;
  subtitle: string;
  button_text: string;
  link_url: string;
  image_url: string | null;
  mobile_image_url: string | null;
  is_active: boolean;
  description: string;
  ends_at: string;
  layout: "wide" | "tall" | "small";
  image_only: boolean;
};

const emptyForm = (): BannerForm => ({
  title: "",
  subtitle: "",
  button_text: "Şimdi keşfet",
  link_url: "/shop",
  image_url: null,
  mobile_image_url: null,
  is_active: true,
  description: "",
  ends_at: "",
  layout: "small",
  image_only: false,
});
const fromBanner = (b: StoreBanner): BannerForm => {
  const content = normalizeBannerContent(b.content);
  return {
    title: b.title ?? "",
    subtitle: b.subtitle ?? "",
    button_text: b.button_text ?? "",
    link_url: b.link_url ?? "",
    image_url: b.image_url,
    mobile_image_url: b.mobile_image_url,
    is_active: b.is_active,
    description: content.description,
    ends_at: isoToDateTimeLocal(content.ends_at),
    layout: content.layout,
    image_only: content.image_only,
  };
};

export function BannerManager({ section, singular }: { section: string; singular: string }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-banners", section],
    queryFn: async (): Promise<StoreBanner[]> => {
      const { data, error } = await supabase
        .from("banners")
        .select("*")
        .eq("section", section)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });
  const [editing, setEditing] = useState<{ id?: string; form: BannerForm } | null>(null);
  const set = (patch: Partial<BannerForm>) =>
    setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-banners", section] });
    qc.invalidateQueries({ queryKey: ["store", "banners"] });
  };
  const hero = section === "hero_slider",
    collection = section === "collection_grid";
  const editorial = section === "editorial_banner" || section === "wide_banner";
  const deal = section === "deal_of_day",
    brand = section === "brand_strip",
    instagram = section === "instagram_gallery";
  const single = editorial || deal;

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const form = editing.form;
      if (!form.image_url) throw new Error("Görsel zorunlu");
      if (deal && !form.ends_at) throw new Error("Kampanya bitiş tarihi zorunlu");
      const payload = {
        section,
        title: form.title,
        subtitle: form.subtitle,
        button_text: brand || instagram ? null : form.button_text,
        link_url: form.link_url,
        image_url: form.image_url,
        mobile_image_url: hero ? form.mobile_image_url : null,
        is_active: form.is_active,
        content: {
          description: editorial ? form.description : "",
          ends_at: deal ? dateTimeLocalToIso(form.ends_at) : "",
          layout: form.layout,
          image_only: collection && form.image_only,
        },
      };
      const { error } = editing.id
        ? await supabase.from("banners").update(payload).eq("id", editing.id)
        : await supabase
            .from("banners")
            .insert({ ...payload, sort_order: (data.at(-1)?.sort_order ?? -1) + 1 });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${singular} kaydedildi`);
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("banners").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${singular} silindi`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (b: StoreBanner) => {
      const { error } = await supabase
        .from("banners")
        .update({ is_active: !b.is_active })
        .eq("id", b.id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const move = useMutation({
    mutationFn: async ({ index, direction }: { index: number; direction: -1 | 1 }) => {
      const a = data[index],
        b = data[index + direction];
      if (!a || !b) return;
      const results = await Promise.all([
        supabase.from("banners").update({ sort_order: b.sort_order }).eq("id", a.id),
        supabase
          .from("banners")
          .update({
            sort_order: a.sort_order === b.sort_order ? a.sort_order + direction : a.sort_order,
          })
          .eq("id", b.id),
      ]);
      const error = results.find((r) => r.error)?.error;
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return (
    <div className="mt-4">
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          Sürükleme yerine oklarla sıralayın; kapalı kayıtlar mağazada görünmez.
        </p>
        {(!single || !data.length) && (
          <Button onClick={() => setEditing({ form: emptyForm() })}>
            <Plus /> Yeni {singular.toLocaleLowerCase("tr")}
          </Button>
        )}
      </div>
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
        {!isLoading && !data.length && (
          <Card className="p-8 text-center text-sm text-muted-foreground">Henüz kayıt yok.</Card>
        )}
        {data.map((banner, index) => (
          <Card key={banner.id} className="flex flex-wrap items-center gap-4 p-3">
            {banner.image_url && (
              <img src={banner.image_url} alt="" className="h-20 w-32 rounded object-cover" />
            )}
            <div className="min-w-40 flex-1">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {banner.subtitle}
              </p>
              <p className="truncate font-medium">
                {banner.title?.replace(/\n/g, " ") || `Görsel ${index + 1}`}
              </p>
              <p className="truncate text-xs text-muted-foreground">{banner.link_url}</p>
            </div>
            <Switch
              checked={banner.is_active}
              onCheckedChange={() => toggle.mutate(banner)}
              aria-label="Aktif"
            />
            <div className="flex">
              <Button
                size="icon"
                variant="ghost"
                aria-label="Yukarı"
                disabled={index === 0}
                onClick={() => move.mutate({ index, direction: -1 })}
              >
                <ArrowUp />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Aşağı"
                disabled={index === data.length - 1}
                onClick={() => move.mutate({ index, direction: 1 })}
              >
                <ArrowDown />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Düzenle"
                onClick={() => setEditing({ id: banner.id, form: fromBanner(banner) })}
              >
                <Pencil />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Sil"
                onClick={() => confirm(`${singular} silinsin mi?`) && del.mutate(banner.id)}
              >
                <Trash2 />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing?.id ? `${singular} düzenle` : `Yeni ${singular.toLocaleLowerCase("tr")}`}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Görsel</Label>
                <ImageUploadField
                  folder="banners"
                  value={editing.form.image_url}
                  onChange={(url) => set({ image_url: url })}
                />
                <Input
                  value={editing.form.image_url ?? ""}
                  onChange={(e) => set({ image_url: e.target.value || null })}
                  placeholder="veya görsel URL'si"
                />
              </div>
              {hero && (
                <div className="space-y-2">
                  <Label>Mobil görsel</Label>
                  <ImageUploadField
                    folder="banners"
                    value={editing.form.mobile_image_url}
                    onChange={(url) => set({ mobile_image_url: url })}
                  />
                  <Input
                    value={editing.form.mobile_image_url ?? ""}
                    onChange={(e) => set({ mobile_image_url: e.target.value || null })}
                    placeholder="Mobil görsel URL'si"
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="banner-title">{instagram ? "Alternatif metin" : "Başlık"}</Label>
                  <Textarea
                    id="banner-title"
                    rows={2}
                    value={editing.form.title}
                    onChange={(e) => set({ title: e.target.value })}
                  />
                </div>
                {!brand && !instagram && (
                  <div className="space-y-2">
                    <Label htmlFor="banner-subtitle">Üst başlık</Label>
                    <Textarea
                      id="banner-subtitle"
                      rows={2}
                      value={editing.form.subtitle}
                      onChange={(e) => set({ subtitle: e.target.value })}
                    />
                  </div>
                )}
              </div>
              {collection && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Kart yerleşimi</Label>
                    <Select
                      value={editing.form.layout}
                      onValueChange={(v) => set({ layout: v as BannerForm["layout"] })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="wide">Geniş üst kart</SelectItem>
                        <SelectItem value="tall">Uzun sağ kart</SelectItem>
                        <SelectItem value="small">Küçük alt kart</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="flex items-center justify-between rounded-md border p-3 text-sm">
                    Yalnız görseli göster
                    <Switch
                      checked={editing.form.image_only}
                      onCheckedChange={(v) => set({ image_only: v })}
                    />
                  </label>
                </div>
              )}
              {editorial && (
                <div className="space-y-2">
                  <Label htmlFor="editorial-description">Açıklama</Label>
                  <Textarea
                    id="editorial-description"
                    rows={4}
                    value={editing.form.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                </div>
              )}
              {deal && (
                <div className="space-y-2">
                  <Label htmlFor="deal-end">Kampanya bitiş tarihi</Label>
                  <Input
                    id="deal-end"
                    type="datetime-local"
                    value={editing.form.ends_at}
                    onChange={(e) => set({ ends_at: e.target.value })}
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {!brand && !instagram && (
                  <div className="space-y-2">
                    <Label htmlFor="banner-button">Buton metni</Label>
                    <Input
                      id="banner-button"
                      value={editing.form.button_text}
                      onChange={(e) => set({ button_text: e.target.value })}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="banner-link">Bağlantı</Label>
                  <Input
                    id="banner-link"
                    value={editing.form.link_url}
                    onChange={(e) => set({ link_url: e.target.value })}
                    placeholder="/shop veya https://…"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Switch
                  id="banner-active"
                  checked={editing.form.is_active}
                  onCheckedChange={(v) => set({ is_active: v })}
                />
                <Label htmlFor="banner-active">Aktif</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Vazgeç
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
