import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Mail, MapPin, Phone } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const schema = z.object({
  name: z.string().trim().min(1, "Adınızı yazın").max(120),
  email: z.string().trim().email("Geçerli bir e-posta yazın").max(200),
  phone: z.string().trim().max(40),
  subject: z.string().trim().max(200),
  message: z.string().trim().min(1, "Mesajınızı yazın").max(3000),
});

export const Route = createFileRoute("/contact")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `İletişim | ${s}` },
      { name: "description", content: "Sorularınız, iade ve kargo talepleriniz için bize ulaşın." },
      { property: "og:title", content: `İletişim | ${s}` },
      { property: "og:description", content: "Sorularınız, iade ve kargo talepleriniz için bize ulaşın." },
    ],
    };
  },
  component: ContactPage,
});

function ContactPage() {
  const { data } = useStoreSettings();
  const homepage = normalizeHomepage(data?.homepage_config);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", subject: "", message: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(f);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Formu kontrol edin"); return; }
    setBusy(true);
    const v = parsed.data;
    const { error } = await supabase.from("contact_messages").insert({ name: v.name, email: v.email, phone: v.phone || null, subject: v.subject || null, message: v.message });
    setBusy(false);
    if (error) { toast.error("Mesaj gönderilemedi, lütfen tekrar deneyin."); return; }
    setSent(true);
  }

  const mapSrc = homepage.map_embed_url?.trim()
    ? homepage.map_embed_url.trim()
    : homepage.map_coordinates?.trim()
    ? `https://maps.google.com/maps?q=${encodeURIComponent(homepage.map_coordinates.trim())}&t=&z=16&ie=UTF8&iwloc=&output=embed`
    : homepage.company_address?.trim()
    ? `https://maps.google.com/maps?q=${encodeURIComponent(homepage.company_address.trim())}&t=&z=15&ie=UTF8&iwloc=&output=embed`
    : null;

  return (
    <StoreLayout>
      <div className="container-store grid gap-14 py-14 md:grid-cols-2">
        <div className="space-y-8">
          <div>
            <h1 className="text-4xl font-semibold">Bize ulaşın</h1>
            <p className="mt-4 text-muted-foreground">Sipariş, kargo ve iade konularında size yardımcı olmaktan mutluluk duyarız.</p>
            <div className="mt-6 space-y-3 text-sm">
              {homepage.company_address && (
                <p className="flex items-start gap-3">
                  <MapPin className="h-4 w-4 shrink-0 mt-1" />
                  <span>{homepage.company_address}</span>
                </p>
              )}
              {data?.contact_phone && (
                <p className="flex items-center gap-3">
                  <Phone className="h-4 w-4 shrink-0" />
                  <span>{data.contact_phone}</span>
                </p>
              )}
              {data?.contact_email && (
                <p className="flex items-center gap-3">
                  <Mail className="h-4 w-4 shrink-0" />
                  <span>{data.contact_email}</span>
                </p>
              )}
            </div>
          </div>

          {mapSrc && (
            <div className="overflow-hidden rounded-lg border bg-stone aspect-[16/9] w-full">
              <iframe
                title="Şube / Mağaza Konumu"
                src={mapSrc}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen={false}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}
        </div>

        {sent ? (
          <p className="self-center text-lg font-medium">Mesajınız için teşekkürler! En kısa sürede dönüş yapacağız.</p>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <Input required maxLength={120} placeholder="Adınız" aria-label="Adınız" value={f.name} onChange={set("name")} className="h-12 rounded-none" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input required type="email" maxLength={200} placeholder="E-posta" aria-label="E-posta" value={f.email} onChange={set("email")} className="h-12 rounded-none" />
              <Input type="tel" maxLength={40} placeholder="Telefon (opsiyonel)" aria-label="Telefon" value={f.phone} onChange={set("phone")} className="h-12 rounded-none" />
            </div>
            <Input maxLength={200} placeholder="Konu" aria-label="Konu" value={f.subject} onChange={set("subject")} className="h-12 rounded-none" />
            <Textarea required maxLength={3000} rows={6} placeholder="Mesajınız" aria-label="Mesajınız" value={f.message} onChange={set("message")} className="rounded-none" />
            <p className="text-xs text-muted-foreground">Kişisel verileriniz <Link to="/sayfa/$slug" params={{ slug: "kvkk-aydinlatma-metni" }} className="underline">KVKK Aydınlatma Metni</Link> kapsamında işlenir.</p>
            <Button type="submit" disabled={busy} className="h-12 rounded-none px-10 uppercase tracking-wider">{busy ? "Gönderiliyor…" : "Gönder"}</Button>
          </form>
        )}
      </div>
    </StoreLayout>
  );
}
