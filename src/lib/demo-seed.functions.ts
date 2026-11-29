import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const seedDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { data: isAdmin } = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // 1. Kategoriler (Tek çağrıda toplu upsert)
      const categoriesData = [
        { name: "Demo Elektronik", slug: "demo-elektronik", is_active: true, sort_order: 10 },
        { name: "Demo Aksesuar", slug: "demo-aksesuar", is_active: true, sort_order: 20 },
      ];

      const { data: upsertedCats, error: catErr } = await supabaseAdmin
        .from("categories")
        .upsert(categoriesData, { onConflict: "slug" })
        .select("id, slug");
      if (catErr) throw catErr;

      const categoryIds: Record<string, string> = {};
      for (const c of upsertedCats ?? []) {
        categoryIds[c.slug] = c.id;
      }

      // 2. Ürünler (Tek çağrıda toplu upsert)
      const productsData = [
        {
          sku: "DEMO-URN-001",
          title: "Demo Akıllı Telefon X1",
          slug: "demo-akilli-telefon-x1",
          description: "Yüksek performanslı demo akıllı telefon, 128GB depolama.",
          base_price: 14999.90,
          compare_at_price: 16999.90,
          category_id: categoryIds["demo-elektronik"] || null,
          has_variants: true,
          stock_quantity: 15,
          specifications: [],
          tags: ["demo", "telefon"],
          is_active: true,
          variants: [
            { color_name: "Siyah", color_hex: "#000000", size: "128GB", stock_quantity: 10, price_override: 14999.90, sku: "DEMO-URN-001-BLK" },
            { color_name: "Beyaz", color_hex: "#FFFFFF", size: "256GB", stock_quantity: 5, price_override: 16499.90, sku: "DEMO-URN-001-WHT" },
          ],
          images: ["https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600"],
        },
        {
          sku: "DEMO-URN-002",
          title: "Demo Kablosuz Kulaklık Pro",
          slug: "demo-kablosuz-kulaklik-pro",
          description: "Aktif gürültü önleme özellikli demo kulaklık. (Düşük stok)",
          base_price: 2499.00,
          compare_at_price: 2999.00,
          category_id: categoryIds["demo-aksesuar"] || null,
          has_variants: false,
          stock_quantity: 3,
          specifications: [],
          tags: ["demo", "kulaklik"],
          is_active: true,
          variants: [],
          images: ["https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600"],
        },
        {
          sku: "DEMO-URN-003",
          title: "Demo Mekanik Oyuncu Klavyesi",
          slug: "demo-mekanik-oyuncu-klavyesi",
          description: "RGB aydınlatmalı mekanik klavye. (Kritik düşük stok)",
          base_price: 1899.50,
          compare_at_price: 2199.00,
          category_id: categoryIds["demo-aksesuar"] || null,
          has_variants: true,
          stock_quantity: 2,
          specifications: [],
          tags: ["demo", "klavye"],
          is_active: true,
          variants: [
            { color_name: "Siyah", color_hex: "#111111", size: "Mavi Switch", stock_quantity: 1, price_override: 1899.50, sku: "DEMO-URN-003-BLU" },
            { color_name: "Siyah", color_hex: "#111111", size: "Kırmızı Switch", stock_quantity: 1, price_override: 1899.50, sku: "DEMO-URN-003-RED" },
          ],
          images: ["https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600"],
        },
        {
          sku: "DEMO-URN-004",
          title: "Demo Ultra HD 4K Monitör",
          slug: "demo-ultra-hd-4k-monitor",
          description: "27 inç IPS 4K profesyonel tasarım monitörü.",
          base_price: 8999.00,
          compare_at_price: 9999.00,
          category_id: categoryIds["demo-elektronik"] || null,
          has_variants: false,
          stock_quantity: 8,
          specifications: [],
          tags: ["demo", "monitor"],
          is_active: true,
          variants: [],
          images: ["https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600"],
        },
        {
          sku: "DEMO-URN-005",
          title: "Demo Taşınabilir SSD 1TB",
          slug: "demo-tasinabilir-ssd-1tb",
          description: "Yüksek hızlı harici USB-C SSD. (Düşük stok)",
          base_price: 3299.00,
          compare_at_price: 3799.00,
          category_id: categoryIds["demo-elektronik"] || null,
          has_variants: false,
          stock_quantity: 4,
          specifications: [],
          tags: ["demo", "ssd"],
          is_active: true,
          variants: [],
          images: ["https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?w=600"],
        },
        {
          sku: "DEMO-URN-006",
          title: "Demo Akıllı Saat Sport",
          slug: "demo-akilli-saat-sport",
          description: "Nabız, GPS ve spor takipli akıllı kol saati.",
          base_price: 4199.00,
          compare_at_price: 4599.00,
          category_id: categoryIds["demo-aksesuar"] || null,
          has_variants: true,
          stock_quantity: 20,
          specifications: [],
          tags: ["demo", "saat"],
          is_active: true,
          variants: [
            { color_name: "Siyah", color_hex: "#000000", size: "Standart", stock_quantity: 12, price_override: 4199.00, sku: "DEMO-URN-006-BLK" },
            { color_name: "Turuncu", color_hex: "#FF6600", size: "Standart", stock_quantity: 8, price_override: 4199.00, sku: "DEMO-URN-006-ORG" },
          ],
          images: ["https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600"],
        },
      ];

      const productsPayload = productsData.map((p) => ({
        sku: p.sku,
        title: p.title,
        slug: p.slug,
        description: p.description,
        base_price: p.base_price,
        compare_at_price: p.compare_at_price,
        category_id: p.slug.includes("elektronik") ? categoryIds["demo-elektronik"] : categoryIds["demo-aksesuar"],
        has_variants: p.has_variants,
        stock_quantity: p.stock_quantity,
        specifications: p.specifications,
        tags: p.tags,
        is_active: p.is_active,
      }));

      const { data: upsertedProds, error: prodErr } = await supabaseAdmin
        .from("products")
        .upsert(productsPayload, { onConflict: "slug" })
        .select("id, sku");
      if (prodErr) throw prodErr;

      const productIdsMap: Record<string, string> = {};
      const allProductIds: string[] = [];
      for (const pr of upsertedProds ?? []) {
        if (pr.sku) {
          productIdsMap[pr.sku] = pr.id;
          allProductIds.push(pr.id);
        }
      }

      // 3. Görseller ve Varyantlar (Toplu sil ve tek seferde ekle)
      if (allProductIds.length > 0) {
        await supabaseAdmin.from("product_images").delete().in("product_id", allProductIds);
        await supabaseAdmin.from("product_variants").delete().in("product_id", allProductIds);
      }

      const allImagesToInsert: Array<{ product_id: string; image_url: string; sort_order: number }> = [];
      const allVariantsToInsert: Array<{ product_id: string; color_name?: string | null; color_hex?: string | null; size?: string | null; stock_quantity: number; price_override?: number | null; sku?: string | null }> = [];

      for (const p of productsData) {
        const prodId = productIdsMap[p.sku];
        if (!prodId) continue;
        p.images.forEach((url, idx) => {
          allImagesToInsert.push({ product_id: prodId, image_url: url, sort_order: idx });
        });
        for (const v of p.variants) {
          allVariantsToInsert.push({ ...v, product_id: prodId });
        }
      }

      if (allImagesToInsert.length > 0) {
        const { error: imgInsErr } = await supabaseAdmin.from("product_images").insert(allImagesToInsert);
        if (imgInsErr) throw imgInsErr;
      }
      if (allVariantsToInsert.length > 0) {
        const { error: varInsErr } = await supabaseAdmin.from("product_variants").insert(allVariantsToInsert);
        if (varInsErr) throw varInsErr;
      }

      // 4. Müşteriler ve Siparişler (user_id: null, misafir müşteri modeliyle toplu ekleme)
      const customersData = [
        { email: "demo1@test.local", full_name: "Ahmet Demir", phone: "05321112233", city: "İstanbul", invoice_type: "individual" },
        { email: "demo2@test.local", full_name: "Ayşe Yılmaz", phone: "05332223344", city: "Ankara", invoice_type: "corporate", company_name: "Demo Teknoloji A.Ş.", tax_office: "Boğaziçi", tax_number: "1234567890" },
        { email: "demo3@test.local", full_name: "Mehmet Can", phone: "05343334455", city: "İzmir", invoice_type: "individual" },
        { email: "demo4@test.local", full_name: "Fatma Şahin", phone: "05354445566", city: "Bursa", invoice_type: "corporate", company_name: "Örnek Ticaret Ltd. Şti.", tax_office: "Marmara", tax_number: "9876543210" },
      ];

      const ordersConfig = [
        {
          order_number: "DEMO-SP-001",
          customer_email: "demo1@test.local",
          status: "pending",
          cargo_company: null,
          tracking_number: null,
          items: [{ sku: "DEMO-URN-001", qty: 1 }],
        },
        {
          order_number: "DEMO-SP-002",
          customer_email: "demo2@test.local",
          status: "processing",
          cargo_company: null,
          tracking_number: null,
          items: [{ sku: "DEMO-URN-002", qty: 2 }],
        },
        {
          order_number: "DEMO-SP-003",
          customer_email: "demo3@test.local",
          status: "shipped",
          cargo_company: "Standart Kargo",
          tracking_number: "TR987654321",
          items: [{ sku: "DEMO-URN-003", qty: 1 }],
        },
        {
          order_number: "DEMO-SP-004",
          customer_email: "demo4@test.local",
          status: "shipped",
          cargo_company: "Kendi Dağıtım Ekibimiz",
          tracking_number: "34 DEMO 004",
          items: [{ sku: "DEMO-URN-004", qty: 1 }],
        },
        {
          order_number: "DEMO-SP-005",
          customer_email: "demo1@test.local",
          status: "shipped",
          cargo_company: "Ambar ile Gönderim",
          tracking_number: "AMB-2026-001",
          items: [{ sku: "DEMO-URN-005", qty: 2 }],
        },
        {
          order_number: "DEMO-SP-006",
          customer_email: "demo2@test.local",
          status: "delivered",
          cargo_company: "Yurtiçi Kargo",
          tracking_number: "TR112233445",
          items: [{ sku: "DEMO-URN-006", qty: 1 }],
        },
      ];

      const demoOrderNumbers = ordersConfig.map((o) => o.order_number);
      // Tek sorguda mevcut demo siparişleri sil
      await supabaseAdmin.from("orders").delete().in("order_number", demoOrderNumbers);

      const ordersPayload = ordersConfig.map((oc) => {
        const custInfo = customersData.find((x) => x.email === oc.customer_email)!;
        let subtotal = 0;
        for (const it of oc.items) {
          const prod = productsData.find((p) => p.sku === it.sku)!;
          subtotal += prod.base_price * it.qty;
        }
        const shippingAmount = subtotal > 750 ? 0 : 49.90;
        const totalAmount = subtotal + shippingAmount;

        return {
          order_number: oc.order_number,
          user_id: null,
          customer_name: custInfo.full_name,
          customer_email: custInfo.email,
          customer_phone: custInfo.phone,
          shipping_address: `Örnek Mah. Demo Sok. No:${oc.order_number.slice(-1)} Kat:2`,
          city: custInfo.city,
          status: oc.status,
          subtotal,
          shipping_amount: shippingAmount,
          total_amount: totalAmount,
          payment_method: "credit_card",
          invoice_type: custInfo.invoice_type,
          company_name: custInfo.invoice_type === "corporate" ? (custInfo as any).company_name : null,
          tax_office: custInfo.invoice_type === "corporate" ? (custInfo as any).tax_office : null,
          tax_number: custInfo.invoice_type === "corporate" ? (custInfo as any).tax_number : null,
          cargo_company: oc.cargo_company,
          tracking_number: oc.tracking_number,
          note: `Demo test siparişi (${oc.order_number})`,
        };
      });

      const { data: insertedOrders, error: ordInsErr } = await supabaseAdmin
        .from("orders")
        .insert(ordersPayload)
        .select("id, order_number");
      if (ordInsErr) throw ordInsErr;

      const orderIdMap: Record<string, string> = {};
      for (const ord of insertedOrders ?? []) {
        orderIdMap[ord.order_number] = ord.id;
      }

      const allOrderItems: Array<{ order_id: string; product_id: string; title: string; unit_price: number; quantity: number; image_url?: string }> = [];
      for (const oc of ordersConfig) {
        const orderId = orderIdMap[oc.order_number];
        if (!orderId) continue;
        for (const it of oc.items) {
          const prod = productsData.find((p) => p.sku === it.sku)!;
          allOrderItems.push({
            order_id: orderId,
            product_id: productIdsMap[prod.sku],
            title: prod.title,
            unit_price: prod.base_price,
            quantity: it.qty,
            image_url: prod.images[0],
          });
        }
      }

      if (allOrderItems.length > 0) {
        const { error: itemsInsErr } = await supabaseAdmin.from("order_items").insert(allOrderItems);
        if (itemsInsErr) throw itemsInsErr;
      }

      return {
        ok: true,
        summary: {
          categories: categoriesData.length,
          products: productsData.length,
          customers: customersData.length,
          orders: ordersConfig.length,
        },
        message: "Örnek demo verileri başarıyla oluşturuldu ve yüklendi.",
      };
    } catch (err: any) {
      const msg = err?.message || String(err);
      const details = err?.details ? ` [Details: ${err.details}]` : "";
      const hint = err?.hint ? ` [Hint: ${err.hint}]` : "";
      const fullError = `${msg}${details}${hint}`;
      console.error("[seedDemoData error]:", fullError, err);
      return { ok: false, error: fullError };
    }
  });

