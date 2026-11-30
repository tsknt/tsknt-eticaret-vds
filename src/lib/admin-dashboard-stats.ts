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

const CACHE_KEY = "cached_exchange_rates_v1";
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

/** Fetches USD/TRY and EUR/TRY from frankfurter.dev v1 API with open.er-api.com fallback and localStorage caching. */
export async function fetchExchangeRates(): Promise<ExchangeRate[]> {
  if (typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const { timestamp, rates } = JSON.parse(cached);
        if (rates && Array.isArray(rates) && Date.now() - timestamp < CACHE_TTL) {
          return rates;
        }
      }
    } catch (e) {
      console.warn("[ExchangeRates] Cache read warning:", e);
    }
  }

  let usd: number | null = null;
  let eur: number | null = null;

  try {
    const [usdRes, eurRes] = await Promise.all([
      fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=TRY", { signal: AbortSignal.timeout(5000) }),
      fetch("https://api.frankfurter.dev/v1/latest?base=EUR&symbols=TRY", { signal: AbortSignal.timeout(5000) }),
    ]);

    if (usdRes.ok) {
      const data = (await usdRes.json()) as { rates?: { TRY?: number } };
      usd = data.rates?.TRY ?? null;
    }
    if (eurRes.ok) {
      const data = (await eurRes.json()) as { rates?: { TRY?: number } };
      eur = data.rates?.TRY ?? null;
    }

    if (usd === null || eur === null) {
      throw new Error(`Frankfurter v1 API returned incomplete rates: USD=${usd}, EUR=${eur}`);
    }
  } catch (primaryError) {
    console.warn("[ExchangeRates] Frankfurter v1 API failed, attempting fallback to open.er-api.com:", primaryError);
    try {
      const [usdFb, eurFb] = await Promise.all([
        fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(5000) }),
        fetch("https://open.er-api.com/v6/latest/EUR", { signal: AbortSignal.timeout(5000) }),
      ]);

      if (usdFb.ok) {
        const data = (await usdFb.json()) as { rates?: { TRY?: number } };
        usd = data.rates?.TRY ?? null;
      }
      if (eurFb.ok) {
        const data = (await eurFb.json()) as { rates?: { TRY?: number } };
        eur = data.rates?.TRY ?? null;
      }

      if (usd === null || eur === null) {
        throw new Error(`Fallback API failed: USD=${usd}, EUR=${eur}`);
      }
    } catch (fallbackError) {
      console.error("[ExchangeRates] Both primary and fallback currency APIs failed:", fallbackError);
      if (typeof window !== "undefined") {
        try {
          const cached = localStorage.getItem(CACHE_KEY);
          if (cached) {
            const { rates } = JSON.parse(cached);
            if (rates) return rates;
          }
        } catch {}
      }
    }
  }

  const result: ExchangeRate[] = [
    { code: "USD", label: "Amerikan Doları", rate: usd },
    { code: "EUR", label: "Euro", rate: eur },
  ];

  if (typeof window !== "undefined" && (usd !== null || eur !== null)) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), rates: result }));
    } catch (e) {
      console.warn("[ExchangeRates] Cache write warning:", e);
    }
  }

  return result;
}
