import { redirect } from "@tanstack/react-router";
import { normalizeAdminRole } from "./admin-roles";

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

const NON_STAFF_ROLE_PATTERN = /customer|musteri|müşteri|member|kullanici|kullanıcı|guest|misafir/;
const STAFF_ROLE_PATTERN = /admin|superadmin|super_admin|owner|operasyon|operations|operator|order|sipariş|siparis|catalog|katalog|editor|editör|yönetici|yonetici/;

/** Resolves a raw role to a staff role; unknown or customer roles resolve to null. */
function toStaffRole(raw: unknown): StaffRole | null {
  const text = (Array.isArray(raw) ? raw.join(" ") : String(raw ?? "")).trim().toLowerCase();
  if (!text) return null;
  if (NON_STAFF_ROLE_PATTERN.test(text)) return null;
  if (!STAFF_ROLE_PATTERN.test(text)) return null;
  const normalized = normalizeAdminRole(raw);
  if (normalized === "super_admin") return "admin";
  if (normalized === "operations") return "order_manager";
  return "catalog_editor";
}

export function hasStaffAccess(roles: readonly string[]) {
  return roles.some((role) => toStaffRole(role) !== null);
}

export function canAccessAdmin(roles: readonly unknown[], permission: AdminPermission) {
  return roles.some((raw) => {
    const role = toStaffRole(raw);
    return role !== null && ROLE_PERMISSIONS[role].includes(permission);
  });
}

export function adminHomeFor(roles: readonly string[]) {
  const staffRoles = roles.map((role) => toStaffRole(role));
  if (staffRoles.includes("admin")) return "/admin" as const;
  if (staffRoles.includes("order_manager")) return "/admin/siparisler" as const;
  if (staffRoles.includes("catalog_editor")) return "/admin/products" as const;
  return "/account" as const;
}

export function adminPermissionForPath(pathname: string): AdminPermission | null {
  const path = pathname.replace(/\/$/, "") || "/admin";
  if (path === "/admin") return "dashboard";
  if (/^\/admin\/(products|categories|import-export|entegrasyonlar)(\/|$)/.test(path))
    return "catalog";
  if (path === "/admin/siparisler") return "orders";
  if (path === "/admin/musteriler" || path === "/admin/kurumsal-fiyat") return "customers";
  if (
    path === "/admin/kuponlar" ||
    path === "/admin/kampanyalar" ||
    path === "/admin/bundle-kampanyalar" ||
    path === "/admin/kasa-onu"
  )
    return "marketing";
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
  return permission ? canAccessAdmin(roles, permission) : roles.some((role) => toStaffRole(role) === "admin");
}

export function requireAdminPermission(roles: readonly string[], permission: AdminPermission) {
  if (!canAccessAdmin(roles, permission)) {
    throw redirect({ to: adminHomeFor(roles), replace: true });
  }
}
