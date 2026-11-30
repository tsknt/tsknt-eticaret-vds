import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Wallet,
  TrendingUp,
  Package,
  AlertTriangle,
  ShoppingCart,
  Clock,
  PackageSearch,
  Users,
  ArrowRight,
  TrendingDown,
  DollarSign,
  Euro,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY, ORDER_STATUS } from "@/lib/format";
import { normalizeDashboardMetrics } from "@/lib/dashboard-metrics";
import {
  fetchExchangeRates,
  fetchOrderStatusCounts,
  fetchPeriodComparisons,
  type ExchangeRate,
  type OrderStatusCounts,
  type PeriodComparisons,
} from "@/lib/admin-dashboard-stats";
import { cn } from "@/lib/utils";

const CRITICAL_STOCK = 5;

export const Route = createFileRoute("/admin/")({
  component: Dashboard,
});

async function fetchDashboard() {
  const [products, lowStock, recent, metrics, orderCounts, comparisons, exchangeRates] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }),
    supabase.from("product_variants").select("id", { count: "exact", head: true }).lte("stock_quantity", CRITICAL_STOCK),
    supabase.from("orders").select("id,order_number,customer_name,status,total_amount,created_at").order("created_at", { ascending: false }).limit(8),
    supabase.rpc("admin_dashboard_metrics"),
    fetchOrderStatusCounts(supabase),
    fetchPeriodComparisons(supabase),
    fetchExchangeRates(),
  ]);
  const err = products.error || lowStock.error || recent.error || metrics.error;
  if (err) throw err;
  const finance = normalizeDashboardMetrics(metrics.data);
  return {
    finance,
    revenue30: finance.daily.reduce((sum, day) => sum + day.revenue, 0),
    profit30: finance.daily.reduce((sum, day) => sum + day.profit, 0),
    products: products.count ?? 0,
    lowStock: lowStock.count ?? 0,
    recent: recent.data ?? [],
    orderCounts,
    comparisons,
    exchangeRates,
  };
}

function OrderStatusCards({ counts, isLoading }: { counts: OrderStatusCounts | undefined; isLoading: boolean }) {
  const items = [
    { label: "BUGÜN GELEN SİPARİŞLER", value: counts?.todayOrders ?? 0, icon: ShoppingCart, color: "text-[#5C9BD1]", bg: "bg-[#5C9BD1]/10", href: "/admin/siparisler" },
    { label: "BEKLEYEN SİPARİŞLER", value: counts?.pendingOrders ?? 0, icon: Clock, color: "text-[#4DB3A2]", bg: "bg-[#4DB3A2]/10", href: "/admin/siparisler" },
    { label: "HAZIRLANIYOR", value: counts?.processingOrders ?? 0, icon: PackageSearch, color: "text-[#5C9BD1]", bg: "bg-[#5C9BD1]/10", href: "/admin/siparisler" },
    { label: "AKTİF SEPETLER", value: counts?.activeCarts ?? 0, icon: Users, color: "text-[#f36a5a]", bg: "bg-[#f36a5a]/10", href: "/admin/terk-edilen-sepetler" },
  ];
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <Link key={item.label} to={item.href} className="block">
          <Card className={cn("transition-shadow hover:shadow-md", isLoading && "animate-pulse")}>
            <CardContent className="flex flex-col items-center justify-center p-5 text-center">
              <span className={cn("mb-2 font-display text-4xl font-semibold", item.color)}>{item.value}</span>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.label}</span>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}

