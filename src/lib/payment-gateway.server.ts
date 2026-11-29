import { iyzicoAuth, paytrOid, paytrToken, toKurus, utf8B64, toB64 } from "@/lib/payments/signing";
import { missingCredentials } from "@/lib/payments/credentials";
import { getProviderCredentials } from "@/lib/payments/credentials.server";
import { iyzicoBase } from "@/lib/payments/finalize.server";
import { formatTRY } from "@/lib/format";

export type PaytrSessionResult = {
  provider: "paytr";
  token: string;
  iframeUrl: string;
};

export type PaytrLinkSessionResult = {
  provider: "paytr_link";
  paymentUrl: string;
};

export type IyzicoSessionResult = {
  provider: "iyzico";
  token: string;
  checkoutFormContent: string | null;
  paymentPageUrl: string;
};

export async function createPaytrIframeToken(orderId: string, origin: string, ip: string): Promise<PaytrSessionResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: o } = await supabaseAdmin.from("orders").select("*, order_items(title,unit_price,quantity)").eq("id", orderId).maybeSingle();
  if (!o || o.payment_method !== "card" || o.payment_status !== "pending") {
    throw new Error("Bu sipariş için PayTR ödemesi başlatılamaz");
  }
  const creds = await getProviderCredentials("paytr");
  if (missingCredentials("paytr", creds).length) {
    throw new Error("PayTR anahtarları tanımlı değil");
  }

  const oid = paytrOid(o.order_number);
  const basket = (o.order_items as { title: string; unit_price: number; quantity: number }[]).map((i) => [
    i.title,
    Number(i.unit_price).toFixed(2),
    i.quantity,
  ]);
  const total = Number(o.total_amount);
  const t = {
    merchantId: creds.merchantId,
    userIp: ip,
    merchantOid: oid,
    email: o.customer_email ?? "",
    paymentAmount: toKurus(total),
    userBasket: utf8B64(JSON.stringify(basket)),
    noInstallment: 0,
    maxInstallment: 0,
    currency: "TL",
    testMode: creds.isTestMode ? 1 : 0,
  };

  const form = new URLSearchParams({
    merchant_id: creds.merchantId,
    user_ip: ip,
    merchant_oid: oid,
    email: t.email,
    payment_amount: String(t.paymentAmount),
    paytr_token: await paytrToken(t, creds.merchantKey, creds.merchantSalt),
    user_basket: t.userBasket,
    debug_on: creds.isTestMode ? "1" : "0",
    no_installment: "0",
    max_installment: "0",
    non_3d: creds.is3dRequired ? "0" : "1",
    user_name: o.customer_name,
    user_address: o.shipping_address ?? "-",
    user_phone: o.customer_phone ?? "",
    merchant_ok_url: `${origin}/order-success?order_no=${encodeURIComponent(o.order_number)}`,
    merchant_fail_url: `${origin}/checkout?payment_error=true`,
    timeout_limit: "30",
    currency: "TL",
    test_mode: String(t.testMode),
    lang: "tr",
  });

  const res = await fetch("https://www.paytr.com/odeme/api/get-token", { method: "POST", body: form });
  const j = (await res.json()) as { status?: string; token?: string; reason?: string };
  if (j.status !== "success" || !j.token) {
    throw new Error(j.reason ? `PayTR iFrame API Hatası: ${j.reason}` : `PayTR iFrame API Hatası (HTTP ${res.status}): ${JSON.stringify(j).slice(0, 200)}`);
  }

  await supabaseAdmin.from("orders").update({ payment_token: oid }).eq("id", o.id);
  return {
    provider: "paytr",
    token: j.token,
    iframeUrl: `https://www.paytr.com/odeme/guvenli/${j.token}`,
  };
}

