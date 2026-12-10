import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  isPriceLocked,
  isTempPriceBackupKey,
  splitProductSpecifications,
  TEMP_PRICE_BACKUP_KEY,
} from "@/lib/product-meta";
import { round2, roundEnding } from "@/lib/import-export";

export type BulkPriceOperation =
  | "increase"
  | "decrease"
  | "campaign_start"
  | "campaign_end"
  | "temp_increase";
export type BulkRounding = "none" | "00" | "90";
export type BulkAmountMode = "percent" | "fixed";

export type BulkPriceInput = {
  categoryId: string | null;
  includeSubcategories: boolean;
  subCategoryId: string | null;
  supplier: string | null;
  includeManualLocked: boolean;
  operation: BulkPriceOperation;
  amountMode: BulkAmountMode;
  value: number;
  rounding: BulkRounding;
};

export type BulkPriceRow = {
  id: string;
  title: string;
  sku: string | null;
  currentPrice: number;
  newPrice: number;
  compareAtPrice: number | null;
  newCompareAtPrice: number | null;
  locked: boolean;
  /** Geçici fiyat artışı / geri alma için yazılacak yeni specifications. */
  newSpecifications?: SpecEntry[];
};

type SpecEntry = { key: string; value: string };

export type BulkPricePreview = {
  matched: number;
  selected: number;
  skippedLocked: number;
  rows: BulkPriceRow[];
};

export type BulkPriceResult = {
  updated: number;
  skippedLocked: number;
  failed: string[];
};

const inputSchema = z.object({
  categoryId: z.string().uuid().nullable().optional().default(null),
  includeSubcategories: z.boolean().optional().default(false),
  subCategoryId: z.string().uuid().nullable().optional().default(null),
  supplier: z.string().trim().max(200).nullable().optional().default(null),
  includeManualLocked: z.boolean().optional().default(false),
  operation: z.enum(["increase", "decrease", "campaign_start", "campaign_end", "temp_increase"]),
  amountMode: z.enum(["percent", "fixed"]).optional().default("percent"),
  value: z.number().finite().min(0).max(1_000_000),
  rounding: z.enum(["none", "00", "90"]).optional().default("none"),
});

type CategoryRow = { id: string; parent_id: string | null };
type ProductRow = {
  id: string;
  title: string;
  sku: string | null;
  base_price: number;
  compare_at_price: number | null;
  category_id: string | null;
  specifications: unknown;
};

const PRODUCT_SELECT = "id,title,sku,base_price,compare_at_price,category_id,specifications";

/** specifications alanını (dizi veya eski nesne biçimi) yazılabilir diziye çevirir. */
function normalizeSpecEntries(raw: unknown): SpecEntry[] {
  if (Array.isArray(raw)) {
    const entries: SpecEntry[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const { key, value } = item as { key?: unknown; value?: unknown };
      if (typeof key !== "string" || !key.trim()) continue;
      entries.push({
        key: key.trim(),
        value: typeof value === "string" ? value : value == null ? "" : String(value),
      });
    }
    return entries;
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>).map(([key, value]) => ({
      key,
      value: value == null ? "" : String(value),
    }));
  }
  return [];
}

/** `_temp_price_backup` içindeki orijinal fiyatı okur. */
function readTempPriceBackup(raw: unknown): number | null {
  const entry = normalizeSpecEntries(raw).find((spec) => isTempPriceBackupKey(spec.key));
  if (!entry) return null;
  const value = Number(entry.value.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? round2(value) : null;
}

function setTempPriceBackup(entries: SpecEntry[], price: number): SpecEntry[] {
  const value = String(round2(price));
  let found = false;
  const next = entries.map((entry) => {
    if (!isTempPriceBackupKey(entry.key)) return entry;
    found = true;
    return { ...entry, value };
  });
  return found ? next : [...next, { key: TEMP_PRICE_BACKUP_KEY, value }];
}

function clearTempPriceBackup(entries: SpecEntry[]): SpecEntry[] {
  return entries.filter((entry) => !isTempPriceBackupKey(entry.key));
}

async function loadAllProducts(admin: typeof import("@/integrations/supabase/client.server").supabaseAdmin): Promise<ProductRow[]> {
  const rows: ProductRow[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await admin
      .from("products")
      .select(PRODUCT_SELECT)
      .range(from, from + size - 1);
    if (error) throw error;
    const batch = (data ?? []) as ProductRow[];
    rows.push(...batch);
    if (batch.length < size) break;
  }
  return rows;
}

function categoryScope(categories: CategoryRow[], input: z.infer<typeof inputSchema>): Set<string> | null {
  const ids = new Set<string>();
  if (input.subCategoryId) {
    ids.add(input.subCategoryId);
    return ids;
  }
  if (!input.categoryId) return null;
  ids.add(input.categoryId);
  if (input.includeSubcategories) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const category of categories) {
        if (category.parent_id && ids.has(category.parent_id) && !ids.has(category.id)) {
          ids.add(category.id);
          changed = true;
        }
      }
    }
  }
  return ids;
}

