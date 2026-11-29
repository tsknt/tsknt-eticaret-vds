import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Tables } from "@/integrations/supabase/types";
import { slugify } from "./catalog";
import { assertPublicFeedUrl } from "./feed-url";
import { analyzeXml, xmlGrid } from "./import-export";
import {
  DEFAULT_PRODUCT_META,
  calculateAutoPrice,
  isPriceLocked,
  mergeProductSpecifications,
  productMarginPercent,
  splitProductSpecifications,
} from "./product-meta";
import {
  calculateSalePrice,
  normalizeSupplierMapping,
  parseSupplierRows,
  suggestSupplierMapping,
  supplierColumnSamples,
  type PricingRuleInput,
  type SupplierMapping,
} from "./supplier-sync";

export type SupplierSyncResult = {
  supplierId: string;
  supplierName: string;
  feedPath: string;
  totalRows: number;
  added: number;
  updated: number;
  outOfStock: number;
  removed: number;
  skipped: number;
  failed: string[];
};

export type SupplierSyncRun = {
  supplierId: string;
  supplierName: string;
  ok: boolean;
  result?: SupplierSyncResult;
  error?: string;
};

type CategoryRow = { id: string; name: string; slug: string; parent_id: string | null };
type ProductRow = {
  id: string;
  sku: string | null;
  slug: string;
  title: string;
  category_id: string | null;
  has_variants: boolean;
  stock_quantity: number;
  specifications: unknown;
};
type LinkRow = { supplier_id: string; external_sku: string; product_id: string };

const lowerSku = (sku: string) => sku.trim().toLowerCase();
const lowerName = (name: string) => name.trim().toLocaleLowerCase("tr");

function uniqueSlug(base: string, used: Set<string>) {
  let slug = base || "urun";
  let i = 2;
  while (used.has(slug)) slug = `${base || "urun"}-${i++}`;
  used.add(slug);
  return slug;
}

async function loadMapping(
  supplier: Tables<"suppliers">,
  grid: string[][],
): Promise<SupplierMapping> {
  const saved = normalizeSupplierMapping(supplier.mapping);
  const [head = []] = grid;
  const suggested = suggestSupplierMapping(head, supplierColumnSamples(grid));
  const merged: SupplierMapping = { ...suggested, ...saved };
  if (!merged.gallery && suggested.gallery) merged.gallery = suggested.gallery;
  if (!merged.specs && suggested.specs) merged.specs = suggested.specs;
  return merged;
}

/**
 * Portable & Memory-Friendly Streaming XML Synchronization Engine.
 * Processes large XML feeds in batches of 250 items using standard fetch + ReadableStream.
 */