export async function createPaytrLink(orderId: string, origin: string): Promise<PaytrLinkSessionResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: o } = await supabaseAdmin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!o || o.payment_method !== "card" || o.payment_status !== "pending") {
    throw new Error("Bu sipariş için PayTR Link ödemesi başlatılamaz");
  }
  const creds = await getProviderCredentials("paytr");
  if (missingCredentials("paytr", creds).length) {
    throw new Error("PayTR anahtarları tanımlı değil");
  }

  const oid = paytrOid(o.order_number);
  const amount = Number(o.total_amount);
  const price = String(Math.round(amount * 100));

  const merchantId = creds.merchantId.trim();
  const merchantKey = creds.merchantKey.trim();
  const merchantSalt = creds.merchantSalt.trim();

  const expiryBase = new Date(Date.now() + 24 * 3600 * 1000);
  const expiryTurkey = new Date(expiryBase.getTime() + 3 * 3600 * 1000);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const expiryDate = `${expiryTurkey.getUTCFullYear()}-${pad2(expiryTurkey.getUTCMonth() + 1)}-${pad2(expiryTurkey.getUTCDate())} ${pad2(expiryTurkey.getUTCHours())}:${pad2(expiryTurkey.getUTCMinutes())}:${pad2(expiryTurkey.getUTCSeconds())}`;
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(expiryDate)) {
    throw new Error("PayTR odeme linki son kullanma tarihi gecersiz");
  }
  const name = `Siparis ${o.order_number}`;
  const currency = "TL";
  const maxInstallmentRaw = "0";
  const maxInstallment = String(Math.min(12, Math.max(1, Number(maxInstallmentRaw) || 1)));
  const lang = "tr";
  const callbackLink = `${origin}/api/payment/paytr/callback`;
  const callbackId = oid;

  if (!callbackLink || !callbackId) {
    throw new Error("PayTR odeme linki icin callback baglantisi ve callback_id eksik");
  }

  const customerEmail = String(o.customer_email || o.email || "").trim();
  const email = customerEmail.includes("@") ? customerEmail : "musteri@taskentgroup.com";

  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(merchantKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

  const sendPaymentLink = async (hashStrValue: string, includeGetQr: boolean) => {
    const signature = toB64(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(hashStrValue))));
    const params: Record<string, string> = {
      merchant_id: merchantId,
      name,
      price,
      currency,
      max_installment: maxInstallment,
      link_type: "collection",
      lang,
      email,
      expiry_date: expiryDate,
      callback_link: callbackLink,
      callback_id: callbackId,
      debug_on: "1",
      paytr_token: signature,
    };
    if (includeGetQr) params["get_qr"] = "0";
    const form = new URLSearchParams(params);
    const response = await fetch("https://www.paytr.com/odeme/api/link/create", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: form,
    });
    const rawText = await response.text();
    const data = JSON.parse(rawText) as { status?: string; link?: string; reason?: string; err_msg?: string };
    return { response, rawText, data };
  };

  const attemptA = await sendPaymentLink(`${merchantId}${name}${price}${currency}${maxInstallment}collection${lang}${email}${merchantSalt}`, false);
  let data = attemptA.data;
  let response = attemptA.response;
  let rawText = attemptA.rawText;
  if (data.status !== "success" || !data.link) {
    const errMsgA = attemptA.data?.err_msg || attemptA.data?.reason;
    if (String(errMsgA ?? "").includes("paytr_token")) {
      const attemptB = await sendPaymentLink(`${merchantId}${name}${price}${currency}${maxInstallment}collection${lang}0${merchantSalt}`, true);
      data = attemptB.data;
      response = attemptB.response;
      rawText = attemptB.rawText;
    }
  }
  if (data.status !== "success" || !data.link) {
    const errMsg = data?.err_msg || data?.reason;
    const errText = errMsg ? `PayTR Link API Hatası: ${errMsg}` : `PayTR Link API Hatası (HTTP ${response.status}): ${rawText.slice(0, 200)}`;
    throw new Error(errText);
  }

  await supabaseAdmin.from("orders").update({ payment_token: oid, payment_url: data.link }).eq("id", o.id);

  const { data: settings } = await supabaseAdmin.from("store_settings").select("theme_config").limit(1).maybeSingle();
  const theme = (settings?.theme_config ?? {}) as Record<string, unknown>;
  const wpProvider = (theme["whatsapp_provider"] as string) || "none";
  const sendLink = theme["whatsapp_send_payment_link"] === true;
  if (wpProvider !== "none" && sendLink && o.customer_phone) {
    const apiUrl = (theme["whatsapp_api_url"] as string) || "";
    const apiKey = (theme["whatsapp_api_key"] as string) || "";
    const instance = (theme["whatsapp_instance"] as string) || "default";
    const template = (theme["whatsapp_payment_template"] as string) || "Sayın {musteri_adi}, #{siparis_no} numaralı siparişiniz oluşturulmuştur. {tutar} tutarındaki ödemenizi aşağıdaki güvenli PayTR bağlantısından tamamlayabilirsiniz: {odeme_linki}";
    const message = template
      .replace("{musteri_adi}", o.customer_name || "Müşteri")
      .replace("{siparis_no}", o.order_number)
      .replace("{tutar}", formatTRY(amount))
      .replace("{odeme_linki}", data.link);
    const { sendWhatsAppMessage } = await import("@/lib/whatsapp.server");
    await sendWhatsAppMessage({ provider: wpProvider as any, apiUrl, apiKey, instance }, o.customer_phone, message);
  }

  return { provider: "paytr_link", paymentUrl: data.link };
}

