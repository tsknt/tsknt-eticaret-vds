import { redirect } from "@tanstack/react-router";
import { normalizeAdminRole, DB_TO_UI_ROLE, UI_TO_DB_ROLE } from "./admin-roles";

export const STAFF_ROLES = ["admin", "order_manager", "catalog_editor"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type AdminPermission =
  | "dashboard"
  | "catalog"
  | "orders"
  | "customers"
  | "marketing"
  | "abandoned"
  | "storefront"
  | "menus"
  | "pages"
  | "messages"
  | "appearance"
  | "settings"
  | "users";

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Tam Yönetici",
  order_manager: "Operasyon & Sipariş",
  catalog_editor: "Katalog & Ürün Editörü",
};

const ROLE_PERMISSIONS: Record<StaffRole, readonly AdminPermission[]> = {
  admin: [
    "dashboard",
    "catalog",
    "orders",
    "customers",
    "marketing",
    "abandoned",
    "storefront",
    "menus",
    "pages",
    "messages",
    "appearance",
    "settings",
    "users",
  ],
  order_manager: ["dashboard", "orders", "customers", "messages"],
  catalog_editor: ["dashboard", "catalog", "storefront", "pages"],
};

export function hasStaffAccess(roles: readonly string[]) {
  const normalized = roles.map((r) => normalizeAdminRole(r));
  return normalized.length > 0 || STAFF_ROLES.some((role) => roles.includes(role));
}

export function canAccessAdmin(roles: readonly unknown[], permission: AdminPermission) {
  const normalized = roles.map((r) => normalizeAdminRole(r));
  if (normalized.includes("super_admin")) return true;
  return STAFF_ROLES.some((role) => {
    const uiRole = DB_TO_UI_ROLE[role];
    return normalized.includes(uiRole) && ROLE_PERMISSIONS[role].includes(permission);
  });
}

export function adminHomeFor(roles: readonly string[]) {
  const normalized = roles.map((r) => normalizeAdminRole(r));
  if (normalized.includes("super_admin") || roles.includes("admin")) return "/admin" as const;
  if (normalized.includes("operations")) return "/admin/siparisler" as const;
  if (normalized.includes("catalog")) return "/admin/products" as const;
  return "/account" as const;
}

export function adminPermissionForPath(pathname: string): AdminPermission | null {
  const path = pathname.replace(/\/$/, "") || "/admin";
  if (path === "/admin") return "dashboard";
  if (/^\/admin\/(products|categories|import-export|entegrasyonlar)(\/|$)/.test(path))
    return "catalog";
  if (path === "/admin/siparisler") return "orders";
  if (path === "/admin/musteriler") return "customers";
  if (path === "/admin/kuponlar" || path === "/admin/kampanyalar") return "marketing";
  if (path === "/admin/terk-edilen-sepetler") return "abandoned";
  if (path === "/admin/vitrin") return "storefront";
  if (path === "/admin/menus") return "menus";
  if (path === "/admin/pages") return "pages";
  if (path === "/admin/mesajlar") return "messages";
  if (path === "/admin/appearance") return "appearance";
  if (path === "/admin/ayarlar") return "settings";
  if (path === "/admin/kullanicilar") return "users";
  return null; // Unknown admin surfaces fail closed to full admins.
}

export function canAccessAdminPath(roles: readonly string[], pathname: string) {
  const permission = adminPermissionForPath(pathname);
  return permission ? canAccessAdmin(roles, permission) : roles.includes("admin");
}

export function requireAdminPermission(roles: readonly string[], permission: AdminPermission) {
  if (!canAccessAdmin(roles, permission)) {
    throw redirect({ to: adminHomeFor(roles), replace: true });
  }
}
