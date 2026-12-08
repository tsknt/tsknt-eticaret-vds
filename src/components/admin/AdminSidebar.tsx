import { Link, useRouteContext, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Package,
  FolderTree,
  ShoppingCart,
  Users,
  TicketPercent,
  GalleryHorizontal,
  Settings,
  Palette,
  FileSpreadsheet,
  Menu,
  FileText,
  Inbox,
  BadgePercent,
  ShoppingBag,
  Plug,
  ShieldCheck,
  Building2,
  Boxes,
  Gift,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { canAccessAdmin, type AdminPermission } from "@/lib/admin-permissions";
import { settingsQuery } from "@/lib/store-data";
import { normalizeStoreName } from "@/lib/store-head";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export const ADMIN_NAV_GROUPS: readonly {
  title: string;
  items: readonly {
    title: string;
    url: string;
    icon: typeof LayoutDashboard;
    permission: AdminPermission;
  }[];
}[] = [
  {
    title: "GENEL & SATIŞ",
    items: [
      { title: "Dashboard", url: "/admin", icon: LayoutDashboard, permission: "dashboard" },
      { title: "Siparişler", url: "/admin/siparisler", icon: ShoppingCart, permission: "orders" },
      { title: "Müşteriler", url: "/admin/musteriler", icon: Users, permission: "customers" },
      { title: "Kurumsal Fiyatlar", url: "/admin/kurumsal-fiyat", icon: Building2, permission: "customers" },
      { title: "Gelen Mesajlar", url: "/admin/mesajlar", icon: Inbox, permission: "messages" },
    ],
  },
  {
    title: "KATALOG",
    items: [
      { title: "Ürünler", url: "/admin/products", icon: Package, permission: "catalog" },
      { title: "Kategoriler", url: "/admin/categories", icon: FolderTree, permission: "catalog" },
      { title: "XML / CSV Aktarım", url: "/admin/import-export", icon: FileSpreadsheet, permission: "catalog" },
      { title: "Tedarikçi Entegrasyonu", url: "/admin/entegrasyonlar", icon: Plug, permission: "catalog" },
    ],
  },
  {
    title: "VİTRİN & İÇERİK",
    items: [
      { title: "Kampanya & Kuponlar", url: "/admin/kuponlar", icon: TicketPercent, permission: "marketing" },
      { title: "Sepet Kampanyaları", url: "/admin/kampanyalar", icon: BadgePercent, permission: "marketing" },
      { title: "Paket Kampanyalar", url: "/admin/bundle-kampanyalar", icon: Boxes, permission: "marketing" },
      { title: "Kasa Önü Fırsatları", url: "/admin/kasa-onu", icon: Gift, permission: "marketing" },
      { title: "Terk Edilmiş Sepetler", url: "/admin/terk-edilen-sepetler", icon: ShoppingBag, permission: "abandoned" },
      { title: "Vitrin Yönetimi", url: "/admin/vitrin", icon: GalleryHorizontal, permission: "storefront" },
      { title: "Menü Yönetimi", url: "/admin/menus", icon: Menu, permission: "menus" },
      { title: "Sayfalar (CMS)", url: "/admin/pages", icon: FileText, permission: "pages" },
    ],
  },
  {
    title: "SİSTEM",
    items: [
      { title: "Tema & Görünüm", url: "/admin/appearance", icon: Palette, permission: "appearance" },
      { title: "Mağaza Ayarları", url: "/admin/ayarlar", icon: Settings, permission: "settings" },
      { title: "Kullanıcılar & Yetkiler", url: "/admin/kullanicilar", icon: ShieldCheck, permission: "settings" },
    ],
  },
];

export function AdminSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { adminRoles } = useRouteContext({ from: "/admin" });

  const canReadMessages = canAccessAdmin(adminRoles, "messages");
  const { data: unread = 0 } = useQuery({
    queryKey: ["admin-unread-messages"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: canReadMessages,
    refetchInterval: 60_000,
  });
  const { data: settings, isLoading } = useQuery(settingsQuery);
  const rawStoreName = settings?.store_name?.trim();
  const storeName = isLoading || !rawStoreName ? "Yönetim Paneli" : rawStoreName;
  const isActive = (url: string) =>
    url === "/admin" ? path === "/admin" || path === "/admin/" : path.startsWith(url);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 justify-center border-b border-sidebar-border px-4">
        <Link
          to="/admin"
          className="font-display text-xl font-bold text-sidebar-accent-foreground"
        >
          {collapsed ? storeName.charAt(0).toLocaleUpperCase("tr") : storeName}
          <span className="text-sidebar-primary">.</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {ADMIN_NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessAdmin(adminRoles, item.permission));
          if (visibleItems.length === 0) return null;

          return (
            <SidebarGroup key={group.title}>
              <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleItems.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(item.url)}
                        tooltip={item.title}
                        className={cn(
                          "transition-colors",
                          isActive(item.url) && "bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-sm"
                        )}
                      >
                        <Link to={item.url}>
                          <item.icon className={cn("h-4 w-4", isActive(item.url) && "text-sidebar-primary")} />
                          <span>{item.title}</span>
                          {item.url === "/admin/mesajlar" && unread > 0 && (
                            <span className="ml-auto rounded-full bg-sidebar-primary px-1.5 text-[10px] font-bold text-sidebar-primary-foreground">
                              {unread}
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
    </Sidebar>
  );
}
