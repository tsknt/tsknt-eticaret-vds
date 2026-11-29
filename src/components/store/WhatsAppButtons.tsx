import { MessageCircle } from "lucide-react";
import { buildProductWhatsAppMessage, whatsappLink, type WhatsAppPosition } from "@/lib/whatsapp";

/** Fixed bottom-corner support button shown on every storefront page when enabled in admin settings. */
export function WhatsAppFloatingButton({ phone, greeting, position }: { phone: string; greeting: string; position: WhatsAppPosition }) {
  return (
    <a
      href={whatsappLink(phone, greeting)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp ile destek al"
      className={`fixed bottom-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105 ${position === "left" ? "left-5" : "right-5"}`}
    >
      <MessageCircle className="h-7 w-7" />
    </a>
  );
}

/** Product-page button that opens WhatsApp with the product name, SKU and link already in the message box. */
export function WhatsAppProductButton({
  phone, greeting, title, sku, slug,
}: { phone: string; greeting: string; title: string; sku: string | null | undefined; slug: string }) {
  function ask() {
    const url = `${window.location.origin}/product/${encodeURIComponent(slug)}`;
    const text = buildProductWhatsAppMessage({ greeting, title, sku, url });
    window.open(whatsappLink(phone, text), "_blank", "noopener,noreferrer");
  }
  return (
    <button
      type="button"
      onClick={ask}
      className="mt-4 flex w-full items-center justify-center gap-2 rounded-theme border px-6 py-3 text-sm font-medium transition hover:bg-muted"
    >
      <MessageCircle className="h-4 w-4" /> WhatsApp ile Sor
    </button>
  );
}
