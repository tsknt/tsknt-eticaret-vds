import { storeNameFromMatches } from "@/lib/store-head";
import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Store } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAdminStatus } from "@/lib/admin-auth";
import { adminHomeFor, canAccessAdminPath, STAFF_ROLE_LABELS } from "@/lib/admin-permissions";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { user, hasAdminAccess, roles } = await getAdminStatus();
    if (!user) throw redirect({ to: "/login" });
    if (!hasAdminAccess) throw redirect({ to: "/account" });
    if (!canAccessAdminPath(roles, location.pathname)) throw redirect({ to: adminHomeFor(roles), replace: true });
    return { adminEmail: user.email ?? "", adminRoles: roles };
  },
  head: ({ matches }) => {
    const s = storeNameFromMatches(matches);
    return {
    meta: [
      { title: `Yönetim Paneli — ${s}` },
      { name: "description", content: `${s} yönetim paneli: ürünler, siparişler ve kampanyalar.` },
      { property: "og:title", content: `Yönetim Paneli — ${s}` },
      { property: "og:description", content: `${s} yönetim paneli: ürünler, siparişler ve kampanyalar.` },
      { name: "robots", content: "noindex" },
    ],
    };
  },
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Panel yükleniyor…</div>
  ),
  component: AdminLayout,
});

function AdminLayout() {
  const { adminEmail, adminRoles } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AdminSidebar />
        <div className="flex flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-card/80 px-4 backdrop-blur">
            <SidebarTrigger />
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden text-right text-sm text-muted-foreground sm:inline">
                <span className="block">{adminEmail}</span>
                <span className="block text-xs">{adminRoles.map((role) => STAFF_ROLE_LABELS[role]).join(" + ")}</span>
              </span>
              <Button variant="outline" size="sm" onClick={() => navigate({ to: "/" })}>
                <Store /> Mağaza
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut /> Çıkış
              </Button>
            </div>
          </header>
          <main className="flex-1 p-6 lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
