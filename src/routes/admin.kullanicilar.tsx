import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, UserCheck, UserX, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { canAccessAdmin, adminHomeFor } from "@/lib/admin-permissions";
import {
  deleteAdminUser,
  listAdminUsers,
  toggleAdminUserStatus,
  updateAdminUserRole,
  upsertAdminUser,
  type StaffUserItem,
} from "@/lib/admin-users.server";

export const Route = createFileRoute("/admin/kullanicilar")({
  beforeLoad: ({ context }) => {
    const roles = (context as { adminRoles?: string[] }).adminRoles ?? [];
    if (!canAccessAdmin(roles, "users")) {
      throw redirect({ to: adminHomeFor(roles), replace: true });
    }
  },
  component: AdminUsersPage,
});

function AdminUsersPage() {
  const qc = useQueryClient();
  const [openNew, setOpenNew] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<string>("operations");

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-staff-users"],
    queryFn: () => listAdminUsers(),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-staff-users"] });

  const upsertMut = useMutation({
    mutationFn: () => upsertAdminUser({ data: { email, password, fullName, role: role as any } }),
    onSuccess: () => {
      toast.success("Kullanıcı başarıyla kaydedildi");
      setOpenNew(false);
      setEmail("");
      setPassword("");
      setFullName("");
      setRole("operations");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const roleMut = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      updateAdminUserRole({ data: { userId, role: role as any } }),
    onSuccess: () => {
      toast.success("Kullanıcı rolü güncellendi");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMut = useMutation({
    mutationFn: ({ userId, active }: { userId: string; active: boolean }) =>
      toggleAdminUserStatus({ data: { userId, active } }),
    onSuccess: () => {
      toast.success("Kullanıcı durumu güncellendi");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (userId: string) => deleteAdminUser({ data: { userId } }),
    onSuccess: () => {
      toast.success("Kullanıcı silindi");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <AdminPageHeader
          title="Kullanıcılar & Yetkiler"
          description="Yönetim paneli personellerini ve rollerini (RBAC) yönetin."
        />
        <Dialog open={openNew} onOpenChange={setOpenNew}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" /> Yeni Kullanıcı Ekle
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Panel Kullanıcısı Ekle</DialogTitle>
              <DialogDescription>Personel için hesap bilgileri ve yetki rolü belirleyin.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Ad Soyad</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ahmet Yılmaz" />
              </div>
              <div className="space-y-2">
                <Label>E-posta Adresi</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ahmet@alanadiniz.com" />
              </div>
              <div className="space-y-2">
                <Label>Şifre</Label>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="En az 6 karakter" />
              </div>
              <div className="space-y-2">
                <Label>Yetki Rolü</Label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super_admin">Tam Yönetici (super_admin)</SelectItem>
                    <SelectItem value="operations">Operasyon &amp; Sipariş (operations)</SelectItem>
                    <SelectItem value="catalog">Katalog &amp; Ürün Editörü (catalog)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpenNew(false)}>Vazgeç</Button>
              <Button onClick={() => upsertMut.mutate()} disabled={upsertMut.isPending}>
                {upsertMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Kaydet
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>E-posta</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead>Son Giriş</TableHead>
              <TableHead className="text-right">İşlem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Yükleniyor…</TableCell></TableRow>
            )}
            {!isLoading && !users.length && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Kullanıcı bulunamadı.</TableCell></TableRow>
            )}
            {users.map((u: StaffUserItem) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.fullName}</TableCell>
                <TableCell className="text-sm font-mono">{u.email}</TableCell>
                <TableCell>
                  <Select value={u.role} onValueChange={(newRole) => roleMut.mutate({ userId: u.id, role: newRole })}>
                    <SelectTrigger className="h-8 w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Tam Yönetici</SelectItem>
                      <SelectItem value="order_manager">Operasyon &amp; Sipariş</SelectItem>
                      <SelectItem value="catalog_editor">Katalog Editörü</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={u.isActive ? "bg-success/15 text-success border-success/40" : "bg-destructive/10 text-destructive border-destructive/30"}>
                    {u.isActive ? "Aktif" : "Pasif"}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{u.lastSignInAt ? formatDate(u.lastSignInAt) : "Hiç girmedi"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => statusMut.mutate({ userId: u.id, active: !u.isActive })}
                    >
                      {u.isActive ? <UserX className="h-4 w-4 text-destructive" /> : <UserCheck className="h-4 w-4 text-success" />}
                      <span className="ml-1.5">{u.isActive ? "Pasifleştir" : "Aktifleştir"}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (confirm(`"${u.email}" kullanıcısı silinsin mi?`)) deleteMut.mutate(u.id);
                      }}
                      aria-label="Sil"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