function nextPrice(current: number, input: z.infer<typeof inputSchema>): number {
  const decreasing = input.operation === "decrease" || input.operation === "campaign_start";
  const raw =
    input.amountMode === "percent"
      ? current * (1 + (decreasing ? -1 : 1) * input.value / 100)
      : current + (decreasing ? -1 : 1) * input.value;
  return Math.max(0, roundEnding(Math.max(0, raw), input.rounding));
}

async function compute(admin: typeof import("@/integrations/supabase/client.server").supabaseAdmin, input: z.infer<typeof inputSchema>) {
  const [categoryResult, productRows] = await Promise.all([
    admin.from("categories").select("id,parent_id"),
    loadAllProducts(admin),
  ]);
  if (categoryResult.error) throw categoryResult.error;

  const scope = categoryScope((categoryResult.data ?? []) as CategoryRow[], input);
  const supplier = input.supplier?.trim().toLocaleLowerCase("tr") || null;
  const selected: BulkPriceRow[] = [];
  let matched = 0;
  let skippedLocked = 0;

  for (const product of productRows) {
    if (scope && !product.category_id) continue;
    if (scope && !scope.has(product.category_id!)) continue;
    const meta = splitProductSpecifications(product.specifications).meta;
    if (supplier && meta.supplier.trim().toLocaleLowerCase("tr") !== supplier) continue;
    matched++;

    const locked = isPriceLocked(product.specifications);
    if (locked && !input.includeManualLocked) {
      skippedLocked++;
      continue;
    }

    const current = round2(Number(product.base_price) || 0);
    const existingCompareAt =
      product.compare_at_price != null ? round2(Number(product.compare_at_price)) : null;
    const tempPriceBackup = readTempPriceBackup(product.specifications);
    const isCampaignEnd = input.operation === "campaign_end";

    // Kampanya bitişinde ya üstü çizili liste fiyatı ya da geçici artış yedeği olmalı.
    if (isCampaignEnd && existingCompareAt == null && tempPriceBackup == null) continue;

    let newPrice: number;
    let newCompareAtPrice: number | null;
    let newSpecifications: SpecEntry[] | undefined;

    if (isCampaignEnd) {
      if (tempPriceBackup != null) {
        // Geçici fiyat artışı: orijinal base_price'a dön, yedeği ve sahte liste fiyatını temizle.
        newPrice = tempPriceBackup;
        newCompareAtPrice = null;
        newSpecifications = clearTempPriceBackup(normalizeSpecEntries(product.specifications));
      } else {
        newPrice = round2(Number(existingCompareAt));
        newCompareAtPrice = null;
      }
    } else if (input.operation === "temp_increase") {
      newPrice = nextPrice(current, input);
      // Vitrinde sahte indirim görünmemesi için üstü çizili fiyat boş bırakılır.
      newCompareAtPrice = null;
      // İlk yedek korunur; işlem tekrar edilse bile geri dönüş orijinal fiyata olur.
      newSpecifications = setTempPriceBackup(
        normalizeSpecEntries(product.specifications),
        tempPriceBackup ?? current,
      );
    } else {
      const campaignStart = input.operation === "campaign_start";
      newCompareAtPrice = campaignStart ? (existingCompareAt ?? current) : existingCompareAt;
      newPrice = nextPrice(current, input);
    }

    selected.push({
      id: product.id,
      title: product.title,
      sku: product.sku,
      currentPrice: current,
      newPrice,
      compareAtPrice: existingCompareAt,
      newCompareAtPrice,
      locked,
      ...(newSpecifications ? { newSpecifications } : {}),
    });
  }

  return { matched, skippedLocked, selected };
}

/** Admin-only: previews a category/supplier scoped bulk price change without writing. */
export const previewBulkPriceUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }): Promise<BulkPricePreview> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { matched, skippedLocked, selected } = await compute(supabaseAdmin, data);
    return {
      matched,
      skippedLocked,
      selected: selected.length,
      rows: selected.slice(0, 10),
    };
  });

/** Admin-only: applies a category/supplier scoped bulk price or campaign change. */
export const applyBulkPriceUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }): Promise<BulkPriceResult> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { selected, skippedLocked } = await compute(supabaseAdmin, data);
    const failed: string[] = [];
    let updated = 0;

    for (let i = 0; i < selected.length; i += 20) {
      const part = selected.slice(i, i + 20);
      const results = await Promise.all(
        part.map((row) =>
          supabaseAdmin
            .from("products")
            .update({
              base_price: row.newPrice,
              compare_at_price: row.newCompareAtPrice,
              ...(row.newSpecifications ? { specifications: row.newSpecifications } : {}),
            })
            .eq("id", row.id),
        ),
      );
      results.forEach((result, index) => {
        if (result.error) failed.push(`${part[index]?.title ?? part[index]?.id}: ${result.error.message}`);
        else updated++;
      });
    }

    return { updated, skippedLocked, failed };
  });
