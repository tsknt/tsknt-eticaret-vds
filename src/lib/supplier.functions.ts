import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Manual "Senkronize Et" action from the admin integrations screen. */
export const runSupplierSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ supplierId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const [{ data: isAdmin }, { data: isCatalogEditor }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "catalog_editor" }),
    ]);
    if (!isAdmin && !isCatalogEditor)
      throw new Error("Bu işlem için katalog yönetimi yetkisi gerekli");
    const { syncSupplierById } = await import("./supplier-sync.server");
    return syncSupplierById(data.supplierId);
  });

/** Syncs every active supplier; used by the admin screen and the external endpoint. */
export const runAllSupplierSyncs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: isAdmin }, { data: isCatalogEditor }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "catalog_editor" }),
    ]);
    if (!isAdmin && !isCatalogEditor)
      throw new Error("Bu işlem için katalog yönetimi yetkisi gerekli");
    const { syncAllActiveSuppliers } = await import("./supplier-sync.server");
    return syncAllActiveSuppliers();
  });
