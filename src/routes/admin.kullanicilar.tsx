import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/format";
import { canAccessAdmin, adminHomeFor } from "@/lib/admin-permissions";
import {
  approveB2BUser,
  createAdminUser,
  deleteAdminUser,
  listAdminUsers,
  updateAdminUserDetails,
  type ManagedUserItem,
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

const ROLE_LABELS: Record<string, { label: string; badgeClass: string }> = {
  admin: { label: "Tam Yönetici", badgeClass: "bg-primary/15 text-primary border-primary/30" },
  order_manager: { label: "Operasyon & Sipariş", badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30" },
  catalog_editor: { label: "Katalog Editörü", badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30" },
  b2b: { label: "Kurumsal (B2B)", badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  customer: { label: "Bireysel Müşteri", badgeClass: "bg-muted text-muted-foreground border-border" },
};

const STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  approved: { label: "Aktif", badgeClass: "bg-success/15 text-success border-success/40" },
  pending: { label: "Onay Bekliyor", badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  suspended: { label: "Askıda / Pasif", badgeClass: "bg-destructive/10 text-destructive border-destructive/30" },
};

type FilterTab = "all" | "pending" | "b2b" | "staff" | "customer";

function AdminUsersPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");

  // Yeni kullanıcı modal state
  const [openNew, setOpenNew] = useState(false);
  const [newForm, setNewForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phone: "",
    companyName: "",
    taxOffice: "",
    taxNumber: "",
    role: "b2b",
    status: "approved" as "pending" | "approved" | "suspended",
    discountRate: "0",
    adminNotes: "",
  });

  // Düzenleme modal state
  const [editingUser, setEditingUser] = useState<ManagedUserItem | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: "",
    phone: "",
    companyName: "",
    taxOffice: "",
    taxNumber: "",
    role: "customer",
    status: "approved" as "pending" | "approved" | "suspended",
    discountRate: "0",
    adminNotes: "",
    newPassword: "",
  });

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-managed-users"],
    queryFn: () => listAdminUsers(),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-managed-users"] });

  const stats = useMemo(() => {
    const pendingCount = users.filter((u) => u.status === "pending").length;
    const b2bCount = users.filter((u) => u.role === "b2b").length;
    const staffCount = users.filter((u) => ["admin", "order_manager", "catalog_editor"].includes(u.role)).length;
    return { total: users.length, pendingCount, b2bCount, staffCount };
  }, [users]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (tab === "pending" && u.status !== "pending") return false;
      if (tab === "b2b" && u.role !== "b2b") return false;
      if (tab === "staff" && !["admin", "order_manager", "catalog_editor"].includes(u.role)) return false;
      if (tab === "customer" && u.role !== "customer") return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.companyName.toLowerCase().includes(q) ||
        u.taxNumber.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      );
    });
  }, [users, tab, search]);

  const createMut = useMutation({
    mutationFn: () =>
      createAdminUser({
        data: {
          ...newForm,
          role: newForm.role as any,
          discountRate: Number(newForm.discountRate) || 0,
        },
      }),
    onSuccess: () => {
      toast.success("Kullanıcı ve cari kartı oluşturuldu");
      setOpenNew(false);
      setNewForm({
        fullName: "",
        email: "",
        password: "",
        phone: "",
        companyName: "",
        taxOffice: "",
        taxNumber: "",
        role: "b2b",
        status: "approved",
        discountRate: "0",
        adminNotes: "",
      });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMut = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error("Kullanıcı seçilmedi");
      return updateAdminUserDetails({
        data: {
          userId: editingUser.id,
          ...editForm,
          role: editForm.role as any,
          discountRate: Number(editForm.discountRate) || 0,
        },
      });
    },
    onSuccess: () => {
      toast.success("Kullanıcı ve cari bilgileri güncellendi");
      setEditingUser(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const approveMut = useMutation({
    mutationFn: (userId: string) => approveB2BUser({ data: { userId, promoteToB2B: true } }),
    onSuccess: () => {
      toast.success("Kurumsal (B2B) hesap onaylandı");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (userId: string) => deleteAdminUser({ data: { userId } }),
    onSuccess: () => {
      toast.success("Kullanıcı kalıcı olarak silindi");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openEditDialog = (u: ManagedUserItem) => {
    setEditingUser(u);
    setEditForm({
      fullName: u.fullName,
      phone: u.phone,
      companyName: u.companyName,
      taxOffice: u.taxOffice,
      taxNumber: u.taxNumber,
      role: u.role,
      status: u.status,
      discountRate: String(u.discountRate ?? 0),
      adminNotes: u.adminNotes,
      newPassword: "",
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <AdminPageHeader
          title="Kullanıcı & B2B Cari Yönetimi"
          description="Yönetim ekibini, kurumsal B2B cari hesaplarını, onay bekleyen başvuruları ve özel iskonto oranlarını yönetin."
        />
        <Button onClick={() => setOpenNew(true)}>
          <Plus className="mr-2 h-4 w-4" /> Yeni Kullanıcı / Cari Ekle
        </Button>
      </div>

      {/* Özet Kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => setTab("all")}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Toplam Hesap</p>
              <p className="mt-1 text-2xl font-bold">{stats.total}</p>
            </div>
            <Users className="h-8 w-8 text-muted-foreground/50" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition-colors hover:border-amber-500/40" onClick={() => setTab("pending")}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Onay Bekleyen B2B</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{stats.pendingCount}</p>
            </div>
            <Clock className="h-8 w-8 text-amber-500/60" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => setTab("b2b")}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Kurumsal (B2B) Cari</p>
              <p className="mt-1 text-2xl font-bold">{stats.b2bCount}</p>
            </div>
            <Building2 className="h-8 w-8 text-primary/60" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => setTab("staff")}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Yönetim Personeli</p>
              <p className="mt-1 text-2xl font-bold">{stats.staffCount}</p>
            </div>
            <ShieldCheck className="h-8 w-8 text-primary/60" />
          </CardContent>
        </Card>
      </div>

      {/* Filtre Sekmeleri & Arama */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: `Tümü (${stats.total})` },
              { id: "pending", label: `Onay Bekleyen (${stats.pendingCount})` },
              { id: "b2b", label: `Kurumsal B2B (${stats.b2bCount})` },
              { id: "staff", label: `Yönetim Ekibi (${stats.staffCount})` },
              { id: "customer", label: "Bireysel Müşteri" },
            ] as { id: FilterTab; label: string }[]
          ).map((item) => (
            <Button
              key={item.id}
              variant={tab === item.id ? "default" : "outline"}
              size="sm"
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ad, firma ünvanı, VKN, e-posta ara..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Kullanıcı Tablosu */}
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kullanıcı / Yetkili</TableHead>
              <TableHead>Firma &amp; Vergi Bilgisi</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>İskonto</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead>Son Giriş</TableHead>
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
            {!isLoading && filteredUsers.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Kriterlere uygun kullanıcı bulunamadı.
                </TableCell>
              </TableRow>
            )}
            {filteredUsers.map((u) => {
              const roleMeta = ROLE_LABELS[u.role] ?? { label: u.role, badgeClass: "" };
              const statusMeta = STATUS_LABELS[u.status] ?? STATUS_LABELS.approved;

              return (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium">{u.fullName}</div>
                    <div className="text-xs font-mono text-muted-foreground">{u.email}</div>
                    {u.phone && <div className="text-xs text-muted-foreground">{u.phone}</div>}
                  </TableCell>
                  <TableCell>
                    {u.companyName ? (
                      <div>
                        <div className="text-sm font-medium">{u.companyName}</div>
                        {(u.taxOffice || u.taxNumber) && (
                          <div className="text-xs text-muted-foreground">
                            {u.taxOffice ? `${u.taxOffice} V.D.` : ""} {u.taxNumber ? `• ${u.taxNumber}` : ""}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={roleMeta.badgeClass}>
                      {roleMeta.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {u.discountRate > 0 ? (
                      <Badge variant="secondary">%{u.discountRate}</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">%0</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={statusMeta.badgeClass}>
                      {statusMeta.label}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {u.lastSignInAt ? formatDate(u.lastSignInAt) : "Hiç girmedi"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {u.status === "pending" && (
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() => approveMut.mutate(u.id)}
                          disabled={approveMut.isPending}
                        >
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Onayla
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openEditDialog(u)}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Düzenle
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          if (confirm(`"${u.email}" kullanıcısı kalıcı olarak silinsin mi?`)) {
                            deleteMut.mutate(u.id);
                          }
                        }}
                        aria-label="Sil"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      {/* Yeni Kullanıcı Ekle Modalı */}
      <Dialog open={openNew} onOpenChange={setOpenNew}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Yeni Kullanıcı / Kurumsal Cari Ekle</DialogTitle>
            <DialogDescription>
              Personel veya kurumsal B2B müşteri hesabı oluşturun; e-posta doğrulaması otomatik tamamlanır.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Ad Soyad *</Label>
              <Input
                value={newForm.fullName}
                onChange={(e) => setNewForm({ ...newForm, fullName: e.target.value })}
                placeholder="Yetkili Adı Soyadı"
              />
            </div>
            <div className="space-y-2">
              <Label>Telefon</Label>
              <Input
                value={newForm.phone}
                onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })}
                placeholder="05XX XXX XX XX"
              />
            </div>
            <div className="space-y-2">
              <Label>E-posta Adresi *</Label>
              <Input
                type="email"
                value={newForm.email}
                onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
                placeholder="satin-alma@firma.com"
              />
            </div>
            <div className="space-y-2">
              <Label>Geçici Şifre *</Label>
              <Input
                type="password"
                value={newForm.password}
                onChange={(e) => setNewForm({ ...newForm, password: e.target.value })}
                placeholder="En az 6 karakter"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Firma Ünvanı (B2B Cari)</Label>
              <Input
                value={newForm.companyName}
                onChange={(e) => setNewForm({ ...newForm, companyName: e.target.value })}
                placeholder="Örn: ABC Endüstriyel Tedarik A.Ş."
              />
            </div>
            <div className="space-y-2">
              <Label>Vergi Dairesi</Label>
              <Input
                value={newForm.taxOffice}
                onChange={(e) => setNewForm({ ...newForm, taxOffice: e.target.value })}
                placeholder="Örn: Ümraniye"
              />
            </div>
            <div className="space-y-2">
              <Label>Vergi No / TCKN</Label>
              <Input
                value={newForm.taxNumber}
                onChange={(e) => setNewForm({ ...newForm, taxNumber: e.target.value })}
                placeholder="10 veya 11 haneli numara"
              />
            </div>
            <div className="space-y-2">
              <Label>Yetki Rolü</Label>
              <Select value={newForm.role} onValueChange={(v) => setNewForm({ ...newForm, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="b2b">Kurumsal Müşteri (B2B)</SelectItem>
                  <SelectItem value="customer">Bireysel Müşteri</SelectItem>
                  <SelectItem value="admin">Tam Yönetici (Admin)</SelectItem>
                  <SelectItem value="order_manager">Operasyon &amp; Sipariş</SelectItem>
                  <SelectItem value="catalog_editor">Katalog Editörü</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Özel Cari İskonto (%)</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={newForm.discountRate}
                onChange={(e) => setNewForm({ ...newForm, discountRate: e.target.value })}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Yönetici Notu</Label>
              <Textarea
                rows={2}
                value={newForm.adminNotes}
                onChange={(e) => setNewForm({ ...newForm, adminNotes: e.target.value })}
                placeholder="Ödeme koşulu (Peşin / Kredi Kartı), özel fiyat anlaşması vb."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenNew(false)}>Vazgeç</Button>
            <Button onClick={() => createMut.mutate()} disabled={createMut.isPending}>
              {createMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Kullanıcı & Cari Düzenleme Modalı */}
      <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Kullanıcı &amp; Cari Bilgilerini Düzenle</DialogTitle>
            <DialogDescription>{editingUser?.email}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Ad Soyad *</Label>
              <Input
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Telefon</Label>
              <Input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Firma Ünvanı</Label>
              <Input
                value={editForm.companyName}
                onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Vergi Dairesi</Label>
              <Input
                value={editForm.taxOffice}
                onChange={(e) => setEditForm({ ...editForm, taxOffice: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Vergi No / TCKN</Label>
              <Input
                value={editForm.taxNumber}
                onChange={(e) => setEditForm({ ...editForm, taxNumber: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Yetki Rolü</Label>
              <Select value={editForm.role} onValueChange={(v) => setEditForm({ ...editForm, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Tam Yönetici (Admin)</SelectItem>
                  <SelectItem value="order_manager">Operasyon &amp; Sipariş</SelectItem>
                  <SelectItem value="catalog_editor">Katalog Editörü</SelectItem>
                  <SelectItem value="b2b">Kurumsal Müşteri (B2B)</SelectItem>
                  <SelectItem value="customer">Bireysel Müşteri</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Hesap Durumu</Label>
              <Select
                value={editForm.status}
                onValueChange={(v) => setEditForm({ ...editForm, status: v as any })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">Aktif (Onaylı)</SelectItem>
                  <SelectItem value="pending">Onay Bekliyor</SelectItem>
                  <SelectItem value="suspended">Askıda / Pasif</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Özel Cari İskonto (%)</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={editForm.discountRate}
                onChange={(e) => setEditForm({ ...editForm, discountRate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Şifre Sıfırla (İsteğe Bağlı)</Label>
              <Input
                type="password"
                value={editForm.newPassword}
                onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                placeholder="Değiştirmek istemiyorsanız boş bırakın"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Yönetici Notu</Label>
              <Textarea
                rows={2}
                value={editForm.adminNotes}
                onChange={(e) => setEditForm({ ...editForm, adminNotes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingUser(null)}>Vazgeç</Button>
            <Button onClick={() => updateMut.mutate()} disabled={updateMut.isPending}>
              {updateMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Değişiklikleri Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
