import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { BannerManager } from "@/components/admin/BannerManager";
import { BlogManager } from "@/components/admin/BlogManager";
import { HomepageSectionsPanel } from "@/components/admin/HomepageSectionsPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/admin/vitrin")({ component: VitrinPage });

function VitrinPage() {
  const { adminRoles } = useRouteContext({ from: "/admin" });
  const isAdmin = adminRoles.includes("admin");
  return (
    <div>
      <AdminPageHeader
        title="Vitrin Yönetimi"
        description="Hongo ana sayfasının tüm içeriklerini, sırasını ve yayın durumunu yönetin."
      />
      <Tabs defaultValue="slider">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="slider">Slider</TabsTrigger>
          <TabsTrigger value="collections">Koleksiyonlar</TabsTrigger>
          <TabsTrigger value="editorial">Editoryal</TabsTrigger>
          <TabsTrigger value="dual">İkili Banner</TabsTrigger>
          <TabsTrigger value="wide">Geniş Banner</TabsTrigger>
          <TabsTrigger value="brands">Markalar</TabsTrigger>
          <TabsTrigger value="deal">Günün Fırsatı</TabsTrigger>
          <TabsTrigger value="blog">Blog Yazıları</TabsTrigger>
          <TabsTrigger value="instagram">Instagram</TabsTrigger>
          <TabsTrigger value="sections">Ana Sayfa Bölümleri</TabsTrigger>
          {isAdmin && <TabsTrigger value="subs">Bülten Aboneleri</TabsTrigger>}
        </TabsList>
        <TabsContent value="slider">
          <BannerManager section="hero_slider" singular="Slayt" />
        </TabsContent>
        <TabsContent value="collections">
          <BannerManager section="collection_grid" singular="Koleksiyon kartı" />
        </TabsContent>
        <TabsContent value="editorial">
          <BannerManager section="editorial_banner" singular="Editoryal banner" />
        </TabsContent>
        <TabsContent value="dual">
          <BannerManager section="dual_banner" singular="Kampanya bannerı" />
        </TabsContent>
        <TabsContent value="wide">
          <BannerManager section="wide_banner" singular="Geniş banner" />
        </TabsContent>
        <TabsContent value="brands">
          <BannerManager section="brand_strip" singular="Marka" />
        </TabsContent>
        <TabsContent value="deal">
          <BannerManager section="deal_of_day" singular="Kampanya" />
        </TabsContent>
        <TabsContent value="blog">
          <BlogManager />
        </TabsContent>
        <TabsContent value="instagram">
          <BannerManager section="instagram_gallery" singular="Instagram görseli" />
        </TabsContent>
        <TabsContent value="sections">
          <HomepageSectionsPanel />
        </TabsContent>
        {isAdmin && <TabsContent value="subs">
          <Subscribers />
        </TabsContent>}
      </Tabs>
    </div>
  );
}

function Subscribers() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-subscribers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("newsletter_subscribers")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("newsletter_subscribers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-subscribers"] }),
  });
  function exportCsv() {
    const csv =
      "\uFEFFE-posta,Kayıt tarihi\n" +
      data
        .map((s) => `"${s.email.replace(/"/g, '""')}",${new Date(s.created_at).toISOString()}`)
        .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: `bulten-aboneleri-${new Date().toISOString().slice(0, 10)}.csv`,
    });
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="mt-4">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{data.length} abone</p>
        <Button variant="outline" onClick={exportCsv} disabled={!data.length}>
          <Download /> CSV olarak indir
        </Button>
      </div>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>E-posta</TableHead>
              <TableHead>Kayıt tarihi</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                  Henüz abone yok
                </TableCell>
              </TableRow>
            )}
            {data.map((s) => (
              <TableRow key={s.id}>
                <TableCell>{s.email}</TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(s.created_at).toLocaleString("tr-TR")}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Sil"
                    onClick={() => del.mutate(s.id)}
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
