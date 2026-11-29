import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  acceptShipmentOffer,
  dispatchGeliverShipment,
  fetchOffersForShipment,
  getGeliverConfig,
  normalizeGeliverPhone,
  providerDisplayName as providerDisplayNameOf,
  resolveGeliverAddress,
  selectCheapestOffer,
  type GeliverConfig,
  type GeliverOffer,
  type GeliverParcel,
} from "@/lib/geliver.server";

const geliverSettingsSchema = z.object({
  apiToken: z.string().max(1000).optional().default(""),
  senderAddressId: z.string().max(500).optional().default(""),
  strategy: z.enum(["cheapest", "specific", "manual"]).optional().default("cheapest"),
  specificCarrier: z.string().max(200).optional().default(""),
});

export type GeliverSettingsInput = z.infer<typeof geliverSettingsSchema>;

export type SaveGeliverSettingsResult = {
  ok: true;
  apiToken: string | null;
  senderAddressId: string | null;
  strategy: "cheapest" | "specific" | "manual";
  specificCarrier: string | null;
};

/**
 * Admin-only: persists Geliver secrets with the service role so they are written
 * even when the client session cannot update the sensitive columns directly.
 */
export const saveGeliverSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => geliverSettingsSchema.parse(d))
  .handler(async ({ data, context }): Promise<SaveGeliverSettingsResult> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için yönetici yetkisi gerekli");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const apiToken = data.apiToken.trim() || null;
    const senderAddressId = data.senderAddressId.trim() || null;
    const specificCarrier =
      data.strategy === "specific" ? data.specificCarrier.trim() || null : null;

    const payload = {
      geliver_api_token: apiToken,
      geliver_sender_address_id: senderAddressId,
      geliver_strategy: data.strategy,
      geliver_specific_carrier: specificCarrier,
    };

    const { data: existing, error: readError } = await supabaseAdmin
      .from("store_settings")
      .select("id")
      .limit(1)
      .maybeSingle();
    if (readError) throw readError;

    if (existing?.id) {
      const { error } = await supabaseAdmin
        .from("store_settings")
        .update(payload)
        .eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabaseAdmin.from("store_settings").insert(payload);
      if (error) throw error;
    }

    return {
      ok: true,
      apiToken,
      senderAddressId,
      strategy: data.strategy,
      specificCarrier,
    };
  });

const inputSchema = z.object({ orderId: z.string().uuid() });

export type CreateGeliverShipmentResult =
  | {
      ok: true;
      carrierName: string;
      trackingNumber: string;
      barcodeUrl: string;
      price: number;
      currency: string;
    }
  | { ok: false; error: string };