function PeriodComparisonCards({ comparisons, isLoading }: { comparisons: PeriodComparisons | undefined; isLoading: boolean }) {
  const periods = [
    { title: "Dün / Bugün", data: comparisons?.yesterdayToday },
    { title: "Geçen Hafta / Bu Hafta", data: comparisons?.lastWeekThisWeek },
    { title: "Geçen Ay / Bu Ay", data: comparisons?.lastMonthThisMonth },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {periods.map((period) => {
        const change = period.data?.changePercent ?? 0;
        const positive = change >= 0;
        return (
          <Card key={period.title} className={cn(isLoading && "animate-pulse")}>
            <CardContent className="p-5">
              <p className="text-sm font-medium text-muted-foreground">{period.title}</p>
              <div className="mt-3 flex items-center gap-2">
                <ArrowRight className={cn("h-5 w-5", positive ? "text-info" : "text-destructive")} />
                <span className={cn("font-display text-2xl font-semibold", positive ? "text-info" : "text-destructive")}>
                  {isFinite(change) ? `${change}%` : "—"}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <p className="text-muted-foreground">Önceki</p>
                  <p className="font-medium">{period.data ? formatTRY(period.data.previous) : "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Şimdiki</p>
                  <p className="font-medium">{period.data ? formatTRY(period.data.current) : "—"}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function ExchangeRatesCard({ rates, isLoading }: { rates: ExchangeRate[] | undefined; isLoading: boolean }) {
  return (
    <Card className={cn(isLoading && "animate-pulse")}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base font-display">
          <DollarSign className="h-4 w-4" />
          Döviz Kurları
        </CardTitle>
        <CardDescription>Anlık USD/EUR kuru (frankfurter.app)</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {(rates ?? []).map((rate) => (
          <div key={rate.code} className="flex items-center justify-between rounded-lg border p-3">
            <div className="flex items-center gap-2">
              {rate.code === "EUR" ? <Euro className="h-4 w-4 text-muted-foreground" /> : <DollarSign className="h-4 w-4 text-muted-foreground" />}
              <span className="text-sm font-medium">{rate.label}</span>
            </div>
            <span className="font-display font-semibold">
              {rate.rate ? `${rate.rate.toFixed(4)} ₺` : "—"}
            </span>
          </div>
        ))}
        {!rates?.length && <p className="text-sm text-muted-foreground">Kur bilgisi alınamadı.</p>}
      </CardContent>
    </Card>
  );
}

function Dashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: fetchDashboard,
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
  });

  const kpis = [
    { label: "30 Günlük Ciro", value: data ? formatTRY(data.revenue30) : "—", icon: Wallet, tone: "bg-accent text-accent-foreground" },
    { label: "30 Günlük Net Kâr", value: data ? formatTRY(data.profit30) : "—", icon: TrendingUp, tone: "bg-secondary text-secondary-foreground" },
    { label: "Toplam Ürün", value: data?.products ?? "—", icon: Package, tone: "bg-secondary text-secondary-foreground" },
    { label: "Kritik Stok", value: data?.lowStock ?? "—", icon: AlertTriangle, tone: "bg-destructive/10 text-destructive" },
  ];

  return (
    <div>
      <AdminPageHeader title="Dashboard" description="Ödemesi onaylanmış siparişlere göre mağazanızın finansal görünümü." />
      {error && <p className="mb-4 text-sm text-destructive">Veriler yüklenemedi: {(error as Error).message}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className={cn(isLoading && "animate-pulse")}>
            <CardContent className="flex items-center gap-4 p-5">
              <div className={cn("rounded-lg p-3", k.tone)}><k.icon className="h-5 w-5" /></div>
              <div>
                <p className="text-sm text-muted-foreground">{k.label}</p>
                <p className="font-display text-2xl font-semibold">{k.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <OrderStatusCards counts={data?.orderCounts} isLoading={isLoading} />

      <div className="mt-6 grid gap-6 xl:grid-cols-4">
        <div className="xl:col-span-3">
          <PeriodComparisonCards comparisons={data?.comparisons} isLoading={isLoading} />
        </div>
        <ExchangeRatesCard rates={data?.exchangeRates} isLoading={isLoading} />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="font-display">Son 30 Gün: Ciro ve Net Kâr</CardTitle>
          <CardDescription>Yalnız ödemesi onaylanmış siparişler; kârda ürün maliyetleri ve sipariş indirimleri düşülür.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-80 w-full" aria-label="30 günlük ciro ve net kâr grafiği">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.finance.daily ?? []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tickFormatter={(day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" })} tickLine={false} axisLine={false} minTickGap={28} />
                <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} tickLine={false} axisLine={false} width={52} />
                <Tooltip formatter={(value) => formatTRY(Number(value))} labelFormatter={(day) => new Date(`${String(day)}T12:00:00`).toLocaleDateString("tr-TR", { dateStyle: "long" })} />
                <Legend />
                <Area name="Ciro" type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.12} strokeWidth={2} />
                <Area name="Net kâr" type="monotone" dataKey="profit" stroke="hsl(var(--accent-foreground))" fill="hsl(var(--accent-foreground))" fillOpacity={0.08} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader><CardTitle className="font-display">Son Siparişler</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Sipariş No</TableHead><TableHead>Müşteri</TableHead><TableHead>Tarih</TableHead><TableHead>Durum</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
              <TableBody>
                {data?.recent.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Henüz sipariş yok.</TableCell></TableRow>}
                {data?.recent.map((o) => {
                  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: "" };
                  return (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs">{o.order_number}</TableCell>
                      <TableCell className="font-medium">{o.customer_name}</TableCell>
                      <TableCell className="text-muted-foreground">{new Date(o.created_at).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}</TableCell>
                      <TableCell><span className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium", st.tone)}>{st.label}</span></TableCell>
                      <TableCell className="text-right font-medium">{formatTRY(Number(o.total_amount))}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="font-display">En Çok Satan 5 Ürün</CardTitle>
            <CardDescription>Son 30 gündeki ödenmiş siparişlerin ürün adetlerine göre.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Ürün</TableHead><TableHead className="text-right">Adet</TableHead><TableHead className="text-right">Satış Tutarı</TableHead></TableRow></TableHeader>
              <TableBody>
                {!isLoading && !data?.finance.top_products.length && <TableRow><TableCell colSpan={3} className="py-8 text-center text-muted-foreground">Bu dönemde ödenmiş ürün satışı yok.</TableCell></TableRow>}
                {data?.finance.top_products.map((product, index) => (
                  <TableRow key={product.product_id ?? `${product.title}-${index}`}>
                    <TableCell className="font-medium">{product.title}</TableCell>
                    <TableCell className="text-right">{product.quantity}</TableCell>
                    <TableCell className="text-right">{formatTRY(product.revenue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
