import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, Search, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { abandonedCartWhatsAppUrl, parseAbandonedCartItems } from "@/lib/abandoned-cart";
import { formatTRY } from "@/lib/format";

type AbandonedCart = Tables<"abandoned_carts">;
const statuses: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  abandoned: { label: "Terk edildi", variant: "secondary" }, recovered: { label: "Geri kazanıldı", variant: "outline" }, converted: { label: "Siparişe dönüştü", variant: "default" },
};

export const Route = createFileRoute("/admin/terk-edilen-sepetler")({
  head: () => ({ meta: [
    { title: "Terk Edilmiş Sepetler | Yönetim" },
    { name: "description", content: "Terk edilmiş sepetleri inceleyin ve müşterilere WhatsApp hatırlatması gönderin." },
    { property: "og:title", content: "Terk Edilmiş Sepetler | Yönetim" },
    { property: "og:description", content: "Terk edilmiş sepetleri inceleyin ve müşterilere WhatsApp hatırlatması gönderin." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: AbandonedCartsPage,
});

function AbandonedCartsPage() {
  const { adminRoles } = Route.useRouteContext();
  const canManage = adminRoles.includes("admin");
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("abandoned");
  const [open, setOpen] = useState<AbandonedCart | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-abandoned-carts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("abandoned_carts").select("*").order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const rows = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("tr");
    return data.filter((cart) => (status === "all" || cart.status === status) && (!term || [cart.customer_name, cart.customer_email, cart.customer_phone].some((value) => value?.toLocaleLowerCase("tr").includes(term))));
  }, [data, query, status]);
  const recovered = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("abandoned_carts").update({ status: "recovered" }).eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Sepet geri kazanıldı olarak işaretlendi"); qc.invalidateQueries({ queryKey: ["admin-abandoned-carts"] }); },
    onError: (error: Error) => toast.error(error.message),
  });
  const reminderUrl = (cart: AbandonedCart) => abandonedCartWhatsAppUrl({
    phone: cart.customer_phone, name: cart.customer_name, items: parseAbandonedCartItems(cart.cart_items),
    total: Number(cart.cart_total), checkoutUrl: `${window.location.origin}/checkout`,
  });

  return <div>
    <AdminPageHeader title="Terk Edilmiş Sepetler" description="İletişim bilgisini bırakan ancak siparişi tamamlamayan müşterileri takip edin." />
    <div className="mb-4 flex flex-wrap gap-3">
      <div className="relative w-full max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ad, e-posta veya telefon ara" className="pl-9" /></div>
      <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="abandoned">Terk edildi</SelectItem><SelectItem value="recovered">Geri kazanıldı</SelectItem><SelectItem value="converted">Siparişe dönüştü</SelectItem><SelectItem value="all">Tüm durumlar</SelectItem></SelectContent></Select>
    </div>
    <Card className="overflow-x-auto"><Table>
      <TableHeader><TableRow><TableHead>Müşteri</TableHead><TableHead>İletişim</TableHead><TableHead>Sepet</TableHead><TableHead>Tutar</TableHead><TableHead>Son güncelleme</TableHead><TableHead>Durum</TableHead>{canManage && <TableHead className="text-right">İşlem</TableHead>}</TableRow></TableHeader>
      <TableBody>
        {isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
        {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Bu filtrede sepet bulunamadı</TableCell></TableRow>}
        {rows.map((cart) => {
          const items = parseAbandonedCartItems(cart.cart_items);
          const whatsapp = reminderUrl(cart);
          const state = statuses[cart.status] ?? { label: cart.status, variant: "outline" as const };
          return <TableRow key={cart.id}>
            <TableCell className="font-medium">{cart.customer_name || "İsimsiz müşteri"}</TableCell>
            <TableCell className="text-sm"><p>{cart.customer_email || "—"}</p><p className="text-muted-foreground">{cart.customer_phone || "—"}</p></TableCell>
            <TableCell><Button variant="link" className="h-auto p-0" onClick={() => setOpen(cart)}><ShoppingBag /> {items.reduce((sum, item) => sum + item.quantity, 0)} ürün</Button></TableCell>
            <TableCell className="font-medium">{formatTRY(Number(cart.cart_total))}</TableCell>
            <TableCell className="text-sm text-muted-foreground">{new Date(cart.updated_at).toLocaleString("tr-TR")}</TableCell>
            <TableCell><Badge variant={state.variant}>{state.label}</Badge></TableCell>
            {canManage && <TableCell><div className="flex justify-end gap-2">
              {cart.status === "abandoned" && whatsapp && <Button asChild size="sm" variant="outline"><a href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp ile Hatırlat</a></Button>}
              {cart.status === "abandoned" && <Button size="sm" variant="ghost" onClick={() => recovered.mutate(cart.id)} disabled={recovered.isPending}><CheckCircle2 /> Geri kazanıldı</Button>}
            </div></TableCell>}
          </TableRow>;
        })}
      </TableBody>
    </Table></Card>
    <Dialog open={!!open} onOpenChange={(value) => !value && setOpen(null)}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
      {open && <><DialogHeader><DialogTitle>{open.customer_name || "Sepet detayı"}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{open.customer_email || "E-posta yok"} · {open.customer_phone || "Telefon yok"}</p>
        <ul className="divide-y border-y">{parseAbandonedCartItems(open.cart_items).map((item) => <li key={`${item.product_id}-${item.variant_id ?? "single"}`} className="flex items-center gap-4 py-3">
          {item.image_url && <img src={item.image_url} alt="" className="h-16 w-12 object-cover" />}
          <div className="flex-1"><p className="font-medium">{item.title}</p><p className="text-xs text-muted-foreground">{item.variant_label || "Tekil ürün"} · {item.quantity} adet</p></div>
          <p className="text-sm font-medium">{formatTRY(item.line_total)}</p>
        </li>)}</ul>
        <div className="flex justify-between text-lg font-semibold"><span>Sepet toplamı</span><span>{formatTRY(Number(open.cart_total))}</span></div>
      </>}
    </DialogContent></Dialog>
  </div>;
}
