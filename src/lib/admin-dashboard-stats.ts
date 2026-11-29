import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type AdminSupabase = SupabaseClient<Database>;

export type OrderStatusCounts = {
  todayOrders: number;
  pendingOrders: number;
  processingOrders: number;
  activeCarts: number;
};

export type PeriodComparison = {
  previous: number;
  current: number;
  changePercent: number;
};

export type PeriodComparisons = {
  yesterdayToday: PeriodComparison;
  lastWeekThisWeek: PeriodComparison;
  lastMonthThisMonth: PeriodComparison;
};

export type ExchangeRate = { code: string; label: string; rate: number | null };

function toIsoStart(d: Date) {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy.toISOString();
}

function toIsoEnd(d: Date) {
  const copy = new Date(d);
  copy.setHours(23, 59, 59, 999);
  return copy.toISOString();
}

function addDays(d: Date, days: number) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfWeek(d: Date) {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfMonth(d: Date) {
  const copy = new Date(d);
  copy.setDate(1);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function previousMonth(d: Date) {
  const copy = new Date(d);
  copy.setDate(1);
  copy.setMonth(copy.getMonth() - 1);
  return copy;
}

async function paidRevenueInRange(supabase: AdminSupabase, from: string, to: string): Promise<number> {
  const { data, error } = await supabase
    .from("orders")
    .select("total_amount")
    .eq("payment_status", "paid")
    .gte("created_at", from)
    .lte("created_at", to);
  if (error) throw error;
  return (data ?? []).reduce((sum, o) => sum + Number(o.total_amount ?? 0), 0);
}

/** Counts order statuses and active abandoned carts for the admin dashboard summary. */
export async function fetchOrderStatusCounts(supabase: AdminSupabase): Promise<OrderStatusCounts> {
  const now = new Date();
  const todayStart = toIsoStart(now);

  const [{ count: todayOrders }, { count: pendingOrders }, { count: processingOrders }, { count: activeCarts }] =
    await Promise.all([
      supabase.from("orders").select("id", { count: "exact", head: true }).gte("created_at", todayStart),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "processing"),
      supabase
        .from("abandoned_carts")
        .select("id", { count: "exact", head: true })
        .eq("status", "abandoned")
        .gte("updated_at", addDays(now, -7).toISOString()),
    ]);

  return {
    todayOrders: todayOrders ?? 0,
    pendingOrders: pendingOrders ?? 0,
    processingOrders: processingOrders ?? 0,
    activeCarts: activeCarts ?? 0,
  };
}

/** Compares paid revenue across yesterday/today, last week/this week and last month/this month. */
export async function fetchPeriodComparisons(supabase: AdminSupabase): Promise<PeriodComparisons> {
  const now = new Date();
  const today = new Date(now);
  const yesterday = addDays(today, -1);

  const thisWeekStart = startOfWeek(today);
  const lastWeekStart = addDays(thisWeekStart, -7);
  const lastWeekEnd = addDays(thisWeekStart, -1);

  const thisMonthStart = startOfMonth(today);
  const lastMonthStart = previousMonth(today);
  const lastMonthEnd = addDays(thisMonthStart, -1);

  const [yesterdayRevenue, todayRevenue, lastWeekRevenue, thisWeekRevenue, lastMonthRevenue, thisMonthRevenue] =
    await Promise.all([
      paidRevenueInRange(supabase, toIsoStart(yesterday), toIsoEnd(yesterday)),
      paidRevenueInRange(supabase, toIsoStart(today), toIsoEnd(today)),
      paidRevenueInRange(supabase, lastWeekStart.toISOString(), toIsoEnd(lastWeekEnd)),
      paidRevenueInRange(supabase, thisWeekStart.toISOString(), toIsoEnd(today)),
      paidRevenueInRange(supabase, lastMonthStart.toISOString(), toIsoEnd(lastMonthEnd)),
      paidRevenueInRange(supabase, thisMonthStart.toISOString(), toIsoEnd(today)),
    ]);

  return {
    yesterdayToday: compare(yesterdayRevenue, todayRevenue),
    lastWeekThisWeek: compare(lastWeekRevenue, thisWeekRevenue),
    lastMonthThisMonth: compare(lastMonthRevenue, thisMonthRevenue),
  };
}

function compare(previous: number, current: number): PeriodComparison {
  const changePercent = previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : 0;
  return { previous, current, changePercent };
}

/** Fetches USD/TRY and EUR/TRY from a public exchange-rate API. Falls back to null on failure. */
export async function fetchExchangeRates(): Promise<ExchangeRate[]> {
  try {
    const [usdRes, eurRes] = await Promise.all([
      fetch("https://api.frankfurter.app/latest?from=USD&to=TRY"),
      fetch("https://api.frankfurter.app/latest?from=EUR&to=TRY"),
    ]);
    const usd = usdRes.ok ? ((await usdRes.json()) as { rates: { TRY: number } }).rates.TRY : null;
    const eur = eurRes.ok ? ((await eurRes.json()) as { rates: { TRY: number } }).rates.TRY : null;
    return [
      { code: "USD", label: "Amerikan Doları", rate: usd },
      { code: "EUR", label: "Euro", rate: eur },
    ];
  } catch {
    return [
      { code: "USD", label: "Amerikan Doları", rate: null },
      { code: "EUR", label: "Euro", rate: null },
    ];
  }
}
