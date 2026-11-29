import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";

type Coupon = Tables<"coupons">;
export const Route = createFileRoute("/admin/kuponlar")({ component: CouponsPage });

const empty = { code: "", discount_type: "percentage", discount_value: "10", min_order_amount: "0", usage_limit: "", expires_at: "", is_active: true };
type Form = typeof empty;

function toForm(c: Coupon): Form {
  return {
    code: c.code, discount_type: c.discount_type, discount_value: String(c.discount_value), min_order_amount: String(c.min_order_amount),
    usage_limit: c.usage_limit != null ? String(c.usage_limit) : "", expires_at: c.expires_at ? c.expires_at.slice(0, 10) : "", is_active: c.is_active,
  };
}

function CouponsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-coupons"],
    queryFn: async () => {
      const { data, error } = await supabase.from("coupons").select("*").order("code");
      if (error) throw error;
      return data;
    },
  });
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null);
  const set = (p: Partial<Form>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...p } } : e));

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const f = editing.form;
      const value = Number(f.discount_value);
      if (!f.code.trim()) throw new Error("Kupon kodu zorunlu");
      if (!(value > 0) || (f.discount_type === "percentage" && value > 100)) throw new Error("İndirim değeri geçersiz");
      const payload = {
        code: f.code.trim().toUpperCase(), discount_type: f.discount_type, discount_value: value,
        min_order_amount: Number(f.min_order_amount) || 0, usage_limit: f.usage_limit ? Number(f.usage_limit) : null,
        expires_at: f.expires_at ? new Date(`${f.expires_at}T23:59:59`).toISOString() : null, is_active: f.is_active,
      };
      const { error } = editing.id ? await supabase.from("coupons").update(payload).eq("id", editing.id) : await supabase.from("coupons").insert(payload);
      if (error) throw error.code === "23505" ? new Error("Bu kupon kodu zaten var") : error;
    },
    onSuccess: () => { toast.success("Kupon kaydedildi"); setEditing(null); qc.invalidateQueries({ queryKey: ["admin-coupons"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("coupons").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Kupon silindi"); qc.invalidateQueries({ queryKey: ["admin-coupons"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (c: Coupon) => { const { error } = await supabase.from("coupons").update({ is_active: !c.is_active }).eq("id", c.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-coupons"] }),
  });

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <AdminPageHeader title="Kampanya & Kuponlar" description="Ödeme sayfasında kullanılabilen indirim kodları." />
        <Button onClick={() => setEditing({ form: empty })}><Plus /> Yeni kupon</Button>
      </div>
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Kod</TableHead><TableHead>İndirim</TableHead><TableHead>Min. sepet</TableHead><TableHead>Kullanım</TableHead><TableHead>Son tarih</TableHead><TableHead>Aktif</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
            {!isLoading && data.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Henüz kupon yok</TableCell></TableRow>}
            {data.map((c) => {
              const expired = c.expires_at && new Date(c.expires_at) < new Date();
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-mono font-semibold">{c.code}</TableCell>
                  <TableCell>{c.discount_type === "percentage" ? `%${Number(c.discount_value)}` : formatTRY(Number(c.discount_value))}</TableCell>
                  <TableCell>{formatTRY(Number(c.min_order_amount))}</TableCell>
                  <TableCell>{c.used_count}{c.usage_limit != null && ` / ${c.usage_limit}`}</TableCell>
                  <TableCell>{c.expires_at ? <span className={expired ? "text-destructive" : ""}>{new Date(c.expires_at).toLocaleDateString("tr-TR")}{expired && " (doldu)"}</span> : <Badge variant="outline">Süresiz</Badge>}</TableCell>
                  <TableCell><Switch checked={c.is_active} onCheckedChange={() => toggle.mutate(c)} aria-label="Aktif" /></TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" aria-label="Düzenle" onClick={() => setEditing({ id: c.id, form: toForm(c) })}><Pencil /></Button>
                    <Button size="icon" variant="ghost" aria-label="Sil" onClick={() => confirm(`${c.code} silinsin mi?`) && del.mutate(c.id)}><Trash2 /></Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.id ? "Kuponu düzenle" : "Yeni kupon"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="code">Kupon kodu</Label><Input id="code" value={editing.form.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} placeholder="HOSGELDIN20" /></div>
              <div className="space-y-2"><Label>İndirim tipi</Label>
                <Select value={editing.form.discount_type} onValueChange={(v) => set({ discount_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="percentage">Yüzde (%)</SelectItem><SelectItem value="fixed">Sabit (TL)</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label htmlFor="val">İndirim değeri</Label><Input id="val" type="number" min="0" step="0.01" value={editing.form.discount_value} onChange={(e) => set({ discount_value: e.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="min">Minimum sepet (TL)</Label><Input id="min" type="number" min="0" step="0.01" value={editing.form.min_order_amount} onChange={(e) => set({ min_order_amount: e.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="lim">Maks. kullanım (boş = sınırsız)</Label><Input id="lim" type="number" min="1" value={editing.form.usage_limit} onChange={(e) => set({ usage_limit: e.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="exp">Son geçerlilik tarihi</Label><Input id="exp" type="date" value={editing.form.expires_at} onChange={(e) => set({ expires_at: e.target.value })} /></div>
              <div className="flex items-center gap-3 pt-7"><Switch id="act" checked={editing.form.is_active} onCheckedChange={(v) => set({ is_active: v })} /><Label htmlFor="act">Aktif</Label></div>
            </div>
          )}
          <DialogFooter><Button variant="ghost" onClick={() => setEditing(null)}>Vazgeç</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Kaydet</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
