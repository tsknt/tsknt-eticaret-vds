import { storeNameFromMatches, normalizeStoreName } from "@/lib/store-head";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useStoreSettings } from "@/lib/store-data";
import { getAdminStatus } from "@/lib/admin-auth";
import { adminHomeFor } from "@/lib/admin-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/login")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
      meta: [
        { title: `Giriş Yap — ${s}` },
        { name: "description", content: `${s} hesabınıza veya kurumsal B2B portalına giriş yapın.` },
        { property: "og:title", content: `Giriş Yap — ${s}` },
        { property: "og:description", content: `${s} hesabınıza veya kurumsal B2B portalına giriş yapın.` },
      ],
    };
  },
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { data: settings } = useStoreSettings();
  const storeName = normalizeStoreName(settings?.store_name);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [accountType, setAccountType] = useState<"individual" | "b2b">("individual");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const isB2B = accountType === "b2b";
        if (isB2B && (!companyName.trim() || !taxOffice.trim() || !taxNumber.trim())) {
          throw new Error("Kurumsal B2B başvurusu için firma ünvanı, vergi dairesi ve vergi numarası zorunludur.");
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin + "/account",
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
              account_type: accountType,
              company_name: isB2B ? companyName.trim() : "",
              tax_office: isB2B ? taxOffice.trim() : "",
              tax_number: isB2B ? taxNumber.trim() : "",
            },
          },
        });
        if (error) throw error;

        if (isB2B) {
          toast.success("Kurumsal B2B başvurunuz alındı. Yönetici onayının ardından özel cari fiyatlarınız tanımlanacaktır.");
          setMode("signin");
          return;
        }

        if (!data.session) {
          toast.success("Kayıt alındı. E-postanıza gelen bağlantı ile hesabınızı onaylayın.");
          setMode("signin");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }

      const { roles } = await getAdminStatus();
      const isStaff = roles.some((r) => ["admin", "order_manager", "catalog_editor"].includes(r));
      navigate({ to: isStaff ? adminHomeFor(roles) : "/account", replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bir hata oluştu");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <Link to="/" className="font-display text-2xl font-bold text-sidebar-accent-foreground">
          {storeName}<span className="text-sidebar-primary">.</span>
        </Link>
        <div>
          <p className="font-display text-4xl font-semibold leading-tight text-sidebar-accent-foreground">
            Kurumsal tedarik ve sipariş süreçlerinizi tek yerden yönetin.
          </p>
          <p className="mt-4 max-w-md text-sidebar-foreground/70">
            Onaylı kurumsal (B2B) cari hesabınızla size özel iskonto oranlarını, toplu alım avantajlarını ve sipariş geçmişinizi anında görüntüleyin.
          </p>
        </div>
        <p className="text-xs text-sidebar-foreground/50">© {new Date().getFullYear()} {storeName}</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-md space-y-5">
          <div>
            <h1 className="font-display text-3xl font-semibold">
              {mode === "signin" ? "Giriş yap" : accountType === "b2b" ? "Kurumsal B2B Başvurusu" : "Hesap oluştur"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin"
                ? "Hesabınıza erişmek için bilgilerinizi girin."
                : accountType === "b2b"
                  ? "Firma bilgilerinizle başvurun; onay sonrası cari iskontonuz aktifleşsin."
                  : "Birkaç saniyede bireysel hesabınızı oluşturun."}
            </p>
          </div>

          {mode === "signup" && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setAccountType("individual")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition",
                  accountType === "individual" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <User className="h-4 w-4" /> Bireysel
              </button>
              <button
                type="button"
                onClick={() => setAccountType("b2b")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition",
                  accountType === "b2b" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Building2 className="h-4 w-4" /> Kurumsal (B2B)
              </button>
            </div>
          )}

          {mode === "signup" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Yetkili Ad Soyad *</Label>
                <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Telefon *</Label>
                <Input id="phone" type="tel" placeholder="05XX XXX XX XX" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>
            </div>
          )}

          {mode === "signup" && accountType === "b2b" && (
            <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
              <div className="space-y-2">
                <Label htmlFor="companyName">Firma Ünvanı *</Label>
                <Input
                  id="companyName"
                  placeholder="Örn: ABC Endüstriyel Tedarik A.Ş."
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="taxOffice">Vergi Dairesi *</Label>
                  <Input
                    id="taxOffice"
                    placeholder="Örn: Ümraniye"
                    value={taxOffice}
                    onChange={(e) => setTaxOffice(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="taxNumber">Vergi No / TCKN *</Label>
                  <Input
                    id="taxNumber"
                    placeholder="10 veya 11 haneli"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">E-posta *</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Şifre *</Label>
            <Input id="password" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading
              ? "Lütfen bekleyin…"
              : mode === "signin"
                ? "Giriş yap"
                : accountType === "b2b"
                  ? "Kurumsal B2B Başvurusu Gönder"
                  : "Kayıt ol"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            {mode === "signin" ? "Hesabınız yok mu?" : "Zaten hesabınız var mı?"}{" "}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? "Kayıt olun / B2B Başvuru" : "Giriş yapın"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
