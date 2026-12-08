import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Plus, Save, Tag, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { adminSettingsQuery } from "@/lib/store-data";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import {
  DEFAULT_CORPORATE_PRICING,
  normalizeCorporatePricing,
  type CorporatePricingConfig,
  type CustomerGroup,
} from "@/lib/pricing";

export const Route = createFileRoute("/admin/kurumsal-fiyat")({
  component: CorporatePricingPage,
});

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function CorporatePricingPage() {
  const qc = useQueryClient();
  const { data: settings, isLoading: settingsLoading } = useQuery(adminSettingsQuery);
  const { data: customers = [] } = useQuery({
    queryKey: ["admin-customers"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_customers");
      if (error) throw error;
      return data;
    },
  });
  const { data: products = [] } = useQuery({
    queryKey: ["admin-corporate-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,sku,base_price")
        .order("title");
      if (error) throw error;
      return data;
    },
  });

  const [config, setConfig] = useState<CorporatePricingConfig>(DEFAULT_CORPORATE_PRICING);

  useEffect(() => {
    if (settings) {
      const raw = (settings.homepage_config as Record<string, unknown> | null | undefined)?.[
        "corporate_pricing"
      ];
      setConfig(normalizeCorporatePricing(raw));
    }
  }, [settings]);

  // Group form state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupDiscount, setGroupDiscount] = useState("10");
  const [groupDescription, setGroupDescription] = useState("");

  // Assignment form state
  const [assignEmail, setAssignEmail] = useState("");
  const [assignUserId, setAssignUserId] = useState<string>("");
  const [assignGroupId, setAssignGroupId] = useState<string>("");

  // Product special price form state
  const [priceTargetType, setPriceTargetType] = useState<"user" | "group">("group");
  const [priceTargetId, setPriceTargetId] = useState<string>("");
  const [priceTargetEmail, setPriceTargetEmail] = useState<string>("");
  const [priceProductId, setPriceProductId] = useState<string>("");
  const [priceAmount, setPriceAmount] = useState<string>("");

  const saveMutation = useMutation({
    mutationFn: async (nextConfig: CorporatePricingConfig) => {
      if (!settings) throw new Error("Mağaza ayarları bulunamadı");
      const currentHomepage =
        settings.homepage_config &&
        typeof settings.homepage_config === "object" &&
        !Array.isArray(settings.homepage_config)
          ? (settings.homepage_config as Record<string, unknown>)
          : {};
      const nextHomepage = {
        ...currentHomepage,
        corporate_pricing: nextConfig,
      };
      const { error } = await supabase
        .from("store_settings")
        .update({ homepage_config: nextHomepage as unknown as NonNullable<Json> })
        .eq("id", settings.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Kurumsal fiyatlandırma ayarları kaydedildi");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function saveGroup() {
    const name = groupName.trim();
    const discount = Math.min(100, Math.max(0, Number(groupDiscount) || 0));
    if (!name) {
      toast.error("Grup adı gerekli");
      return;
    }
    if (editingGroupId) {
      setConfig((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === editingGroupId
            ? { ...g, name, discountPercent: discount, description: groupDescription.trim() }
            : g,
        ),
      }));
      setEditingGroupId(null);
    } else {
      const nextGroup: CustomerGroup = {
        id: makeId("grp"),
        name,
        discountPercent: discount,
        description: groupDescription.trim(),
      };
      setConfig((prev) => ({ ...prev, groups: [...prev.groups, nextGroup] }));
    }
    setGroupName("");
    setGroupDiscount("10");
    setGroupDescription("");
  }

  function editGroup(g: CustomerGroup) {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupDiscount(String(g.discountPercent));
    setGroupDescription(g.description);
  }

  function removeGroup(id: string) {
    setConfig((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== id),
      assignments: prev.assignments.filter((a) => a.groupId !== id),
      productPrices: prev.productPrices.filter((p) => !(p.targetType === "group" && p.targetId === id)),
    }));
  }

  function addAssignment() {
    const email = assignEmail.trim().toLowerCase();
    if (!email && !assignUserId) {
      toast.error("Müşteri seçin veya e-posta adresi girin");
      return;
    }
    if (!assignGroupId) {
      toast.error("Müşteri grubu seçin");
      return;
    }
    setConfig((prev) => {
      const filtered = prev.assignments.filter(
        (a) => !(email && a.email === email) && !(assignUserId && a.userId === assignUserId),
      );
      return {
        ...prev,
        assignments: [
          ...filtered,
          {
            id: makeId("asg"),
            email,
            userId: assignUserId || null,
            groupId: assignGroupId,
          },
        ],
      };
    });
    setAssignEmail("");
    setAssignUserId("");
  }

  function addProductPrice() {
    const specialPrice = Number(priceAmount);
    if (!priceProductId) {
      toast.error("Ürün seçin");
      return;
    }
    if (!Number.isFinite(specialPrice) || specialPrice <= 0) {
      toast.error("Geçerli bir özel net fiyat (TL) girin");
      return;
    }
    if (priceTargetType === "group" && !priceTargetId) {
      toast.error("Müşteri grubu seçin");
      return;
    }
    if (priceTargetType === "user" && !priceTargetId && !priceTargetEmail.trim()) {
      toast.error("Müşteri seçin veya e-posta girin");
      return;
    }

    const normalizedEmail = priceTargetEmail.trim().toLowerCase();
    setConfig((prev) => ({
      ...prev,
      productPrices: [
        ...prev.productPrices,
        {
          id: makeId("prc"),
          targetType: priceTargetType,
          targetId: priceTargetId || normalizedEmail,
          email: priceTargetType === "user" ? normalizedEmail || undefined : undefined,
          productId: priceProductId,
          specialPrice: Math.round(specialPrice * 100) / 100,
        },
      ],
    }));
    setPriceAmount("");
  }

  const groupNameOf = (id: string) => config.groups.find((g) => g.id === id)?.name ?? "Silinmiş Grup";
  const productOf = (id: string) => products.find((p) => p.id === id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader
          title="Kurumsal Fiyatlar"
          description="Kurumsal müşteri grupları oluşturun, firma/müşteri atamaları yapın ve ürüne özel net fiyatlar tanımlayın."
        />
        <Button
          onClick={() => saveMutation.mutate(config)}
          disabled={saveMutation.isPending || settingsLoading}
        >
          {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          Değişiklikleri Kaydet
        </Button>
      </div>

      {/* 1. Müşteri Grupları */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Building2 className="h-5 w-5" /> Müşteri Grupları
          </CardTitle>
          <CardDescription>
            Örn. &quot;A Sınıfı Anlaşmalı Kurum&quot;, &quot;Kamu Kampanyası&quot; gibi genel iskonto grupları tanımlayın.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-[1.4fr_140px_1.6fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="grp-name">Grup Adı</Label>
              <Input
                id="grp-name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Örn. A Sınıfı Anlaşmalı Kurum"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grp-discount">İskonto (%)</Label>
              <Input
                id="grp-discount"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={groupDiscount}
                onChange={(e) => setGroupDiscount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grp-desc">Açıklama</Label>
              <Input
                id="grp-desc"
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="Kurumsal sözleşme kapsamı…"
              />
            </div>
            <Button type="button" onClick={saveGroup}>
              <Plus className="h-4 w-4" /> {editingGroupId ? "Güncelle" : "Grup Ekle"}
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Grup Adı</TableHead>
                <TableHead>Genel İskonto</TableHead>
                <TableHead>Açıklama</TableHead>
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {config.groups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                    Henüz kurumsal müşteri grubu eklenmedi.
                  </TableCell>
                </TableRow>
              ) : (
                config.groups.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell className="font-medium">{g.name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">%{g.discountPercent}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{g.description || "—"}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => editGroup(g)}>
                          Düzenle
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Grubu sil"
                          onClick={() => removeGroup(g.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 2. Müşteri / Firma Ataması */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <UserPlus className="h-5 w-5" /> Müşteri / Firma Grup Ataması
          </CardTitle>
          <CardDescription>
            Kayıtlı müşterileri veya e-posta adreslerini bir kurumsal gruba bağlayın.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-[1.2fr_1.2fr_1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label>Kayıtlı Müşteri Seç</Label>
              <Select
                value={assignUserId || "manual"}
                onValueChange={(val) => {
                  if (val === "manual") {
                    setAssignUserId("");
                    return;
                  }
                  setAssignUserId(val);
                  const found = customers.find((c) => c.id === val);
                  if (found?.email) setAssignEmail(found.email);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Müşteri seçin" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manuel E-posta Gir</SelectItem>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.full_name || c.email} ({c.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asg-email">Müşteri E-posta</Label>
              <Input
                id="asg-email"
                type="email"
                value={assignEmail}
                onChange={(e) => setAssignEmail(e.target.value)}
                placeholder="satin-alma@firma.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Atanacak Grup</Label>
              <Select value={assignGroupId} onValueChange={setAssignGroupId}>
                <SelectTrigger>
                  <SelectValue placeholder="Grup seçin" />
                </SelectTrigger>
                <SelectContent>
                  {config.groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name} (%{g.discountPercent})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={addAssignment}>
              <Plus className="h-4 w-4" /> Ata
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Müşteri / E-posta</TableHead>
                <TableHead>Atanan Grup</TableHead>
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {config.assignments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                    Henüz gruba atanmış müşteri bulunmuyor.
                  </TableCell>
                </TableRow>
              ) : (
                config.assignments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.email || a.userId}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{groupNameOf(a.groupId)}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Atamayı kaldır"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            assignments: prev.assignments.filter((x) => x.id !== a.id),
                          }))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 3. Ürüne Özel Net Fiyat Tanımlama */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Tag className="h-5 w-5" /> Ürüne Özel Net Fiyat (TL)
          </CardTitle>
          <CardDescription>
            Belirli bir müşteri veya grup için seçilen üründe sabit net birim fiyat belirleyin (grup ve kademe indirimlerinin üzerinde önceliklidir).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-[150px_1fr_1.2fr_140px_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label>Hedef Tipi</Label>
              <Select
                value={priceTargetType}
                onValueChange={(v) => {
                  setPriceTargetType(v as "user" | "group");
                  setPriceTargetId("");
                  setPriceTargetEmail("");
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="group">Müşteri Grubu</SelectItem>
                  <SelectItem value="user">Müşteri / E-posta</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {priceTargetType === "group" ? (
              <div className="space-y-1.5">
                <Label>Grup</Label>
                <Select value={priceTargetId} onValueChange={setPriceTargetId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Grup seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {config.groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Müşteri E-posta</Label>
                <Input
                  type="email"
                  value={priceTargetEmail}
                  onChange={(e) => {
                    setPriceTargetEmail(e.target.value);
                    const matched = customers.find(
                      (c) => c.email?.toLowerCase() === e.target.value.trim().toLowerCase(),
                    );
                    setPriceTargetId(matched?.id ?? "");
                  }}
                  placeholder="musteri@firma.com"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Ürün</Label>
              <Select value={priceProductId} onValueChange={setPriceProductId}>
                <SelectTrigger>
                  <SelectValue placeholder="Ürün seçin" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title} ({formatTRY(Number(p.base_price))})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="special-net-price">Özel Net Fiyat (₺)</Label>
              <Input
                id="special-net-price"
                type="number"
                min={0.01}
                step="0.01"
                value={priceAmount}
                onChange={(e) => setPriceAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <Button type="button" onClick={addProductPrice}>
              <Plus className="h-4 w-4" /> Fiyat Ekle
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hedef</TableHead>
                <TableHead>Ürün</TableHead>
                <TableHead className="text-right">Liste Fiyatı</TableHead>
                <TableHead className="text-right">Özel Net Fiyat</TableHead>
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {config.productPrices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                    Henüz ürüne özel net fiyat tanımlanmadı.
                  </TableCell>
                </TableRow>
              ) : (
                config.productPrices.map((row) => {
                  const prod = productOf(row.productId);
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Badge variant="outline" className="mr-2">
                          {row.targetType === "group" ? "Grup" : "Müşteri"}
                        </Badge>
                        <span className="font-medium">
                          {row.targetType === "group"
                            ? groupNameOf(row.targetId)
                            : row.email || row.targetId}
                        </span>
                      </TableCell>
                      <TableCell>{prod?.title ?? row.productId}</TableCell>
                      <TableCell className="text-right text-muted-foreground line-through">
                        {prod ? formatTRY(Number(prod.base_price)) : "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-primary">
                        {formatTRY(row.specialPrice)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Özel fiyatı sil"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              productPrices: prev.productPrices.filter((x) => x.id !== row.id),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
