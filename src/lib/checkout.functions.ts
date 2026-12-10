import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { digitsOnly, invoiceValidationError, type InvoiceType } from "@/lib/invoice";

const customerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  email: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  address: z.string().trim().min(1).max(500),
  note: z.string().trim().max(500).optional().default(""),
  payment_method: z.string().trim().min(1).max(40),
  coupon_code: z.string().trim().max(80).optional().default(""),
  legal_consent: z.literal("true"),
  cart_session_id: z.string().trim().max(80).optional().default(""),
  invoice_type: z.enum(["individual", "corporate"]),
  company_name: z.string().trim().max(160).optional().default(""),
  tax_office: z.string().trim().max(120).optional().default(""),
  tax_number: z.string().trim().max(32).optional().default(""),
  // Shipping calculation details (JSON stringified)
  shipping_info: z.string().optional(),
});

const itemSchema = z
  .object({
    product_id: z.string().uuid().optional(),
    variant_id: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(10000),
  })
  .passthrough();

const placeOrderSchema = z.object({
  customer: customerSchema,
  items: z.array(itemSchema).min(1).max(50),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export type PlaceOrderResult = {
  order_id: string;
  order_number: string;
  total: number;
  campaign_discount?: number;
  coupon_discount?: number;
};

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

type ParsedShippingInfo = {
  shipping_cost: number;
  total_desi: number;
};

/** Istemciden gelen dinamik kargo bilgisini güvenli biçimde çözer. */
function parseShippingInfo(raw?: string): ParsedShippingInfo | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const shipping = Number(parsed["shipping_cost"]);
    const desi = Number(parsed["total_desi"]);
    if (!Number.isFinite(shipping) || shipping < 0 || shipping > 100_000) return null;
    return {
      shipping_cost: Math.round(shipping * 100) / 100,
      total_desi: Number.isFinite(desi) && desi >= 0 ? desi : 0,
    };
  } catch {
    return null;
  }
}

/** Adds the anon apikey header while keeping the caller's bearer token when present. */
function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return globalThis.fetch(input, { ...init, headers });
  };
}

/**
 * Places an order through the `place_order` RPC with server-side invoice
 * validation. The RPC derives `user_id` from `auth.uid()`, so guests (and
 * expired sessions) naturally store `NULL` instead of an invalid UUID.
 */
export const placeOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => placeOrderSchema.parse(d))
  .handler(async ({ data }): Promise<PlaceOrderResult> => {
    const SUPABASE_URL = process.env["SUPABASE_URL"];
    const SUPABASE_PUBLISHABLE_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      throw new Error("Supabase bağlantı bilgileri sunucuda tanımlı değil");
    }

    const invoiceType = data.customer.invoice_type as InvoiceType;
    const taxNumber = digitsOnly(data.customer.tax_number);
    const invoiceError = invoiceValidationError({
      invoiceType,
      companyName: data.customer.company_name,
      taxOffice: data.customer.tax_office,
      taxNumber,
    });
    if (invoiceError) throw new Error(invoiceError);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const request = getRequest();
    const authHeader = request?.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    let validToken = "";
    if (token) {
      const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
      if (!userError && userData.user) {
        validToken = token;
        // orders.user_id references profiles(id); create the profile if the
        // auth trigger did not run so the order insert cannot violate the FK.
        const { error: profileError } = await supabaseAdmin
          .from("profiles")
          .upsert({ id: userData.user.id }, { onConflict: "id", ignoreDuplicates: true });
        if (profileError) {
          console.error("[checkout] profile ensure failed:", profileError.message);
        }
      }
    }

    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: {
        fetch: createSupabaseFetch(SUPABASE_PUBLISHABLE_KEY),
        ...(validToken ? { headers: { Authorization: `Bearer ${validToken}` } } : {}),
      },
      auth: {
        storage: undefined,
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: result, error } = await supabase.rpc("place_order", {
      _customer: {
        name: data.customer.name,
        phone: data.customer.phone,
        email: data.customer.email,
        city: data.customer.city,
        address: data.customer.address,
        note: data.customer.note,
        payment_method: data.customer.payment_method,
        coupon_code: data.customer.coupon_code,
        legal_consent: data.customer.legal_consent,
        cart_session_id: data.customer.cart_session_id,
        invoice_type: invoiceType,
        company_name: invoiceType === "corporate" ? data.customer.company_name : "",
        tax_office: invoiceType === "corporate" ? data.customer.tax_office : "",
        tax_number: taxNumber,
        shipping_info: data.customer.shipping_info ?? null,
      },
      _items: data.items as unknown as Json,
    });
    if (error) throw new Error(error.message);

    const placed = result as PlaceOrderResult;

    // Dinamik kargo (desi tabanlı) tutarını siparişe yansıt. RPC'nin sabit
    // hesapladığı shipping_amount/total_amount, hesaplanan ücretle güncellenir.
    const shippingInfo = parseShippingInfo(data.customer.shipping_info);
    if (shippingInfo) {
      try {
        const { data: orderRow, error: readError } = await supabaseAdmin
          .from("orders")
          .select("subtotal, discount_amount, campaign_discount")
          .eq("id", placed.order_id)
          .single();
        if (readError) throw readError;
        const subtotal = Number(orderRow?.subtotal ?? 0);
        const couponDiscount = Number(orderRow?.discount_amount ?? 0);
        const campaignDiscount = Number(orderRow?.campaign_discount ?? 0);
        const total = Math.max(
          0,
          Math.round((subtotal - campaignDiscount - couponDiscount + shippingInfo.shipping_cost) * 100) / 100,
        );
        const { error: updateError } = await supabaseAdmin
          .from("orders")
          .update({ shipping_amount: shippingInfo.shipping_cost, total_amount: total })
          .eq("id", placed.order_id);
        if (updateError) throw updateError;
        placed.total = total;
      } catch (shippingError) {
        console.error(
          "[checkout] dinamik kargo siparişe yazılamadı:",
          shippingError instanceof Error ? shippingError.message : String(shippingError),
        );
      }
    }

    try {
      const { notifyOrderPlaced, notifyOrderAlertAdmin } = await import("@/lib/order-emails.server");
      await notifyOrderPlaced({ orderId: placed.order_id });
      await notifyOrderAlertAdmin(placed.order_id);
    } catch (emailError) {
      console.error(
        "[email] order confirmation dispatch failed:",
        emailError instanceof Error ? emailError.message : String(emailError),
      );
    }
    return placed;
  });
