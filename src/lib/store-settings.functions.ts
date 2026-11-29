import { createServerFn } from "@tanstack/react-start";
import { PUBLIC_SETTINGS_SELECT, type PublicStoreSettings } from "@/lib/store-data";

/** Server-side bootstrap for the storefront: public-safe settings available in the first SSR HTML. */
export const getStorefrontSettings = createServerFn({ method: "POST" })
  .handler(async (): Promise<PublicStoreSettings | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("store_settings" as any)
      .select(PUBLIC_SETTINGS_SELECT)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return (data as PublicStoreSettings | null) ?? null;
  });
