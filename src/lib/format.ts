export const formatTRY = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);

export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Beklemede", tone: "bg-warning/15 text-foreground border-warning/40" },
  confirmed: { label: "Onaylandı", tone: "bg-primary/10 text-primary border-primary/30" },
  processing: { label: "Hazırlanıyor", tone: "bg-accent text-accent-foreground border-primary/30" },
  shipped: { label: "Kargolandı", tone: "bg-secondary text-secondary-foreground border-border" },
  delivered: { label: "Teslim Edildi", tone: "bg-success/15 text-success border-success/40" },
  cancelled: { label: "İptal Edildi", tone: "bg-destructive/10 text-destructive border-destructive/30" },
  refunded: { label: "İade Edildi", tone: "bg-muted text-muted-foreground border-border" },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Ödeme Bekliyor", tone: "bg-warning/15 text-foreground border-warning/40" },
  paid: { label: "Ödendi", tone: "bg-success/15 text-success border-success/40" },
  refunded: { label: "İade", tone: "bg-muted text-muted-foreground border-border" },
  failed: { label: "Başarısız", tone: "bg-destructive/10 text-destructive border-destructive/30" },
};

export const PAYMENT_METHOD: Record<string, string> = { cod: "Kapıda Ödeme", transfer: "Havale / EFT", card: "Kredi / Banka Kartı", paytr_link: "Kredi Kartı (PayTR Güvenli Link)", card_demo: "Kredi Kartı (Demo)" };
export const formatDate = (d: string) => new Date(d).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });
