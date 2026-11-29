import { describe, expect, it } from "vitest";
import { normalizeDashboardMetrics } from "./dashboard-metrics";

describe("yönetim finans metrikleri", () => {
  it("ciro ve net kârı sayıya çevirir, ilk beş ürünü sınırlar", () => {
    const result = normalizeDashboardMetrics({
      daily: [{ day: "2026-11-25", revenue: "1250.50", profit: "400.25" }],
      top_products: Array.from({ length: 6 }, (_, i) => ({ product_id: String(i), title: `Ürün ${i}`, quantity: 2, revenue: 100 })),
      total_revenue: "2000",
      total_profit: "700",
      paid_orders: 3,
    });
    expect(result.daily).toEqual([{ day: "2026-11-25", revenue: 1250.5, profit: 400.25 }]);
    expect(result.top_products).toHaveLength(5);
    expect(result.total_revenue).toBe(2000);
    expect(result.total_profit).toBe(700);
    expect(result.paid_orders).toBe(3);
  });

  it("30 günden eski grafik noktalarını ve bozuk değerleri göstermez", () => {
    const daily = Array.from({ length: 31 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, revenue: i, profit: "geçersiz" }));
    const result = normalizeDashboardMetrics({ daily, top_products: null });
    expect(result.daily).toHaveLength(30);
    expect(result.daily[0]?.revenue).toBe(1);
    expect(result.daily.every((day) => day.profit === 0)).toBe(true);
    expect(result.top_products).toEqual([]);
  });
});
