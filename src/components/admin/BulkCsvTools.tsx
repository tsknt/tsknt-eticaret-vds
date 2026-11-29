import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, Play } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { parseCsv, toCsv, toXml } from "@/lib/import-export";
import { BULK_CSV_HEADERS, parseBulkUpdate, type BulkUpdateRow } from "@/lib/bulk-update";
import { formatTRY } from "@/lib/format";

function download(content: string, name: string, type: string) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([content], { type }));
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function productStock(product: {
  has_variants: boolean;
  stock_quantity: number;
  product_variants: { stock_quantity: number }[];
}) {
  return product.has_variants
    ? product.product_variants.reduce((sum, variant) => sum + variant.stock_quantity, 0)
    : product.stock_quantity;
}

export function BulkCsvTools() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<BulkUpdateRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [progress, setProgress] = useState<number | null>(null);

  const { data = [] } = useQuery({
    queryKey: ["bulk-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(
          "id,title,slug,sku,base_price,is_active,has_variants,stock_quantity,categories(name),product_costs(cost_price),product_variants(stock_quantity)",
        )
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const costOf = (product: (typeof data)[number]) => {
    const costs = product.product_costs as { cost_price: number } | { cost_price: number }[] | null;
    const cost = Array.isArray(costs) ? costs[0]?.cost_price : costs?.cost_price;
    return cost == null ? null : Number(cost);
  };

  const valid = useMemo(() => (rows ?? []).filter((row) => row.errors.length === 0), [rows]);
  const invalid = (rows?.length ?? 0) - valid.length;
  const stamp = new Date().toISOString().slice(0, 10);

  function exportTemplate() {
    const body = data.map((product) => [
      product.sku ?? "",
      Number(product.base_price),
      productStock(product),
      costOf(product),
    ]);
    download(
      toCsv(BULK_CSV_HEADERS, body),
      `toplu-fiyat-stok-sablonu-${stamp}.csv`,
      "text/csv;charset=utf-8",
    );
  }

  function exportProductsCsv() {
    const header = ["SKU", "Ürün Adı", "Kategori", "Satış Fiyatı", "Alış Fiyatı", "Stok", "Aktif"];
    const body = data.map((product) => [
      product.sku ?? "",
      product.title,
      product.categories?.name ?? "",
      Number(product.base_price),
      costOf(product),
      productStock(product),
      product.is_active ? "Evet" : "Hayır",
    ]);
    download(toCsv(header, body), `urunler-${stamp}.csv`, "text/csv;charset=utf-8");
  }

  function exportProductsXml() {
    const xml = toXml(
      data.map((product) => ({
        Id: product.id,
        Sku: product.sku ?? "",
        Name: product.title,
        Category: product.categories?.name ?? "",
        Price: Number(product.base_price),
        Cost: costOf(product) ?? "",
        Stock: productStock(product),
        Active: product.is_active,
      })),
    );
    download(xml, `urunler-${stamp}.xml`, "application/xml");
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = parseBulkUpdate(parseCsv(await file.text()));
      setRows(parsed);
      setFileName(file.name);
      if (!parsed.length) toast.error("Dosyada güncellenecek satır bulunamadı");
    } catch (error) {
      setRows(null);
      toast.error(error instanceof Error ? error.message : "Dosya okunamadı");
    }
  }

  async function apply() {
    if (!valid.length) return;
    if (!confirm(`${valid.length} satır uygulanacak. Emin misiniz?`)) return;
    setProgress(0);
    const bySku = new Map(
      data.filter((product) => product.sku).map((product) => [product.sku!.toLowerCase(), product]),
    );
    let done = 0;
    let failed = 0;
    let variantStockSkipped = 0;
    for (const row of valid) {
      const product = bySku.get(row.sku.toLowerCase());
      if (!product) {
        failed++;
        done++;
        continue;
      }
      const patch: { base_price?: number; stock_quantity?: number } = {};
      if (row.price != null) patch.base_price = row.price;
      if (row.stock != null) {
        if (product.has_variants) variantStockSkipped++;
        else patch.stock_quantity = row.stock;
      }
      if (Object.keys(patch).length) {
        const { error } = await supabase.from("products").update(patch).eq("id", product.id);
        if (error) failed++;
      }
      if (row.cost != null) {
        const { error } = await supabase
          .from("product_costs")
          .upsert({ product_id: product.id, cost_price: row.cost }, { onConflict: "product_id" });
        if (error) failed++;
      }
      done++;
      if (done % 10 === 0 || done === valid.length)
        setProgress(Math.round((done / valid.length) * 100));
    }
    setProgress(null);
    if (failed) toast.error(`${failed} satır güncellenemedi (eşleşmeyen SKU veya hata)`);
    else toast.success(`${valid.length} satır uygulandı`);
    if (variantStockSkipped)
      toast.warning(
        `${variantStockSkipped} varyantlı üründe stok değişikliği atlandı; stokları varyant ekranından yönetin`,
      );
    qc.invalidateQueries({ queryKey: ["bulk-products"] });
    qc.invalidateQueries({ queryKey: ["admin-products"] });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Şablon indir</CardTitle>
            <CardDescription>
              Mevcut ürünlerin SKU, satış fiyatı, stok ve alış fiyatıyla dolu Excel/CSV şablonu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={exportTemplate}>
              <Download className="h-4 w-4" /> CSV Şablonu İndir
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Toplu dışa aktar</CardTitle>
            <CardDescription>
              Tüm ürünleri fiyat, maliyet ve stok bilgisiyle CSV veya XML olarak indirin.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportProductsCsv}>
              <Download className="h-4 w-4" /> CSV
            </Button>
            <Button variant="outline" onClick={exportProductsXml}>
              <Download className="h-4 w-4" /> XML
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Toplu fiyat & stok güncelle</CardTitle>
          <CardDescription>
            Şablonu doldurup yükleyin. Boş bırakılan hücreler değiştirilmez; SKU eşleşmesi
            zorunludur. Varyantlı ürünlerde stok değişikliği atlanır.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-2">
              <FileUp className="h-4 w-4" /> CSV dosyası
            </Label>
            <Input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => onFile(event.target.files?.[0])}
            />
            {fileName && <p className="text-xs text-muted-foreground">{fileName}</p>}
          </div>

          {rows && (
            <>
              <p className="text-sm text-muted-foreground">
                {valid.length} uygulanabilir · {invalid} hatalı satır atlanacak
              </p>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Satır</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Satış Fiyatı</TableHead>
                      <TableHead>Stok</TableHead>
                      <TableHead>Alış Fiyatı</TableHead>
                      <TableHead>Durum</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, 8).map((row) => (
                      <TableRow key={row.record}>
                        <TableCell>{row.record}</TableCell>
                        <TableCell className="font-mono text-xs">{row.sku || "—"}</TableCell>
                        <TableCell>{row.price == null ? "—" : formatTRY(row.price)}</TableCell>
                        <TableCell>{row.stock ?? "—"}</TableCell>
                        <TableCell>{row.cost == null ? "—" : formatTRY(row.cost)}</TableCell>
                        <TableCell className={row.errors.length ? "text-destructive" : ""}>
                          {row.errors.join(", ") || "Hazır"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {progress !== null && <Progress value={progress} />}
              <Button onClick={apply} disabled={progress !== null || valid.length === 0}>
                <Play className="h-4 w-4" /> Güncellemeyi Uygula
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
