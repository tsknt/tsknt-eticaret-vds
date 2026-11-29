import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useStoreSettings } from "@/lib/store-data";
import { normalizeStoreName } from "@/lib/store-head";
import { getAdminStatus } from "@/lib/admin-auth";
import { adminHomeFor } from "@/lib/admin-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/login")({
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Giriş Yap — ${s}` },
      { name: "description", content: `${s} hesabınıza veya yönetim paneline giriş yapın.` },
      { property: "og:title", content: `Giriş Yap — ${s}` },
      { property: "og:description", content: `${s} hesabınıza veya yönetim paneline giriş yapın.` },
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/admin", data: { full_name: fullName } },
        });
        if (error) throw error;
        if (!data.session) {
          toast.success("Kayıt alındı. E-postanıza gelen bağlantı ile hesabınızı onaylayın.");
          setMode("signin");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      const { roles } = await getAdminStatus();
      navigate({ to: adminHomeFor(roles), replace: true });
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
            Mağazanızı tek bir yerden yönetin.
          </p>
          <p className="mt-4 max-w-md text-sidebar-foreground/70">
            Ürünler, siparişler, kampanyalar ve vitrin — hepsi yönetim panelinizde.
          </p>
        </div>
        <p className="text-xs text-sidebar-foreground/50">© {new Date().getFullYear()} {storeName}</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5">
          <div>
            <h1 className="font-display text-3xl font-semibold">
              {mode === "signin" ? "Giriş yap" : "Hesap oluştur"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin" ? "Hesabınıza erişmek için bilgilerinizi girin." : "Birkaç saniyede kayıt olun."}
            </p>
          </div>
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor="name">Ad Soyad</Label>
              <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">E-posta</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Şifre</Label>
            <Input id="password" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Lütfen bekleyin…" : mode === "signin" ? "Giriş yap" : "Kayıt ol"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {mode === "signin" ? "Hesabınız yok mu?" : "Zaten hesabınız var mı?"}{" "}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
              {mode === "signin" ? "Kayıt olun" : "Giriş yapın"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