/** Admin-only server action: creates a Geliver shipment for an order and persists the label. */
export const createGeliverShipmentForOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data }): Promise<CreateGeliverShipmentResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const config = await getGeliverConfig();
    if (!config) return { ok: false, error: "Geliver entegrasyonu ayarlanmamış" };
    if (config.strategy === "manual")
      return { ok: false, error: "Manuel strateji ile otomatik barkod oluşturulamaz" };

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select(
        "id, order_number, status, customer_name, customer_email, customer_phone, shipping_address, city, total_amount, invoice_type, company_name, tax_office, tax_number",
      )
      .eq("id", data.orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return { ok: false, error: "Sipariş bulunamadı" };
    if (order.status === "cancelled" || order.status === "refunded") {
      return { ok: false, error: "İptal veya iade edilmiş siparişe kargo barkodu oluşturulamaz" };
    }

    const { data: carriers, error: carriersError } = await supabaseAdmin
      .from("shipping_carriers")
      .select("code, name")
      .eq("is_active", true);
    if (carriersError) throw carriersError;

    const resolvedAddress = resolveGeliverAddress(order.city, order.shipping_address);
    if (!resolvedAddress) {
      return {
        ok: false,
        error: `Siparişin il bilgisi tanınamadı (${order.city ?? "boş"}). Geliver için il adı veya plaka kodu gerekli.`,
      };
    }

    const email = order.customer_email?.trim() || config.contactEmail?.trim() || "";
    if (!email) {
      return {
        ok: false,
        error:
          "Geliver gönderisi için alıcı e-posta adresi gerekli (siparişte veya mağaza iletişim e-postasında tanımlı değil).",
      };
    }

    const parcels: GeliverParcel[] = [
      {
        weightKg: 1,
        description: `Sipariş ${order.order_number}`,
      },
    ];

    const result = await dispatchGeliverShipment(config, {
      orderReference: order.order_number,
      recipient: {
        name: order.customer_name,
        phone,
        address: order.shipping_address ?? "",
        city: resolvedAddress.cityName,
        district: resolvedAddress.districtName,
        cityCode: resolvedAddress.cityCode,
        email,
        taxNumber: order.tax_number?.trim() || "11111111111",
        taxOffice:
          order.invoice_type === "corporate" ? order.tax_office?.trim() || undefined : undefined,
      },
      parcels,
      contentValue: Number(order.total_amount),
      activeCarriers: carriers ?? undefined,
    });

    if (!result.ok) return result;

    const { error: updateError } = await supabaseAdmin
      .from("orders")
      .update({
        cargo_company: result.carrierName,
        tracking_number: result.trackingNumber,
        barcode_url: result.barcodeUrl,
        status: "shipped",
      })
      .eq("id", order.id);
    if (updateError) throw updateError;

    try {
      const { notifyShipment } = await import("@/lib/order-emails.server");
      await notifyShipment(order.id);
    } catch (emailError) {
      console.error(
        "[email] shipment notification dispatch failed:",
        emailError instanceof Error ? emailError.message : String(emailError),
      );
    }

    return result;
  });

type GeliverOrderRow = {
  id: string;
  order_number: string;
  status: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  shipping_address: string | null;
  city: string | null;
  total_amount: number;
  invoice_type: string | null;
  company_name: string | null;
  tax_office: string | null;
  tax_number: string | null;
};

/** Admin yetkisi + Geliver yapılandırması + sipariş ortak doğrulaması. */
async function loadGeliverOrderContext(orderId: string): Promise<
  | {
      ok: true;
      supabaseAdmin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
      config: GeliverConfig;
      order: GeliverOrderRow;
      email: string;
      phone: string;
      parcels: GeliverParcel[];
    }
  | { ok: false; error: string }
> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const config = await getGeliverConfig();
  if (!config) return { ok: false, error: "Geliver entegrasyonu ayarlanmamış" };

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select(
      "id, order_number, status, customer_name, customer_email, customer_phone, shipping_address, city, total_amount, invoice_type, company_name, tax_office, tax_number",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) return { ok: false, error: "Sipariş bulunamadı" };
  if (order.status === "cancelled" || order.status === "refunded") {
    return { ok: false, error: "İptal veya iade edilmiş sipariş için kargo işlemi yapılamaz" };
  }

  const email = order.customer_email?.trim() || config.contactEmail?.trim() || "";
  if (!email) {
    return {
      ok: false,
      error:
        "Geliver gönderisi için alıcı e-posta adresi gerekli (siparişte veya mağaza iletişim e-postasında tanımlı değil).",
    };
  }

  const phone = normalizeGeliverPhone(order.customer_phone ?? "");
  if (!phone) {
    return {
      ok: false,
      error:
        "Geliver gönderisi için alıcı telefon numarası gerekli (siparişte telefon bulunamadı).",
    };
  }

  return {
    ok: true,
    supabaseAdmin,
    config,
    order,
    email,
    phone,
    parcels: [{ weightKg: 1, description: `Sipariş ${order.order_number}` }],
  };
}

export type GeliverOfferItem = {
  offerId: string;
  carrierCode: string;
  carrierName: string;
  serviceName: string;
  price: number;
  currency: string;
  estimatedDelivery: string | null;
  isCheapest: boolean;
};

