import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchPublicFeed } from "@/lib/feed-url";

/** Admin-only proxy that downloads a supplier XML/CSV feed (avoids browser CORS blocks). */
export const fetchFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ url: z.string().url().max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const [{ data: isAdmin }, { data: isCatalogEditor }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "catalog_editor" }),
    ]);
    if (!isAdmin && !isCatalogEditor)
      throw new Error("Bu işlem için katalog yönetimi yetkisi gerekli");
    return fetchPublicFeed(data.url);
  });
