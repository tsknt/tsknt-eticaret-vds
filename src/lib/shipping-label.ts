export type LabelParty = { name: string; phone: string; address: string; city: string };

export type ShippingLabelData = {
  orderNumber: string;
  carrier: string;
  trackingNumber: string;
  /** Value encoded in the Code 128 barcode: tracking number when known, otherwise the order number. */
  barcodeValue: string;
  sender: LabelParty;
  recipient: LabelParty;
  note: string | null;
  codAmount: number | null;
  isCashOnDelivery: boolean;
};

export type LabelOrderInput = {
  order_number: string;
  cargo_company: string | null;
  tracking_number: string | null;
  customer_name: string;
  customer_phone: string | null;
  shipping_address: string | null;
  city: string | null;
  note: string | null;
  payment_method: string;
  total_amount: number;
};

export type LabelStoreInput = {
  store_name: string;
  contact_phone: string | null;
  sender_address: string | null;
};

/** Code 128 can encode printable ASCII only; keep the value short enough to scan on a thermal label. */
export function barcodeValueFor(trackingNumber: string | null | undefined, orderNumber: string): string {
  const raw = (trackingNumber ?? "").trim() || orderNumber;
  return raw.replace(/[^\x20-\x7E]/g, "").slice(0, 40) || "0";
}

export function buildShippingLabel(order: LabelOrderInput, store: LabelStoreInput): ShippingLabelData {
  const isCashOnDelivery = order.payment_method === "cod";
  const tracking = (order.tracking_number ?? "").trim();
  return {
    orderNumber: order.order_number,
    carrier: (order.cargo_company ?? "").trim() || "Kargo firması seçilmedi",
    trackingNumber: tracking,
    barcodeValue: barcodeValueFor(tracking, order.order_number),
    sender: {
      name: store.store_name,
      phone: store.contact_phone ?? "",
      address: store.sender_address ?? "",
      city: "",
    },
    recipient: {
      name: order.customer_name,
      phone: order.customer_phone ?? "",
      address: order.shipping_address ?? "",
      city: order.city ?? "",
    },
    note: order.note?.trim() || null,
    codAmount: isCashOnDelivery ? order.total_amount : null,
    isCashOnDelivery,
  };
}