export async function createIyzicoCheckoutForm(orderId: string, origin: string, ip: string): Promise<IyzicoSessionResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: o } = await supabaseAdmin.from("orders").select("*, order_items(title,unit_price,quantity)").eq("id", orderId).maybeSingle();
  if (!o || o.payment_method !== "card" || o.payment_status !== "pending") {
    throw new Error("Bu sipariş için iyzico ödemesi başlatılamaz");
  }
  const creds = await getProviderCredentials("iyzico");
  if (missingCredentials("iyzico", creds).length) {
    throw new Error("iyzico anahtarları tanımlı değil");
  }

  const test = creds.isTestMode;
  const total = Number(o.total_amount);
  const [first, ...rest] = o.customer_name.trim().split(/\s+/);
  const addr = { contactName: o.customer_name, city: o.city || "İstanbul", country: "Turkey", address: o.shipping_address || "-" };
  const price = total.toFixed(2);

  const body = JSON.stringify({
    locale: "tr",
    conversationId: o.order_number,
    price,
    paidPrice: price,
    currency: "TRY",
    basketId: o.id,
    paymentGroup: "PRODUCT",
    callbackUrl: `${origin}/api/public/payment/iyzico`,
    enabledInstallments: [1, 2, 3, 6, 9],
    buyer: {
      id: o.user_id ?? o.customer_email ?? o.id,
      name: first || "Müşteri",
      surname: rest.join(" ") || "-",
      gsmNumber: o.customer_phone ?? "",
      email: o.customer_email,
      identityNumber: "11111111111",
      registrationAddress: addr.address,
      ip,
      city: addr.city,
      country: "Turkey",
    },
    shippingAddress: addr,
    billingAddress: addr,
    basketItems: [{ id: o.order_number, name: `Sipariş ${o.order_number}`, category1: "Genel", itemType: "PHYSICAL", price }],
  });

  const path = "/payment/iyzipos/checkoutform/initialize/auth/ecom";
  const rnd = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const res = await fetch(iyzicoBase(test) + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: await iyzicoAuth(creds.merchantId, creds.merchantKey, path, body, rnd),
      "x-iyzi-rnd": rnd,
    },
    body,
  });

  const j = (await res.json()) as {
    status?: string;
    token?: string;
    paymentPageUrl?: string;
    checkoutFormContent?: string;
    errorMessage?: string;
  };
  if (j.status !== "success" || !j.token || (!j.paymentPageUrl && !j.checkoutFormContent)) {
    throw new Error(j.errorMessage || "iyzico checkout form açılamadı");
  }

  await supabaseAdmin.from("orders").update({ payment_token: j.token }).eq("id", o.id);
  return {
    provider: "iyzico",
    token: j.token,
    checkoutFormContent: j.checkoutFormContent ?? null,
    paymentPageUrl: j.paymentPageUrl ?? "",
  };
}