export type FetchGeliverOffersResult =
  | { ok: true; offers: GeliverOfferItem[]; cheapestOfferId: string }
  | { ok: false; error: string };

/** Admin-only: creates the Geliver shipment and lists carrier offers without buying a label. */
export const fetchGeliverOffers = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data }): Promise<FetchGeliverOffersResult> => {
    const ctx = await loadGeliverOrderContext(data.orderId);
    if (!ctx.ok) return ctx;

    const resolvedAddress = resolveGeliverAddress(ctx.order.city, ctx.order.shipping_address);
    if (!resolvedAddress) {
      return {
        ok: false,
        error: `Siparişin il bilgisi tanınamadı (${ctx.order.city ?? "boş"}). Geliver için il adı veya plaka kodu gerekli.`,
      };
    }

    const result = await fetchOffersForShipment(ctx.config, {
      orderReference: ctx.order.order_number,
      recipient: {
        name: ctx.order.customer_name,
        phone: ctx.phone,
        address: ctx.order.shipping_address ?? "",
        city: resolvedAddress.cityName,
        district: resolvedAddress.districtName,
        cityCode: resolvedAddress.cityCode,
        email: ctx.email,
        taxNumber: ctx.order.tax_number?.trim() || "11111111111",
        taxOffice:
          ctx.order.invoice_type === "corporate"
            ? ctx.order.tax_office?.trim() || undefined
            : undefined,
      },
      parcels: ctx.parcels,
      contentValue: Number(ctx.order.total_amount),
    });
    if (!result.ok) return result;

    const cheapest = selectCheapestOffer(result.offers);
    const toItem = (o: GeliverOffer): GeliverOfferItem => ({
      offerId: o.id,
      carrierCode: o.providerCode,
      carrierName: providerDisplayNameOf(o.providerCode),
      serviceName: o.providerServiceCode,
      price: o.totalAmount,
      currency: o.currency,
      estimatedDelivery: o.estimatedDelivery ?? null,
      isCheapest: cheapest?.id === o.id,
    });
    return {
      ok: true,
      offers: [...result.offers].sort((a, b) => a.totalAmount - b.totalAmount).map(toItem),
      cheapestOfferId: cheapest?.id ?? "",
    };
  });

const acceptInputSchema = z.object({ orderId: z.string().uuid(), offerId: z.string().min(1) });

export type AcceptGeliverOfferResult =
  | {
      ok: true;
      carrierName: string;
      trackingNumber: string;
      barcodeUrl: string;
      trackingUrl: string | null;
      price: number;
      currency: string;
    }
  | { ok: false; error: string };

/** Admin-only: buys the label for the admin-picked Geliver offer and persists it on the order. */
export const acceptGeliverOffer = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => acceptInputSchema.parse(d))
  .handler(async ({ data }): Promise<AcceptGeliverOfferResult> => {
    const ctx = await loadGeliverOrderContext(data.orderId);
    if (!ctx.ok) return ctx;

    const result = await acceptShipmentOffer(ctx.config, data.offerId);
    if (!result.ok) return result;

    const { trackingUrl } = await import("@/lib/shipping");
    const track = trackingUrl(result.carrierName, result.trackingNumber);

    const { error: updateError } = await ctx.supabaseAdmin
      .from("orders")
      .update({
        cargo_company: result.carrierName,
        tracking_number: result.trackingNumber,
        barcode_url: result.barcodeUrl,
        status: "shipped",
      })
      .eq("id", ctx.order.id);
    if (updateError) throw updateError;

    try {
      const { notifyShipment } = await import("@/lib/order-emails.server");
      await notifyShipment(ctx.order.id);
    } catch (emailError) {
      console.error(
        "[email] shipment notification dispatch failed:",
        emailError instanceof Error ? emailError.message : String(emailError),
      );
    }

    return { ...result, trackingUrl: track };
  });
