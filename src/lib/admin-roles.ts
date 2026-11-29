import { type StaffRole } from "./admin-permissions";

export type UiRole = "super_admin" | "operations" | "catalog";

export const UI_TO_DB_ROLE: Record<UiRole, StaffRole> = {
  super_admin: "admin",
  operations: "order_manager",
  catalog: "catalog_editor",
};

export const DB_TO_UI_ROLE: Record<StaffRole, UiRole> = {
  admin: "super_admin",
  order_manager: "operations",
  catalog_editor: "catalog",
};

export const STAFF_ROLE_LABELS: Record<StaffRole | UiRole, string> = {
  admin: "Tam Yönetici",
  super_admin: "Tam Yönetici",
  order_manager: "Operasyon & Sipariş",
  operations: "Operasyon & Sipariş",
  catalog_editor: "Katalog & Ürün Editörü",
  catalog: "Katalog & Ürün Editörü",
};

/**
 * Normalizes any raw role (string or array of roles) from database, metadata, or session into a standard UiRole.
 * Maps variations of super_admin, operations, and catalog using includes, defaulting safely to super_admin.
 */
export function normalizeAdminRole(rawRole: unknown): UiRole {
  const str = Array.isArray(rawRole) ? rawRole.join(" ") : String(rawRole ?? "");
  if (!str.trim()) return "super_admin";
  const cleaned = str.trim().toLowerCase();
  if (
    cleaned.includes("super_admin") ||
    cleaned.includes("superadmin") ||
    cleaned.includes("tam yönetici") ||
    cleaned.includes("tam yonetici") ||
    cleaned.includes("owner") ||
    cleaned.includes("admin")
  ) {
    return "super_admin";
  }
  if (
    cleaned.includes("operations") ||
    cleaned.includes("operasyon") ||
    cleaned.includes("operator") ||
    cleaned.includes("order") ||
    cleaned.includes("sipariş") ||
    cleaned.includes("siparis")
  ) {
    return "operations";
  }
  if (
    cleaned.includes("catalog") ||
    cleaned.includes("katalog") ||
    cleaned.includes("editor") ||
    cleaned.includes("editör")
  ) {
    return "catalog";
  }
  return "super_admin";
}
