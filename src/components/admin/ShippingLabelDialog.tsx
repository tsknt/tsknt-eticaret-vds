import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import JsBarcode from "jsbarcode";
import { Printer } from "lucide-react";
import { settingsQuery } from "@/lib/store-data";
import { buildShippingLabel, type LabelOrderInput, type ShippingLabelData } from "@/lib/shipping-label";
import { formatTRY } from "@/lib/format";
import { normalizeStoreName } from "@/lib/store-head";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

type LabelFormat = "thermal" | "a4";
const SIZE: Record<LabelFormat, { width: string; height: string; page: string }> = {
  thermal: { width: "100mm", height: "150mm", page: "100mm 150mm" },
  a4: { width: "190mm", height: "135mm", page: "A4" },
};
const PRINT_ROOT_ID = "shipping-label-print-root";

/** Admin dialog that previews and prints a shipping label (barcode + sender/recipient). Uses the order values currently in the form. */
export function ShippingLabelDialog({ order, open, onClose }: { order: LabelOrderInput; open: boolean; onClose: () => void }) {
  const { data: settings } = useQuery(settingsQuery);
  const [format, setFormat] = useState<LabelFormat>("thermal");
  const label = buildShippingLabel(order, {
    store_name: normalizeStoreName(settings?.store_name),
    contact_phone: settings?.contact_phone ?? null,
    sender_address: settings?.sender_address ?? null,
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>Kargo gönderi etiketi</DialogTitle></DialogHeader>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label>Yazıcı kağıdı</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as LabelFormat)}>
                <SelectTrigger className="w-56" aria-label="Etiket boyutu"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="thermal">Termal yazıcı (100 × 150 mm)</SelectItem>
                  <SelectItem value="a4">A4 (yarım sayfa)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={() => window.print()}><Printer /> Yazdır</Button>
          </div>
          {!label.trackingNumber && <p className="text-xs text-muted-foreground">Takip numarası girilmedi; barkod sipariş numarasını kodlar. Kargo takip numarasını kaydedip yeniden yazdırın.</p>}
          <div className="overflow-auto rounded-md border bg-muted/30 p-4">
            <div className="mx-auto origin-top" style={{ width: "fit-content", transform: "scale(0.75)", transformOrigin: "top left" }}>
              <LabelSheet label={label} format={format} />
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {open && typeof document !== "undefined" && createPortal(
        <div id={PRINT_ROOT_ID} className="hidden print:block">
          <style>{`@page { size: ${SIZE[format].page}; margin: ${format === "a4" ? "10mm" : "0"}; } @media print { body > *:not(#${PRINT_ROOT_ID}) { display: none !important; } #${PRINT_ROOT_ID} { position: absolute; left: 0; top: 0; } }`}</style>
          <LabelSheet label={label} format={format} />
        </div>,
        document.body,
      )}
    </>
  );
}

function LabelSheet({ label, format }: { label: ShippingLabelData; format: LabelFormat }) {
  const size = SIZE[format];
  return (
    <div style={{ width: size.width, height: size.height, boxSizing: "border-box" }} className="flex flex-col border-2 border-black bg-white p-4 text-black">
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider">Kargo gönderi etiketi</p>
          <p className="truncate text-xl font-black uppercase">{label.carrier}</p>
        </div>
        <div className="shrink-0 text-right text-xs">
          <p><b>Sipariş:</b> {label.orderNumber}</p>
          {label.trackingNumber && <p><b>Takip:</b> {label.trackingNumber}</p>}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-2 gap-3 py-3 text-xs">
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase text-neutral-600">Gönderen</p>
          <p className="font-semibold">{label.sender.name}</p>
          {label.sender.phone && <p>{label.sender.phone}</p>}
          {label.sender.address && <p className="whitespace-pre-line">{label.sender.address}</p>}
        </div>
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase text-neutral-600">Alıcı</p>
          <p className="text-base font-black leading-tight">{label.recipient.name}</p>
          {label.recipient.phone && <p>{label.recipient.phone}</p>}
          <p className="whitespace-pre-line">{label.recipient.address}</p>
          {label.recipient.city && <p className="font-semibold">{label.recipient.city}</p>}
        </div>
      </div>

      {label.note && <p className="text-xs"><b>Not:</b> {label.note}</p>}
      {label.isCashOnDelivery && label.codAmount !== null && (
        <p className="mt-1 border-2 border-black px-2 py-1 text-center text-sm font-black">KAPIDA TAHSİLAT: {formatTRY(label.codAmount)}</p>
      )}

      <div className="mt-2 flex flex-col items-center">
        <Barcode value={label.barcodeValue} />
        <p className="font-mono text-xs tracking-widest">{label.barcodeValue}</p>
      </div>
    </div>
  );
}

function Barcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, { format: "CODE128", displayValue: false, margin: 0, height: 56, width: 1.6 });
    } catch {
      // Value is sanitized to printable ASCII upstream; a failure here only leaves the barcode blank.
    }
  }, [value]);
  return <svg ref={ref} className="h-14 w-full max-w-[90%]" role="img" aria-label={`Barkod ${value}`} />;
}
