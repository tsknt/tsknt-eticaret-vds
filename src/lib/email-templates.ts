function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function baseEmail({ title, preview, body, storeName, footer }: { title: string; preview: string; body: string; storeName: string; footer?: string }): string {
  const footerText = footer ?? `Bu e-posta ${escapeHtml(storeName)} tarafından gönderilmiştir.`;
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; padding: 0; background: #f5f5f5; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; }
    .wrapper { max-width: 600px; margin: 24px auto; background: #fff; border-radius: 8px; overflow: hidden; border: 1px solid #e5e5e5; }
    .header { background: #111; color: #fff; padding: 24px; text-align: center; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 600; }
    .content { padding: 28px; }
    .content h2 { margin-top: 0; font-size: 18px; }
    .content p { line-height: 1.6; margin: 12px 0; }
    .table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    .table th, .table td { text-align: left; padding: 10px; border-bottom: 1px solid #eee; }
    .table th { font-weight: 600; background: #fafafa; }
    .total { font-size: 18px; font-weight: 700; text-align: right; margin-top: 12px; }
    .button { display: inline-block; padding: 12px 24px; background: #111; color: #fff; text-decoration: none; border-radius: 4px; margin: 12px 0; }
    .footer { padding: 20px 28px; background: #fafafa; font-size: 12px; color: #666; text-align: center; }
    .muted { color: #666; }
    @media only screen and (max-width: 480px) {
      .content { padding: 18px; }
      .table th, .table td { padding: 8px; font-size: 14px; }
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>${escapeHtml(storeName)}</h1></div>
    <div class="content">
      <h2>${escapeHtml(title)}</h2>
      ${body}
    </div>
    <div class="footer">${footerText}</div>
  </div>
  <div style="display:none;font-size:1px;color:#fff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(preview)}</div>
</body>
</html>`;
}

export type OrderItem = { title: string; quantity: number; unit_price: number };

export function orderConfirmationCustomerEmail(input: {
  storeName: string;
  orderNumber: string;
  customerName: string;
  items: OrderItem[];
  total: number;
  shipping: number;
  subtotal: number;
  address: string;
  paymentMethod: string;
  trackOrderUrl?: string | null;
}): { subject: string; html: string } {
  const rows = input.items
    .map((it) => `<tr><td>${escapeHtml(it.title)}</td><td>${it.quantity}</td><td>${formatTRY(it.unit_price * it.quantity)}</td></tr>`)
    .join("");
  const body = `
    <p>Merhaba ${escapeHtml(input.customerName)},</p>
    <p>Siparişiniz başarıyla alındı. Sipariş numaranız <strong>#${escapeHtml(input.orderNumber)}</strong>.</p>
    <table class="table">
      <thead><tr><th>Ürün</th><th>Adet</th><th>Tutar</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="muted">Ara toplam: ${formatTRY(input.subtotal)}<br>Kargo: ${formatTRY(input.shipping)}</p>
    <p class="total">Toplam: ${formatTRY(input.total)}</p>
    <p><strong>Ödeme:</strong> ${escapeHtml(input.paymentMethod)}</p>
    <p><strong>Teslimat adresi:</strong><br>${escapeHtml(input.address).replace(/\n/g, "<br>")}</p>
    ${input.trackOrderUrl ? `<a class="button" href="${escapeHtml(input.trackOrderUrl)}">Siparişimi Takip Et</a>` : ""}
  `;
  return {
    subject: `Siparişiniz alındı — #${input.orderNumber}`,
    html: baseEmail({ title: "Siparişiniz Alındı", preview: `Sipariş #${input.orderNumber} alındı.`, body, storeName: input.storeName }),
  };
}

export function orderAlertAdminEmail(input: {
  storeName: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  items: OrderItem[];
  total: number;
  paymentMethod: string;
}): { subject: string; html: string } {
  const rows = input.items
    .map((it) => `<tr><td>${escapeHtml(it.title)}</td><td>${it.quantity}</td><td>${formatTRY(it.unit_price * it.quantity)}</td></tr>`)
    .join("");
  const body = `
    <p>Yeni bir sipariş alındı.</p>
    <p><strong>Sipariş:</strong> #${escapeHtml(input.orderNumber)}<br>
    <strong>Müşteri:</strong> ${escapeHtml(input.customerName)}<br>
    ${input.customerPhone ? `<strong>Telefon:</strong> ${escapeHtml(input.customerPhone)}<br>` : ""}
    ${input.customerEmail ? `<strong>E-posta:</strong> ${escapeHtml(input.customerEmail)}<br>` : ""}
    <strong>Ödeme:</strong> ${escapeHtml(input.paymentMethod)}</p>
    <table class="table">
      <thead><tr><th>Ürün</th><th>Adet</th><th>Tutar</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="total">Toplam: ${formatTRY(input.total)}</p>
  `;
  return {
    subject: `Yeni sipariş — #${input.orderNumber}`,
    html: baseEmail({ title: "Yeni Sipariş", preview: `Yeni sipariş #${input.orderNumber}.`, body, storeName: input.storeName }),
  };
}

export function shipmentNotificationEmail(input: {
  storeName: string;
  orderNumber: string;
  customerName: string;
  carrierName: string;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  barcodeUrl?: string | null;
  storeTrackOrderUrl?: string | null;
  deliveryNote?: string | null;
}): { subject: string; html: string } {
  const isOwnDelivery = input.carrierName?.toLowerCase().includes("kendi dağıtım") || input.carrierName?.toLowerCase().includes("kurye");
  const isAmbar = input.carrierName?.toLowerCase().includes("ambar");

  let detailsHtml = "";
  if (isOwnDelivery) {
    detailsHtml = `
      <p>Siparişiniz <strong>kendi dağıtım ekibimiz</strong> ile teslimata çıkarılmıştır.</p>
      ${input.trackingNumber ? `<p><strong>Araç Plakası:</strong> ${escapeHtml(input.trackingNumber)}</p>` : ""}
      ${input.trackingUrl && input.trackingUrl !== "#" ? `<p><strong>Not / Açıklama:</strong> ${escapeHtml(input.trackingUrl)}</p>` : ""}
      ${input.deliveryNote ? `<p><strong>Teslimat Notu:</strong> ${escapeHtml(input.deliveryNote)}</p>` : ""}
    `;
  } else if (isAmbar) {
    detailsHtml = `
      <p>Siparişiniz <strong>ambar nakliyesi</strong> ile gönderilmiştir.</p>
      <div style="background:#fafafa;padding:14px;border-radius:6px;margin:12px 0;border:1px solid #eee;">
        <p style="margin:4px 0;"><strong>Ambar / Firma:</strong> ${escapeHtml(input.carrierName)}</p>
        ${input.trackingNumber ? `<p style="margin:4px 0;"><strong>Fiş / İrsaliye No:</strong> ${escapeHtml(input.trackingNumber)}</p>` : ""}
        ${input.trackingUrl && input.trackingUrl !== "#" ? `<p style="margin:4px 0;"><strong>Araç / Detay:</strong> ${escapeHtml(input.trackingUrl)}</p>` : ""}
      </div>
    `;
  } else {
    detailsHtml = `
      <p><strong>#${escapeHtml(input.orderNumber)}</strong> numaralı siparişiniz <strong>${escapeHtml(input.carrierName)}</strong> ile kargoya verildi.</p>
      ${input.trackingNumber ? `<p><strong>Takip numarası:</strong> ${escapeHtml(input.trackingNumber)}</p>` : ""}
      ${input.trackingUrl ? `<a class="button" href="${escapeHtml(input.trackingUrl)}">Kargo Durumunu Takip Et</a>` : ""}
    `;
  }

  const body = `
    <p>Merhaba ${escapeHtml(input.customerName)},</p>
    ${detailsHtml}
    ${input.storeTrackOrderUrl ? `<p>Siparişinizin durumunu mağazamızdan takip edebilirsiniz: <a href="${escapeHtml(input.storeTrackOrderUrl)}">Sipariş Takip</a></p>` : ""}
    ${input.barcodeUrl ? `<p>Etiket PDF: <a href="${escapeHtml(input.barcodeUrl)}">Kargo etiketini görüntüle</a></p>` : ""}
  `;
  return {
    subject: `Siparişiniz kargoya verildi — #${input.orderNumber}`,
    html: baseEmail({ title: "Sipariş Gönderim Bilgisi", preview: `Sipariş #${input.orderNumber} gönderim bilgisi.`, body, storeName: input.storeName }),
  };
}

export type CartItem = { title: string; price: number; quantity: number; url: string; image?: string | null | undefined };

export function abandonedCartReminderEmail(input: {
  storeName: string;
  customerName?: string | null | undefined;
  items: CartItem[];
  unsubscribeUrl: string;
  checkoutUrl?: string | null | undefined;
}): { subject: string; html: string } {
  const rows = input.items
    .map((it) => `
      <tr>
        <td><a href="${escapeHtml(it.url)}" style="color:#111;text-decoration:none;">${escapeHtml(it.title)}</a></td>
        <td>${it.quantity}</td>
        <td>${formatTRY(it.price * it.quantity)}</td>
      </tr>
    `)
    .join("");
  const body = `
    <p>${input.customerName ? `Merhaba ${escapeHtml(input.customerName)},` : "Merhaba,"}</p>
    <p>Sepetinizde ürünler bıraktınız. Stoklar hızla tükeniyor, siparişinizi tamamlamak için acele edin.</p>
    <table class="table">
      <thead><tr><th>Ürün</th><th>Adet</th><th>Tutar</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${input.checkoutUrl ? `<a class="button" href="${escapeHtml(input.checkoutUrl)}">Siparişi Tamamla</a>` : ""}
    <p class="muted" style="font-size:12px;">Bu hatırlatma e-postasını almak istemiyorsanız <a href="${escapeHtml(input.unsubscribeUrl)}">abonelikten çıkabilirsiniz</a>.</p>
  `;
  return {
    subject: "Sepetinizde ürünler bıraktınız",
    html: baseEmail({
      title: "Sepetinizi Tamamlayın",
      preview: "Sepetinizdeki ürünleri unutmayın.",
      body,
      storeName: input.storeName,
      footer: `Bu e-posta ${escapeHtml(input.storeName)} tarafından gönderilmiştir. Abonelikten çıkmak için <a href="${escapeHtml(input.unsubscribeUrl)}">tıklayın</a>.`,
    }),
  };
}

export function formatTRY(n: number): string {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);
}

export const EMAIL_TEMPLATES_CONFIG_KEY = "email_templates";

export const EMAIL_TEMPLATE_KEYS = [
  "order_confirmed",
  "order_shipped",
  "order_cancelled",
  "order_delivered",
] as const;

export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];

export type EmailTemplateRecord = { enabled: boolean; subject: string; html: string };

export type EmailTemplates = Record<EmailTemplateKey, EmailTemplateRecord>;

export type EmailTemplateValues = {
  customer_name: string;
  order_number: string;
  order_total: string;
  items_table: string;
  cargo_company: string;
  tracking_number: string;
  tracking_url: string;
  store_name: string;
  subtotal: string;
  shipping: string;
  payment_method: string;
  address: string;
  barcode_url: string;
  store_track_order_url: string;
  cancel_reason: string;
};

export const EMAIL_TEMPLATE_LABELS: Record<EmailTemplateKey, string> = {
  order_confirmed: "Sipariş Alındı",
  order_shipped: "Kargoya Verildi",
  order_cancelled: "İptal Edildi",
  order_delivered: "Teslim Edildi",
};

export const EMAIL_TEMPLATE_VARIABLES: { key: keyof EmailTemplateValues; label: string }[] = [
  { key: "customer_name", label: "Müşteri adı" },
  { key: "order_number", label: "Sipariş numarası" },
  { key: "order_total", label: "Sipariş toplamı" },
  { key: "items_table", label: "Ürün tablosu" },
  { key: "cargo_company", label: "Kargo firması" },
  { key: "tracking_number", label: "Takip numarası" },
  { key: "tracking_url", label: "Kargo takip linki" },
  { key: "store_name", label: "Mağaza adı" },
  { key: "subtotal", label: "Ara toplam" },
  { key: "shipping", label: "Kargo ücreti" },
  { key: "payment_method", label: "Ödeme yöntemi" },
  { key: "address", label: "Teslimat adresi" },
  { key: "barcode_url", label: "Kargo etiketi linki" },
  { key: "store_track_order_url", label: "Sipariş takip linki" },
  { key: "cancel_reason", label: "İptal nedeni" },
];

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export const DEFAULT_EMAIL_TEMPLATES: EmailTemplates = {
  order_confirmed: {
    enabled: true,
    subject: "Siparişiniz alındı — #{{order_number}}",
    html: baseEmail({
      title: "Siparişiniz Alındı",
      preview: "Sipariş #{{order_number}} alındı.",
      storeName: "{{store_name}}",
      body: `
    <p>Merhaba {{customer_name}},</p>
    <p>Siparişiniz başarıyla alındı. Sipariş numaranız <strong>#{{order_number}}</strong>.</p>
    {{items_table}}
    <p class="muted">Ara toplam: {{subtotal}}<br>Kargo: {{shipping}}</p>
    <p class="total">Toplam: {{order_total}}</p>
    <p><strong>Ödeme:</strong> {{payment_method}}</p>
    <p><strong>Teslimat adresi:</strong><br>{{address}}</p>
    <a class="button" href="{{tracking_url}}">Siparişimi Takip Et</a>
  `,
    }),
  },
  order_shipped: {
    enabled: true,
    subject: "Siparişiniz kargoya verildi — #{{order_number}}",
    html: baseEmail({
      title: "Siparişiniz Kargoya Verildi",
      preview: "Sipariş #{{order_number}} kargoya verildi.",
      storeName: "{{store_name}}",
      body: `
    <p>Merhaba {{customer_name}},</p>
    <p><strong>#{{order_number}}</strong> numaralı siparişiniz <strong>{{cargo_company}}</strong> ile kargoya verildi.</p>
    <p><strong>Takip numarası:</strong> {{tracking_number}}</p>
    <a class="button" href="{{tracking_url}}">Kargo Durumunu Takip Et</a>
    <p>Siparişinizin tüm durumunu mağazamızdan takip edebilirsiniz: <a href="{{store_track_order_url}}">Sipariş Takip</a></p>
  `,
    }),
  },
  order_cancelled: {
    enabled: true,
    subject: "Siparişiniz iptal edildi — #{{order_number}}",
    html: baseEmail({
      title: "Siparişiniz İptal Edildi",
      preview: "Sipariş #{{order_number}} iptal edildi.",
      storeName: "{{store_name}}",
      body: `
    <p>Merhaba {{customer_name}},</p>
    <p><strong>#{{order_number}}</strong> numaralı siparişiniz iptal edildi.</p>
    <p>Ödemeniz iade edilmişse bankanıza yansıması birkaç iş günü sürebilir. Siparişinizin durumunu aşağıdan görüntüleyebilirsiniz.</p>
    <a class="button" href="{{store_track_order_url}}">Siparişimi Görüntüle</a>
  `,
    }),
  },
  order_delivered: {
    enabled: true,
    subject: "Siparişiniz teslim edildi — #{{order_number}}",
    html: baseEmail({
      title: "Siparişiniz Teslim Edildi",
      preview: "Sipariş #{{order_number}} teslim edildi.",
      storeName: "{{store_name}}",
      body: `
    <p>Merhaba {{customer_name}},</p>
    <p><strong>#{{order_number}}</strong> numaralı siparişiniz teslim edildi. Bizi tercih ettiğiniz için teşekkür ederiz!</p>
    <p>Geri bildiriminiz bizim için çok değerli. Sipariş detaylarınızı aşağıdan görüntüleyebilirsiniz.</p>
    <a class="button" href="{{store_track_order_url}}">Siparişimi Görüntüle</a>
  `,
    }),
  },
};

export function normalizeEmailTemplates(raw: unknown): EmailTemplates {
  const stored = asRecord(asRecord(raw)[EMAIL_TEMPLATES_CONFIG_KEY]);
  const result = {} as EmailTemplates;
  for (const key of EMAIL_TEMPLATE_KEYS) {
    const value = asRecord(stored[key]);
    const fallback = DEFAULT_EMAIL_TEMPLATES[key];
    result[key] = {
      enabled: typeof value["enabled"] === "boolean" ? value["enabled"] : fallback.enabled,
      subject: typeof value["subject"] === "string" ? value["subject"] : fallback.subject,
      html: typeof value["html"] === "string" ? value["html"] : fallback.html,
    };
  }
  return result;
}

export function renderEmailTemplate(
  template: Pick<EmailTemplateRecord, "subject" | "html">,
  values: Partial<EmailTemplateValues>,
): { subject: string; html: string } {
  const resolve = (text: string) =>
    text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_match, name: string) => {
      const key = name.toLowerCase() as keyof EmailTemplateValues;
      return values[key] ?? "";
    });
  return { subject: resolve(template.subject), html: resolve(template.html) };
}

export function itemsTable(items: OrderItem[]): string {
  const rows = items
    .map((it) => `<tr><td>${escapeHtml(it.title)}</td><td>${it.quantity}</td><td>${formatTRY(it.unit_price * it.quantity)}</td></tr>`)
    .join("");
  return `<table class="table"><thead><tr><th>Ürün</th><th>Adet</th><th>Tutar</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function sampleTemplateValues(storeName = "Mağaza"): EmailTemplateValues {
  return {
    customer_name: "Ahmet Yılmaz",
    order_number: "SP-TEST-001",
    order_total: formatTRY(1250),
    items_table: itemsTable([{ title: "Örnek Ürün", quantity: 2, unit_price: 500 }]),
    cargo_company: "Yurtiçi Kargo",
    tracking_number: "123456789012",
    tracking_url: "https://example.com/kargo-takip?no=123456789012",
    store_name: storeName,
    subtotal: formatTRY(1000),
    shipping: formatTRY(250),
    payment_method: "Kredi Kartı",
    address: "Örnek Mah. Örnek Cad. No: 1<br>İstanbul",
    barcode_url: "https://example.com/kargo-etiketi.pdf",
    store_track_order_url: "https://example.com/siparis-takip?order=SP-TEST-001",
    cancel_reason: "Müşteri talebi",
  };
}

export function splitEmailHtml(html: string): { head: string; body: string } {
  const match = /<body([^>]*)>([\s\S]*?)<\/body>/i.exec(html);
  if (!match) return { head: "", body: html };
  return {
    head: `${html.slice(0, match.index)}<body${match[1] ?? ""}>`,
    body: match[2] ?? "",
  };
}

export function joinEmailHtml(head: string, body: string): string {
  return head ? `${head}${body}</body></html>` : body;
}
