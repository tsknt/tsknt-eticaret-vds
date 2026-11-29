import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Heart, KeyRound, LogOut, MapPin, Package, Shield } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { OrdersTab, AddressesTab, FavoritesTab, ProfileTab } from "@/components/account/AccountTabs";
import { supabase } from "@/integrations/supabase/client";
import { getAdminStatus } from "@/lib/admin-auth";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "orders", label: "Siparişlerim", icon: Package },
  { id: "addresses", label: "Adres Defterim", icon: MapPin },
  { id: "favorites", label: "Favorilerim", icon: Heart },
  { id: "profile", label: "Profil & Şifre", icon: KeyRound },
] as const;
type Tab = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/account")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } =>
    TABS.some((t) => t.id === s["tab"]) ? { tab: s["tab"] as Tab } : {},
  beforeLoad: async () => {
    const { user, hasAdminAccess } = await getAdminStatus();
    if (!user) throw redirect({ to: "/login" });
    return { userId: user.id, email: user.email ?? "", hasAdminAccess };
  },
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Hesabım | ${s}` },
      { name: "description", content: "Siparişlerinizi, adreslerinizi, favorilerinizi ve profilinizi yönetin." },
      { property: "og:title", content: `Hesabım | ${s}` },
      { property: "og:description", content: "Siparişlerinizi, adreslerinizi, favorilerinizi ve profilinizi yönetin." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    };
  },
  component: AccountPage,
});

function AccountPage() {
  const { userId, email, hasAdminAccess } = Route.useRouteContext();
  const tab = Route.useSearch().tab ?? "orders";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: profile } = useQuery({
    queryKey: ["account", "profile", userId],
    queryFn: async () => (await supabase.from("profiles").select("full_name,phone").eq("id", userId).maybeSingle()).data,
  });
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  return (
    <StoreLayout>
      <div className="container-store py-12">
        <div className="mb-10">
          <p className="text-sm text-muted-foreground">Hoş geldiniz</p>
          <h1 className="text-3xl font-semibold">{profile?.full_name || email}</h1>
        </div>
        <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
          <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Hesap menüsü">
            {TABS.map((t) => (
              <Link key={t.id} to="/account" search={{ tab: t.id }}
                className={cn("flex shrink-0 items-center gap-3 rounded-theme px-4 py-3 text-sm font-medium transition-colors hover:bg-muted",
                  tab === t.id && "bg-primary text-primary-foreground hover:bg-primary")}>
                <t.icon className="h-4 w-4" /> {t.label}
              </Link>
            ))}
            {hasAdminAccess && (
              <Link to="/admin" className="flex shrink-0 items-center gap-3 rounded-theme px-4 py-3 text-sm font-medium hover:bg-muted">
                <Shield className="h-4 w-4" /> Yönetim Paneli
              </Link>
            )}
            <button onClick={signOut} disabled={busy} className="flex shrink-0 items-center gap-3 rounded-theme px-4 py-3 text-left text-sm font-medium text-destructive hover:bg-muted">
              <LogOut className="h-4 w-4" /> Çıkış Yap
            </button>
          </nav>
          <section className="min-w-0">
            {tab === "orders" && <OrdersTab userId={userId} />}
            {tab === "addresses" && <AddressesTab userId={userId} defaults={{ full_name: profile?.full_name ?? "", phone: profile?.phone ?? "" }} />}
            {tab === "favorites" && <FavoritesTab />}
            {tab === "profile" && <ProfileTab userId={userId} email={email} profile={profile ?? null} />}
          </section>
        </div>
      </div>
    </StoreLayout>
  );
}