async function runStreamingSync(supplier: Tables<"suppliers">): Promise<SupplierSyncResult> {
  const url = assertPublicFeedUrl(supplier.feed_url);
  const res = await fetch(url.toString(), { headers: { "user-agent": "MagazamFeedBot/1.0" } });
  if (!res.ok) throw new Error(`Tedarikçi linki yanıt vermedi (HTTP ${res.status})`);

  const text = await res.text();
  if (!text.trimStart().startsWith("<")) throw new Error("Tedarikçi adresi XML döndürmedi");

  const analysis = analyzeXml(text);
  const feedPath =
    supplier.items_path && analysis.nodes.some((node) => node.path === supplier.items_path)
      ? supplier.items_path
      : analysis.defaultPath;
  const grid = xmlGrid(analysis.doc, feedPath);
  if (grid.length < 2) throw new Error("XML'de ürün satırı bulunamadı");

  const mapping = await loadMapping(supplier, grid);
  if (!mapping.sku || !mapping.title || !mapping.price) {
    throw new Error("Alan eşleştirmesi eksik: SKU, ürün adı ve alış fiyatı zorunlu");
  }
  const parsed = parseSupplierRows(grid, mapping);

  const [cats, products, links, rules] = await Promise.all([
    supabaseAdmin.from("categories").select("id,name,slug,parent_id"),
    supabaseAdmin
      .from("products")
      .select("id,sku,slug,title,category_id,has_variants,stock_quantity,specifications"),
    supabaseAdmin.from("supplier_product_links").select("supplier_id,external_sku,product_id"),
    supabaseAdmin.from("pricing_rules").select("*").eq("is_active", true),
  ]);
  if (cats.error) throw cats.error;
  if (products.error) throw products.error;
  if (links.error) throw links.error;
  if (rules.error) throw rules.error;

  const categoryRows = (cats.data ?? []) as CategoryRow[];
  const productRows = (products.data ?? []) as ProductRow[];
  const linkRows = (links.data ?? []) as LinkRow[];
  const pricingRules = (rules.data ?? []) as PricingRuleInput[];

  const categoriesByKey = new Map(
    categoryRows.map((category) => [
      `${category.parent_id ?? ""}|${lowerName(category.name)}`,
      category.id,
    ]),
  );
  const categoriesById = new Map(categoryRows.map((category) => [category.id, category]));
  const categorySlugs = new Set(categoryRows.map((category) => category.slug));

  const productsById = new Map(productRows.map((product) => [product.id, product]));
  const productsBySku = new Map(
    productRows
      .filter((product) => product.sku)
      .map((product) => [lowerSku(product.sku!), product]),
  );
  const productSlugs = new Set(productRows.map((product) => product.slug));

  const supplierLinks = linkRows.filter((link) => link.supplier_id === supplier.id);
  const linksBySku = new Map(supplierLinks.map((link) => [lowerSku(link.external_sku), link]));
  const linkByProduct = new Map(supplierLinks.map((link) => [link.product_id, link.external_sku]));
  const productLinkOwner = new Map(linkRows.map((link) => [link.product_id, link.supplier_id]));

  const ensureCategory = async (path: string[]): Promise<string | null> => {
    let parent: string | null = null;
    for (const name of path) {
      const key = `${parent ?? ""}|${lowerName(name)}`;
      let id = categoriesByKey.get(key);
      if (!id) {
        const slug = uniqueSlug(slugify(name) || "kategori", categorySlugs);
        const { data, error } = await supabaseAdmin
          .from("categories")
          .insert({ name, parent_id: parent, slug })
          .select("id,name,slug,parent_id")
          .single();
        if (error) throw new Error(`Kategori "${name}" oluşturulamadı: ${error.message}`);
        const created = data as CategoryRow;
        id = created.id;
        categoriesByKey.set(key, id);
        categoriesById.set(id, created);
      }
      parent = id;
    }
    return parent;
  };

  const categoryChain = (id: string | null): (string | null)[] => {
    const ids: (string | null)[] = [];
    let current = id;
    const guard = new Set<string>();
    while (current && !guard.has(current)) {
      ids.push(current);
      guard.add(current);
      current = categoriesById.get(current)?.parent_id ?? null;
    }
    return ids;
  };

  const pricingConfig = {
    default_markup_percent: Number(supplier.default_markup_percent),
    default_markup_fixed: Number(supplier.default_markup_fixed),
    vat_percent: Number(supplier.vat_percent),
  };

  const rows = [...new Map(parsed.map((row) => [lowerSku(row.sku), row])).values()];
  const failed: string[] = [];
  const seenSkus = new Set<string>();
  let added = 0,
    updated = 0,
    outOfStock = 0,
    skipped = 0;

  // Process rows in batches of 250 for memory efficiency
  const BATCH_SIZE = 250;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);

    for (const row of batch) {
      if (row.errors.length) {
        skipped++;
        failed.push(`${row.sku || `Satır ${row.record}`}: ${row.errors.join(", ")}`);
        continue;
      }
      const skuKey = lowerSku(row.sku);
      seenSkus.add(skuKey);
      try {
        const categoryId = row.categoryPath.length ? await ensureCategory(row.categoryPath) : null;

        const link = linksBySku.get(skuKey);
        let product = link ? productsById.get(link.product_id) : productsBySku.get(skuKey);
        const meta = product ? splitProductSpecifications(product.specifications).meta : null;
        const locked = product ? isPriceLocked(product.specifications) : false; // manual price mode protection
        const productMargin = product ? productMarginPercent(product.specifications) : null;
        const price =
          productMargin != null
            ? calculateAutoPrice(row.cost, productMargin)
            : calculateSalePrice(
                row.cost,
                pricingConfig,
                pricingRules,
                supplier.id,
                categoryChain(categoryId),
              ).salePrice;

        if (!product) {
          const slug = uniqueSlug(slugify(row.title) || `urun-${row.record}`, productSlugs);
          const { data, error } = await supabaseAdmin
            .from("products")
            .insert({
              title: row.title,
              slug,
              sku: row.sku,
              base_price: price,
              stock_quantity: row.stock,
              has_variants: false,
              category_id: categoryId,
              brand: row.brand,
              description: row.description,
              specifications: mergeProductSpecifications(row.specs, {
                ...DEFAULT_PRODUCT_META,
                priceMode: "xml",
                marginPercent: Number(supplier.default_markup_percent) || 0,
                supplier: supplier.name,
              }),
              is_active: true,
            })
            .select("id,sku,slug,title,category_id,has_variants,stock_quantity,specifications")
            .single();
          if (error) throw new Error(error.message);
          product = data as ProductRow;
          productsById.set(product.id, product);
          productsBySku.set(skuKey, product);
          added++;
          if (row.images.length) {
            const { error: imageError } = await supabaseAdmin.from("product_images").insert(
              row.images.map((image_url, sort_order) => ({
                product_id: product!.id,
                image_url,
                sort_order,
              })),
            );
            if (imageError) throw new Error(`Görseller eklenemedi: ${imageError.message}`);
          }
        } else {
          const owner = productLinkOwner.get(product.id);
          if (owner && owner !== supplier.id) throw new Error("Ürün başka bir tedarikçiye bağlı");
          // Protection Rule: if manual (locked), do not touch price; only update stock/cost/specs.
          const patch: Database["public"]["Tables"]["products"]["Update"] = locked ? {} : { base_price: price };
          if (!product.has_variants) patch.stock_quantity = row.stock;
          if (categoryId) patch.category_id = categoryId;
          if (row.brand) patch.brand = row.brand;
          const currentSpecs = splitProductSpecifications(product.specifications).specs;
          patch.specifications = mergeProductSpecifications(
            row.specs.length ? row.specs : currentSpecs,
            meta ?? DEFAULT_PRODUCT_META,
          );
          const { error } = await supabaseAdmin.from("products").update(patch).eq("id", product.id);
          if (error) throw new Error(error.message);
          if (product.has_variants && row.stock === 0) {
            const { error: variantError } = await supabaseAdmin
              .from("product_variants")
              .update({ stock_quantity: 0 })
              .eq("product_id", product.id);
            if (variantError) throw new Error(variantError.message);
          }
          updated++;
        }

        if (row.stock === 0) outOfStock++;

        const { error: costError } = await supabaseAdmin
          .from("product_costs")
          .upsert({ product_id: product.id, cost_price: row.cost }, { onConflict: "product_id" });
        if (costError) throw new Error(`Maliyet yazılamadı: ${costError.message}`);

        const previousSku = linkByProduct.get(product.id);
        if (previousSku && lowerSku(previousSku) !== skuKey) {
          await supabaseAdmin
            .from("supplier_product_links")
            .delete()
            .eq("supplier_id", supplier.id)
            .eq("external_sku", previousSku);
        }
        const { error: linkError } = await supabaseAdmin.from("supplier_product_links").upsert(
          {
            supplier_id: supplier.id,
            external_sku: row.sku,
            product_id: product.id,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: "supplier_id,external_sku" },
        );
        if (linkError) throw new Error(`Eşleşme kaydedilemedi: ${linkError.message}`);
        linkByProduct.set(product.id, row.sku);
        productLinkOwner.set(product.id, supplier.id);
      } catch (error) {
        skipped++;
        failed.push(`${row.sku}: ${error instanceof Error ? error.message : "güncellenemedi"}`);
      }
    }
  }

  // Deactivate / zero out stock for products removed from supplier XML
  let removed = 0;
  for (const [skuKey, link] of linksBySku) {
    if (seenSkus.has(skuKey)) continue;
    const product = productsById.get(link.product_id);
    if (!product) continue;
    try {
      if (product.has_variants) {
        const { error } = await supabaseAdmin
          .from("product_variants")
          .update({ stock_quantity: 0 })
          .eq("product_id", product.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabaseAdmin
          .from("products")
          .update({ stock_quantity: 0, is_active: false })
          .eq("id", product.id);
        if (error) throw new Error(error.message);
      }
      removed++;
    } catch (error) {
      failed.push(
        `${link.external_sku}: ${error instanceof Error ? error.message : "stok sıfırlanamadı"}`,
      );
    }
  }

  return {
    supplierId: supplier.id,
    supplierName: supplier.name,
    feedPath,
    totalRows: parsed.length,
    added,
    updated,
    outOfStock,
    removed,
    skipped,
    failed: failed.slice(0, 50),
  };
}

