export type FinanceDay = { day: string; revenue: number; profit: number };
export type TopProduct = { product_id: string | null; title: string; quantity: number; revenue: number };
export type DashboardMetrics = {
  daily: FinanceDay[];
  top_products: TopProduct[];
  total_revenue: number;
  total_profit: number;
  paid_orders: number;
};

const finiteNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Converts the admin-only finance RPC payload into bounded, render-safe values. */
export function normalizeDashboardMetrics(value: unknown): DashboardMetrics {
  const source = record(value);
  const daily = (Array.isArray(source["daily"]) ? source["daily"] : []).map((entry) => {
    const row = record(entry);
    return { day: String(row["day"] ?? ""), revenue: finiteNumber(row["revenue"]), profit: finiteNumber(row["profit"]) };
  }).filter((row) => row.day).slice(-30);
  const top_products = (Array.isArray(source["top_products"]) ? source["top_products"] : []).map((entry) => {
    const row = record(entry);
    return {
      product_id: typeof row["product_id"] === "string" ? row["product_id"] : null,
      title: String(row["title"] ?? "Ürün"),
      quantity: finiteNumber(row["quantity"]),
      revenue: finiteNumber(row["revenue"]),
    };
  }).slice(0, 5);
  return {
    daily,
    top_products,
    total_revenue: finiteNumber(source["total_revenue"]),
    total_profit: finiteNumber(source["total_profit"]),
    paid_orders: finiteNumber(source["paid_orders"]),
  };
}
