// Server-only: loads Sanal POS credentials from the admin panel table, falling back to environment variables.
import { resolveProviderCredentials, type PaymentProvider, type ProviderCredentials, type ProviderRow } from "@/lib/payments/credentials";

export async function getProviderCredentials(provider: PaymentProvider): Promise<ProviderCredentials> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: row, error: rowError }, { data: store, error: storeError }] = await Promise.all([
    supabaseAdmin
      .from("payment_provider_settings")
      .select("merchant_id,merchant_key,merchant_salt,is_3d_required,is_test_mode")
      .eq("provider", provider)
      .maybeSingle(),
    supabaseAdmin.from("store_settings").select("payment_test_mode").limit(1).maybeSingle(),
  ]);
  if (rowError) throw rowError;
  if (storeError) throw storeError;
  return resolveProviderCredentials(provider, (row ?? null) as ProviderRow | null, process.env, store?.payment_test_mode ?? true);
}