export const clearDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { data: isAdmin } = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const demoOrderNumbers = ["DEMO-SP-001", "DEMO-SP-002", "DEMO-SP-003", "DEMO-SP-004", "DEMO-SP-005", "DEMO-SP-006"];
      const demoSkus = ["DEMO-URN-001", "DEMO-URN-002", "DEMO-URN-003", "DEMO-URN-004", "DEMO-URN-005", "DEMO-URN-006"];
      const demoSlugs = ["demo-elektronik", "demo-aksesuar"];

      const { error: delOrdErr } = await supabaseAdmin.from("orders").delete().in("order_number", demoOrderNumbers);
      if (delOrdErr) console.warn("[clearDemoData] orders delete error:", delOrdErr.message);

      const { error: delProdErr } = await supabaseAdmin.from("products").delete().in("sku", demoSkus);
      if (delProdErr) console.warn("[clearProdErr] products delete error:", delProdErr.message);

      const { error: delCatErr } = await supabaseAdmin.from("categories").delete().in("slug", demoSlugs);
      if (delCatErr) console.warn("[clearCatErr] categories delete error:", delCatErr.message);

      return {
        ok: true,
        deleted: {
          orders: demoOrderNumbers.length,
          products: demoSkus.length,
          categories: demoSlugs.length,
          customers: 4,
        },
        message: `Demo veriler (siparişler, ürünler, kategoriler) başarıyla temizlendi.`,
      };
    } catch (err: any) {
      const msg = err?.message || String(err);
      const details = err?.details ? ` [Details: ${err.details}]` : "";
      const hint = err?.hint ? ` [Hint: ${err.hint}]` : "";
      const fullError = `${msg}${details}${hint}`;
      console.error("[clearDemoData error]:", fullError, err);
      return { ok: false, error: fullError };
    }
  });
