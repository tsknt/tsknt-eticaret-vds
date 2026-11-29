export type AnalyticsProduct = {
  id: string;
  name: string;
  category?: string | null | undefined;
  price: number;
  currency?: string | undefined;
  quantity?: number | undefined;
};

export type AnalyticsCartItem = AnalyticsProduct & { quantity: number };

export type AnalyticsPurchase = {
  transactionId: string;
  value: number;
  currency: string;
  tax?: number | undefined;
  shipping?: number | undefined;
  items: AnalyticsCartItem[];
  customer?: {
    email?: string | null | undefined;
    phone?: string | null | undefined;
    firstName?: string | null | undefined;
    lastName?: string | null | undefined;
    city?: string | null | undefined;
    country?: string | undefined;
  } | null | undefined;
};

/** Generates a stable, unique event id from event name, transaction id and a random part. */
export function generateEventId(eventName: string, identifier?: string): string {
  const random = Math.floor(Math.random() * 1_000_000)
    .toString(36)
    .padStart(4, "0");
  return `${eventName}.${identifier ?? "anon"}.${random}`;
}

/** SHA-256 hashes a string, returns hex. Empty strings are returned as empty. */
export async function sha256Hex(value: string): Promise<string> {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(trimmed));
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function pushGtag(...args: unknown[]) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = window.gtag ?? function gtag() { window.dataLayer!.push(arguments); };
  window.gtag(...args);
}

function pushFbq(...args: unknown[]) {
  if (typeof window === "undefined" || !window.fbq) return;
  window.fbq(...args);
}

function toGa4Item(item: AnalyticsCartItem) {
  return {
    item_id: item.id,
    item_name: item.name,
    item_category: item.category ?? undefined,
    price: item.price,
    quantity: item.quantity,
  };
}

function toMetaContentIds(items: ReadonlyArray<AnalyticsCartItem>): string[] {
  return items.map((i) => i.id);
}

function toMetaContentNames(items: ReadonlyArray<AnalyticsCartItem>): string[] {
  return items.map((i) => i.name);
}

function toMetaContentType(items: ReadonlyArray<AnalyticsCartItem>): string {
  return items.length > 1 ? "product_group" : "product";
}

/** Tracks a product detail view. */
export function trackViewItem(item: AnalyticsProduct) {
  const params = { currency: item.currency ?? "TRY", value: item.price, items: [toGa4Item({ ...item, quantity: 1 })] };
  pushGtag("event", "view_item", params);
  pushFbq("track", "ViewContent", {
    content_ids: [item.id],
    content_name: item.name,
    content_type: "product",
    value: item.price,
    currency: item.currency ?? "TRY",
  });
}

/** Tracks an add to cart event. */
export function trackAddToCart(item: AnalyticsProduct, quantity = 1) {
  const line = { ...item, quantity };
  const params = { currency: item.currency ?? "TRY", value: item.price * quantity, items: [toGa4Item(line)] };
  pushGtag("event", "add_to_cart", params);
  pushFbq("track", "AddToCart", {
    content_ids: [item.id],
    content_name: item.name,
    content_type: "product",
    value: item.price * quantity,
    currency: item.currency ?? "TRY",
    num_items: quantity,
  });
}

/** Tracks checkout start. */
export function trackBeginCheckout(items: ReadonlyArray<AnalyticsCartItem>, value: number, currency = "TRY") {
  const params = { currency, value, items: items.map(toGa4Item) };
  pushGtag("event", "begin_checkout", params);
  pushFbq("track", "InitiateCheckout", {
    content_ids: toMetaContentIds(items),
    content_name: toMetaContentNames(items).join(", "),
    content_type: toMetaContentType(items),
    value,
    currency,
    num_items: items.reduce((sum, i) => sum + i.quantity, 0),
  });
}

