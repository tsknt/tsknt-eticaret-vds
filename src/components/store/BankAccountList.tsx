import { Copy } from "lucide-react";
import { toast } from "sonner";
import { CURRENCY_LABELS, formatIban, type BankAccount } from "@/lib/bank-accounts";
import { Button } from "@/components/ui/button";

export function BankAccountList({ accounts, orderNumber }: { accounts: BankAccount[]; orderNumber?: string }) {
  if (!accounts.length) return <p className="text-sm text-muted-foreground">Banka hesap bilgileri en kısa sürede size iletilecektir.</p>;
  const copy = async (value: string, label: string) => {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} kopyalandı`); } catch { toast.error("Kopyalanamadı"); }
  };
  return (
    <div className="space-y-3 text-left">
      {orderNumber && <p className="text-sm">Açıklama kısmına sipariş numaranızı (<b>{orderNumber}</b>) yazmayı unutmayın.</p>}
      {accounts.map((a) => (
        <article key={a.iban} className="border bg-background p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">{a.bank_name}</p>
              {a.account_holder && <p className="text-sm text-muted-foreground">{a.account_holder}</p>}
            </div>
            <span className="shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium" title={CURRENCY_LABELS[a.currency]}>{a.currency}</span>
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {a.branch_name && <Detail label="Şube" value={a.branch_name} />}
            {a.branch_code && <Detail label="Şube kodu" value={a.branch_code} />}
            {a.account_number && <Detail label="Hesap no" value={a.account_number} />}
            {a.swift_code && <Detail label="SWIFT" value={a.swift_code} />}
          </dl>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 bg-muted/50 p-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">IBAN</p>
              <code className="break-all font-mono text-sm">{formatIban(a.iban)}</code>
            </div>
            <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => copy(a.iban, "IBAN")}>
              <Copy className="h-3.5 w-3.5" /> IBAN Kopyala
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 sm:block">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
