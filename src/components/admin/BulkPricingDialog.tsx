import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/format";
import {
  applyBulkPriceUpdate,
  previewBulkPriceUpdate,
  type BulkAmountMode,
  type BulkPriceInput,
  type BulkPriceOperation,
  type BulkPricePreview,
  type BulkRounding,
} from "@/lib/bulk-pricing.functions";

type CategoryOption = { id: string; name: string; parent_id: string | null };

const OPERATIONS: { value: BulkPriceOperation; label: string }[] = [
  { value: "increase", label: "Kalıcı Fiyat Artışı" },
  { value: "decrease", label: "Kalıcı Fiyat İndirimi" },
  { value: "campaign_start", label: "Kampanya / İndirim Başlat" },
  { value: "campaign_end", label: "Kampanyayı Bitir (Liste Fiyatına Dön)" },
  { value: "temp_increase", label: "Geçici Fiyat Artışı Başlat" },
];

const ROUNDINGS: { value: BulkRounding; label: string }[] = [
  { value: "none", label: "Yuvarlama yok" },
  { value: "00", label: ".00 Tam TL" },
  { value: "90", label: ".90 Kuruş" },
];

export function BulkPricingDialog({
  open,
  onClose,
  categories,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryOption[];
  onApplied: () => void;
}) {
  const [categoryId, setCategoryId] = useState("");
  const [includeSubcategories, setIncludeSubcategories] = useState(false);
  const [subCategoryId, setSubCategoryId] = useState("");
  const [supplier, setSupplier] = useState("");
  const [includeManualLocked, setIncludeManualLocked] = useState(false);
  const [operation, setOperation] = useState<BulkPriceOperation>("increase");
  const [amountMode, setAmountMode] = useState<BulkAmountMode>("percent");
  const [value, setValue] = useState("10");
  const [rounding, setRounding] = useState<BulkRounding>("none");
  const [preview, setPreview] = useState<BulkPricePreview | null>(null);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["admin-supplier-names"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("name").order("name");
      if (error) throw error;
      return data.map((row) => row.name);
    },
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    setPreview(null);
  }, [categoryId, includeSubcategories, subCategoryId, supplier, includeManualLocked, operation, amountMode, value, rounding]);

  const input = (): BulkPriceInput => ({
    categoryId: categoryId || null,
    includeSubcategories,
    subCategoryId: subCategoryId || null,
    supplier: supplier === "all" || !supplier ? null : supplier,
    includeManualLocked,
    operation,
    amountMode,
    value: Math.max(0, Number(value) || 0),
    rounding,
  });

  const previewMutation = useMutation({
    mutationFn: () => previewBulkPriceUpdate({ data: input() }),
    onSuccess: (result) => {
      setPreview(result);
      if (result.selected === 0) toast.info("Kapsama giren düzenlenebilir ürün bulunamadı");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const applyMutation = useMutation({
    mutationFn: () => applyBulkPriceUpdate({ data: input() }),
    onSuccess: (result) => {
      if (result.failed.length) toast.error(`${result.updated} ürün güncellendi, ${result.failed.length} hata oluştu`);
      else toast.success(`${result.updated} ürün güncellendi${result.skippedLocked ? `, ${result.skippedLocked} kilitli ürün atlandı` : ""}`);
      onApplied();
      setPreview(null);
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const mainCategories = categories.filter((category) => !category.parent_id);
  const subCategories = categories.filter((category) => category.parent_id === categoryId);
  const needsAmount = operation !== "campaign_end";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Toplu Fiyat &amp; Kampanya Yönetimi</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Ana Kategori</Label>
            <Select
              value={categoryId || "all"}
              onValueChange={(next) => {
                setCategoryId(next === "all" ? "" : next);
                setSubCategoryId("");
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm kategoriler</SelectItem>
                {mainCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Alt Kategori</Label>
            <Select value={subCategoryId || "all"} onValueChange={(next) => setSubCategoryId(next === "all" ? "" : next)} disabled={!categoryId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alt kategori yok</SelectItem>
                {subCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Tedarikçi</Label>
            <Select value={supplier || "all"} onValueChange={setSupplier}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm tedarikçiler</SelectItem>
                {suppliers.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center justify-between gap-3 self-end rounded-lg border p-3 text-sm">
            <span>
              <span className="block font-medium">Alt kategorileri dahil et</span>
              <span className="block text-xs text-muted-foreground">Seçili ana kategoriye bağlı alt kategoriler.</span>
            </span>
            <Switch checked={includeSubcategories} onCheckedChange={setIncludeSubcategories} disabled={!categoryId || !!subCategoryId} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm sm:col-span-2">
            <span>
              <span className="block font-medium">Manuel kilitli ürünleri dahil et</span>
              <span className="block text-xs text-muted-foreground">Varsayılan olarak fiyatı kilitli ürünler atlanır.</span>
            </span>
            <Switch checked={includeManualLocked} onCheckedChange={setIncludeManualLocked} />
          </label>
        </div>

        <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label>İşlem Türü</Label>
            <Select value={operation} onValueChange={(next) => setOperation(next as BulkPriceOperation)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {OPERATIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {operation === "temp_increase" && (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Mevcut fiyat gizli bir yedekte saklanır ve girilen değer kadar artırılır. Vitrinde üstü çizili
                liste fiyatı gösterilmez; <strong>Kampanyayı Bitir</strong> ile orijinal fiyata dönülür.
              </p>
            )}
          </div>
          {needsAmount && (
            <>
              <div className="space-y-2">
                <Label>Değer Türü</Label>
                <Select value={amountMode} onValueChange={(next) => setAmountMode(next as BulkAmountMode)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">Yüzde (%)</SelectItem>
                    <SelectItem value="fixed">Sabit tutar (₺)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bulk-value">Değer</Label>
                <Input id="bulk-value" type="number" min="0" step="0.01" value={value} onChange={(event) => setValue(event.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Yuvarlama</Label>
                <Select value={rounding} onValueChange={(next) => setRounding(next as BulkRounding)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROUNDINGS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>

        {preview && (
          <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <span>Eşleşen ürün: <strong>{preview.matched}</strong></span>
              <span>Uygulanacak: <strong>{preview.selected}</strong></span>
              <span>Manuel kilit nedeniyle atlanan: <strong>{preview.skippedLocked}</strong></span>
            </div>
            <div className="overflow-x-auto rounded-md border bg-background">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ürün Adı</TableHead>
                    <TableHead className="text-right">Mevcut → Yeni Fiyat</TableHead>
                    <TableHead className="text-right">Liste Fiyatı</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.length === 0 && (
                    <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">Önizlenecek ürün yok</TableCell></TableRow>
                  )}
                  {preview.rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="font-medium">{row.title}</div>
                        <div className="text-xs text-muted-foreground">{row.sku ?? "—"}{row.locked ? " · manuel kilitli" : ""}</div>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="text-muted-foreground">{formatTRY(row.currentPrice)}</span>
                        <span className="mx-2 text-muted-foreground">→</span>
                        <strong>{formatTRY(row.newPrice)}</strong>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {row.newCompareAtPrice != null ? formatTRY(row.newCompareAtPrice) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Vazgeç</Button>
          <Button variant="outline" onClick={() => previewMutation.mutate()} disabled={previewMutation.isPending || applyMutation.isPending}>
            {previewMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Önizle
          </Button>
          <Button onClick={() => applyMutation.mutate()} disabled={!preview || applyMutation.isPending}>
            {applyMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Onayla ve Uygula
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