/** Tracks a completed purchase with a unique event_id for browser/server deduplication. */
export function trackPurchase(purchase: AnalyticsPurchase, eventId?: string): string {
  const id = eventId ?? generateEventId("purchase", purchase.transactionId);
  const params = {
    transaction_id: purchase.transactionId,
    value: purchase.value,
    currency: purchase.currency,
    tax: purchase.tax ?? 0,
    shipping: purchase.shipping ?? 0,
    items: purchase.items.map(toGa4Item),
  };
  pushGtag("event", "purchase", params);
  pushFbq("track", "Purchase", {
    content_ids: toMetaContentIds(purchase.items),
    content_name: toMetaContentNames(purchase.items).join(", "),
    content_type: toMetaContentType(purchase.items),
    value: purchase.value,
    currency: purchase.currency,
    num_items: purchase.items.reduce((sum, i) => sum + i.quantity, 0),
  }, { eventID: id });
  return id;
}

/** Hashes customer data for Meta CAPI server-side events. */
export async function hashCustomerData(customer: NonNullable<AnalyticsPurchase["customer"]>) {
  const [em, ph, fn, ln, ct] = await Promise.all([
    sha256Hex(customer.email ?? ""),
    sha256Hex(customer.phone ?? ""),
    sha256Hex(customer.firstName ?? ""),
    sha256Hex(customer.lastName ?? ""),
    sha256Hex(customer.city ?? ""),
  ]);
  return {
    em: em || undefined,
    ph: ph || undefined,
    fn: fn || undefined,
    ln: ln || undefined,
    ct: ct || undefined,
    country: customer.country ? customer.country.toLowerCase() : undefined,
  };
}

export type MetaCapiEventTime = number;

export type MetaCapiUserData = {
  em?: string | undefined;
  ph?: string | undefined;
  fn?: string | undefined;
  ln?: string | undefined;
  ct?: string | undefined;
  country?: string | undefined;
  client_ip_address?: string | null | undefined;
  client_user_agent?: string | null | undefined;
  fbc?: string | undefined;
  fbp?: string | undefined;
};

export type MetaCapiCustomData = {
  value: number;
  currency: string;
  content_ids: string[];
  content_name?: string | undefined;
  content_type: string;
  num_items: number;
  order_id?: string | undefined;
};

export type MetaCapiPayload = {
  data: {
    event_name: "Purchase";
    event_time: MetaCapiEventTime;
    event_id: string;
    event_source_url?: string | undefined;
    action_source: "website";
    user_data: MetaCapiUserData;
    custom_data: MetaCapiCustomData;
  }[];
  test_event_code?: string | undefined;
};

/** Builds a Meta Conversions API Purchase payload (event_time is seconds since epoch). */
export async function buildMetaCapiPurchasePayload(
  purchase: AnalyticsPurchase,
  options: {
    eventId: string;
    pixelId: string;
    testEventCode?: string | null | undefined;
    clientIpAddress?: string | undefined;
    clientUserAgent?: string | undefined;
    eventSourceUrl?: string | undefined;
    fbc?: string | undefined;
    fbp?: string | undefined;
  },
): Promise<{ url: string; payload: MetaCapiPayload }> {
  const userData = purchase.customer ? await hashCustomerData(purchase.customer) : {};
  const payload: MetaCapiPayload = {
    data: [
      {
        event_name: "Purchase",
        event_time: Math.floor(Date.now() / 1000),
        event_id: options.eventId,
        event_source_url: options.eventSourceUrl,
        action_source: "website",
        user_data: {
          ...userData,
          client_ip_address: options.clientIpAddress,
          client_user_agent: options.clientUserAgent,
          fbc: options.fbc,
          fbp: options.fbp,
        },
        custom_data: {
          value: purchase.value,
          currency: purchase.currency,
          content_ids: toMetaContentIds(purchase.items),
          content_name: toMetaContentNames(purchase.items).join(", ") || undefined,
          content_type: toMetaContentType(purchase.items),
          num_items: purchase.items.reduce((sum, i) => sum + i.quantity, 0),
          order_id: purchase.transactionId,
        },
      },
    ],
  };
  if (options.testEventCode) payload.test_event_code = options.testEventCode;
  return {
    url: `https://graph.facebook.com/v21.0/${options.pixelId}/events`,
    payload,
  };
}
