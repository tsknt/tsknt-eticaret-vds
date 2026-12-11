import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createShipmentLabelForOrder,
  fetchBestLiveShippingRate,
  getShippingProviderStatusServer,
  testShippingConnectionServer,
} from "@/lib/shipping-provider.server";
import type {
  CreateShipmentLabelResult,
  LiveShippingRate,
  ShippingProviderStatus,
  TestShippingProviderResult,
} from "@/lib/shipping-provider";

const rateItemSchema = z.object({
  title: z.string().max(300).optional().default(""),
  sku: z.string().max(120).optional().default(""),
  quantity: z.number().min(0).max(10000).optional().default(1),
  desi: z.number().min(0).max(10000).optional().default(1),
  weight_kg: z.number().min(0).max(100000).optional().default(0.5),
});

const liveRatesSchema = z.object({
  items: z.array(rateItemSchema).max(200).optional().default([]),
  city: z.string().max(120).optional().default(""),
  district: z.string().max(160).optional().default(""),
  totalDesi: z.number().min(0).max(100000).optional().default(0),
  totalWeight: z.number().min(0).max(1000000).optional().default(0),
});

const preferredCarrierSchema = z.enum([
  "auto_cheapest",
  "yurtici",
  "aras",
  "dhl_ecommerce",
  "hepsijet",
  "kolaygelsin",
]);

const orderIdSchema = z.object({
  orderId: z.string().uuid(),
  preferredCarrier: preferredCarrierSchema.optional(),
});

/**
 * Storefront ve ödeme akışı için canlı kargo teklifi. Kimlik bilgisi ve
 * sağlayıcı uç noktası yalnızca sunucuda okunur. Sağlayıcı yoksa/yanıt
 * vermezse `null` döner; istemci mevcut desi tablosuna düşer.
 */
export const fetchLiveShippingRates = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => liveRatesSchema.parse(d))
  .handler(async ({ data }): Promise<LiveShippingRate | null> => {
    return fetchBestLiveShippingRate(data);
  });

/** Admin panelindeki durum rozeti için ortam/sağlayıcı özeti. */
export const getShippingProviderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ShippingProviderStatus> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");
    return getShippingProviderStatusServer();
  });

/** Admin panelindeki "Bağlantıyı Test Et" eylemi. */
export const testShippingConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TestShippingProviderResult> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");
    return testShippingConnectionServer();
  });

/** Admin-only: seçili sağlayıcıda gönderi oluşturur ve siparişe işler. */
export const createShipmentLabel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => orderIdSchema.parse(d))
  .handler(async ({ data, context }): Promise<CreateShipmentLabelResult> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");
    return createShipmentLabelForOrder(data.orderId, data.preferredCarrier);
  });
