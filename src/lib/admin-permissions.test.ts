import { describe, expect, it } from "vitest";
import { adminHomeFor, canAccessAdmin, canAccessAdminPath, hasStaffAccess } from "./admin-permissions";

describe("personel yetkileri", () => {
  it("tam yönetici finans ve rol yönetimine erişir", () => {
    expect(canAccessAdmin(["admin"], "dashboard")).toBe(true);
    expect(canAccessAdmin(["admin"], "customers")).toBe(true);
    expect(canAccessAdmin(["admin"], "settings")).toBe(true);
  });

  it("sipariş yöneticisi yalnız operasyon ekranlarına erişir", () => {
    expect(canAccessAdmin(["order_manager"], "orders")).toBe(true);
    expect(canAccessAdmin(["order_manager"], "customers")).toBe(true);
    expect(canAccessAdmin(["order_manager"], "messages")).toBe(true);
    expect(canAccessAdmin(["order_manager"], "abandoned")).toBe(false);
    expect(canAccessAdmin(["order_manager"], "dashboard")).toBe(true);
    expect(canAccessAdmin(["order_manager"], "catalog")).toBe(false);
    expect(canAccessAdmin(["order_manager"], "settings")).toBe(false);
  });

  it("katalog editörü içerik yönetir ama sipariş ve finans göremez", () => {
    expect(canAccessAdmin(["catalog_editor"], "catalog")).toBe(true);
    expect(canAccessAdmin(["catalog_editor"], "storefront")).toBe(true);
    expect(canAccessAdmin(["catalog_editor"], "pages")).toBe(true);
    expect(canAccessAdmin(["catalog_editor"], "dashboard")).toBe(true);
    expect(canAccessAdmin(["catalog_editor"], "orders")).toBe(false);
    expect(canAccessAdmin(["catalog_editor"], "settings")).toBe(false);
  });

  it("personel ve müşteri yönlendirmelerini ayırır", () => {
    expect(hasStaffAccess(["customer"])).toBe(false);
    expect(canAccessAdmin(["customer"], "dashboard")).toBe(false);
    expect(canAccessAdminPath(["customer"], "/admin/products")).toBe(false);
    expect(adminHomeFor(["order_manager"])).toBe("/admin/siparisler");
    expect(adminHomeFor(["catalog_editor"])).toBe("/admin/products");
    expect(adminHomeFor(["customer"])).toBe("/account");
  });

  it("doğrudan adresle yetkisiz sayfa ve bilinmeyen yönetim yolu açılamaz", () => {
    expect(canAccessAdminPath(["order_manager"], "/admin/siparisler")).toBe(true);
    expect(canAccessAdminPath(["order_manager"], "/admin/ayarlar")).toBe(false);
    expect(canAccessAdminPath(["catalog_editor"], "/admin/products/new")).toBe(true);
    expect(canAccessAdminPath(["catalog_editor"], "/admin")).toBe(true);
    expect(canAccessAdminPath(["catalog_editor"], "/admin/bilinmeyen")).toBe(false);
  });
});
