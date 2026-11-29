import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, Plus, Trash2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import { STAFF_ROLES, STAFF_ROLE_LABELS, type StaffRole } from "@/lib/admin-permissions";
import { upsertAdminUser, deleteAdminUser } from "@/lib/admin-users.server";

export const Route = createFileRoute("/admin/musteriler")({ component: CustomersPage });

const ROLE_SHORT_LABELS: Record<StaffRole, string> = {
  admin: "Admin",
  order_manager: "Sipariş",
  catalog_editor: "Katalog",
};

function CustomersPage() {
  const qc = useQueryClient();
  const [openNew, setOpenNew] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<StaffRole>("admin");

  const { data = [], isLoading, error } = useQuery({
    queryKey: ["admin-customers"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_customers");
      if (error) throw error;
      return data;
    },
  });
  const { data: me } = useQuery({ queryKey: ["me-id"], queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null });
  const { data: roleRows = [] } = useQuery({
    queryKey: ["admin-staff-roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("user_id,role").in("role", [...STAFF_ROLES]);
      if (error) throw error;
      return data;
    },
  });

  const toggle = useMutation({
    mutationFn: async ({ id, role, enabled }: { id: string; role: StaffRole; enabled: boolean }) => {
      const { error } = await supabase.rpc("set_user_role", { _user_id: id, _role: role, _enabled: enabled });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.enabled ? `${STAFF_ROLE_LABELS[v.role]} yetkisi verildi` : `${STAFF_ROLE_LABELS[v.role]} yetkisi alındı`);
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const upsertMut = useMutation({
    mutationFn: () => upsertAdminUser({ data: { email, password, fullName, role } }),
    onSuccess: () => {
      toast.success("Kullanıcı başarıyla oluşturuldu veya güncellendi");
      setOpenNew(false);
      setEmail("");
      setPassword("");
      setFullName("");
      setRole("admin");
      qc.invalidateQueries({ queryKey: ["admin-customers"] });
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (userId: string) => deleteAdminUser({ data: { userId } }),
    onSuccess: () => {
      toast.success("Kullanıcı silindi");
      qc.invalidateQueries({ queryKey: ["admin-customers"] });
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr");
    return t ? data.filter((c) => `${c.full_name ?? ""} ${c.email ?? ""} ${c.phone ?? ""}`.toLocaleLowerCase("tr").includes(t)) : data;
  }, [data, q]);
  const rolesFor = (userId: string) => STAFF_ROLES.filter((role) => roleRows.some((row) => row.user_id === userId && row.role === role));

  return (
    <div>
      <AdminPageHeader title="Müşteriler" description="Kayıtlı müşterileri, siparişlerini ve personel yetkilerini yönetin." />
      
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, e-posta veya telefon ara" className="pl-9" />
        </div>
        <Dialog open={openNew} onOpenChange={setOpenNew}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" /> Yeni Kullanıcı Ekle
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Panel Kullanıcısı Ekle</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Ad Soyad</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ahmet Yılmaz" />
              </div>
              <div className="space-y-2">
                <Label>E-posta</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ahmet@alanadiniz.com" />
              </div>
              <div className="space-y-2">
                <Label>Geçici Şifre (en az 6 karakter)</Label>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="******" />
              </div>
              <div className="space-y-2">
                <Label>Başlangıç Yetkisi</Label>
                <Select value={role} onValueChange={(v) => setRole(v as StaffRole)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin (Tam Yönetici)</SelectItem>
                    <SelectItem value="order_manager">Sipariş Yöneticisi</SelectItem>
                    <SelectItem value="catalog_editor">Katalog Editörü</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpenNew(false)}>Vazgeç</Button>
              <Button onClick={() => upsertMut.mutate()} disabled={upsertMut.isPending || !email || password.length < 6}>
                {upsertMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Kaydet
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {error && <p className="mb-4 text-sm text-destructive">{(error as Error).message}</p>}
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Müşteri</TableHead><TableHead>E-posta</TableHead><TableHead>Telefon</TableHead><TableHead>Kayıt</TableHead><TableHead className="text-right">Sipariş</TableHead><TableHead className="text-right">Ciro</TableHead><TableHead className="min-w-80 text-right">Personel Rolleri &amp; İşlem</TableHead></TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>}
            {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Müşteri bulunamadı</TableCell></TableRow>}
            {rows.map((c) => {
              const assigned = rolesFor(c.id);
              const isMe = c.id === me;
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    {c.full_name || "—"}
                    <span className="ml-1 inline-flex flex-wrap gap-1">{assigned.map((role) => <Badge key={role} variant="secondary">{ROLE_SHORT_LABELS[role]}</Badge>)}</span>
                  </TableCell>
                  <TableCell>{c.email}</TableCell>
                  <TableCell>{c.phone || "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{new Date(c.created_at).toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell className="text-right">{Number(c.order_count)}</TableCell>
                  <TableCell className="text-right font-medium">{formatTRY(Number(c.revenue))}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {STAFF_ROLES.map((role) => {
                        const enabled = assigned.includes(role);
                        const protectedSelf = isMe && role === "admin" && enabled;
                        return (
                          <Button
                            key={role}
                            size="sm"
                            variant={enabled ? "default" : "outline"}
                            aria-pressed={enabled}
                            aria-label={`${c.email}: ${STAFF_ROLE_LABELS[role]}`}
                            disabled={toggle.isPending || protectedSelf}
                            title={protectedSelf ? "Kendi yönetici yetkinizi kaldıramazsınız" : enabled ? "Yetkiyi al" : "Yetki ver"}
                            onClick={() => {
                              const next = !enabled;
                              if (confirm(`${c.email} için ${STAFF_ROLE_LABELS[role]} yetkisi ${next ? "verilsin" : "alınsın"} mi?`)) {
                                toggle.mutate({ id: c.id, role, enabled: next });
                              }
                            }}
                          >
                            {ROLE_SHORT_LABELS[role]}
                          </Button>
                        );
                      })}
                      {!isMe && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Kullanıcıyı Sil"
                          disabled={deleteMut.isPending}
                          onClick={() => {
                            if (confirm(`"${c.email}" kullanıcısını tamamen silmek istediğinizden emin misiniz?`)) {
                              deleteMut.mutate(c.id);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                    {isMe && <p className="mt-1 text-right text-xs text-muted-foreground">Siz · kendi admin yetkiniz korunur</p>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">Sipariş rolü durum ve kargo güncelleyebilir; ödeme, finans ve ayarlara erişemez. Katalog rolü ürün ve içerik yönetir. Ciroya iptal ve iadeler dahil değildir.</p>
    </div>
  );
}