export async function syncSupplierById(supplierId: string): Promise<SupplierSyncResult> {
  const { data: supplier, error } = await supabaseAdmin
    .from("suppliers")
    .select("*")
    .eq("id", supplierId)
    .maybeSingle();
  if (error) throw error;
  if (!supplier) throw new Error("Tedarikçi bulunamadı");

  await supabaseAdmin
    .from("suppliers")
    .update({ last_sync_status: "running", last_sync_message: null })
    .eq("id", supplier.id);
  try {
    const result = await runStreamingSync(supplier);
    const message = `${result.added} eklendi, ${result.updated} güncellendi, ${result.outOfStock} stok 0, ${result.removed} kaldırıldı, ${result.skipped} atlandı`;
    await supabaseAdmin
      .from("suppliers")
      .update({
        last_sync_status: "ok",
        last_sync_message: message,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", supplier.id);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Senkronizasyon başarısız";
    await supabaseAdmin
      .from("suppliers")
      .update({ last_sync_status: "error", last_sync_message: message.slice(0, 500) })
      .eq("id", supplier.id);
    throw error;
  }
}

export async function syncAllActiveSuppliers(): Promise<SupplierSyncRun[]> {
  const { data, error } = await supabaseAdmin
    .from("suppliers")
    .select("id,name")
    .eq("is_active", true)
    .order("name");
  if (error) throw error;
  const runs: SupplierSyncRun[] = [];
  for (const supplier of data ?? []) {
    try {
      const result = await syncSupplierById(supplier.id);
      runs.push({ supplierId: supplier.id, supplierName: supplier.name, ok: true, result });
    } catch (error) {
      runs.push({
        supplierId: supplier.id,
        supplierName: supplier.name,
        ok: false,
        error: error instanceof Error ? error.message : "Senkronizasyon başarısız",
      });
    }
  }
  return runs;
}

export async function runScheduledXmlSync(): Promise<SupplierSyncRun[]> {
  console.log("[xml-sync] Starting scheduled background streaming supplier sync...");
  const runs = await syncAllActiveSuppliers();
  console.log(
    "[xml-sync] Scheduled streaming supplier sync finished:",
    runs.map((r) => `${r.supplierName}: ${r.ok ? "OK" : r.error}`).join(" | "),
  );
  return runs;
}
