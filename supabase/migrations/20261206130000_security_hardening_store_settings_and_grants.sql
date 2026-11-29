-- Security hardening: expose only public-safe store_settings columns and tighten anon grants.

-- Public-safe view of store_settings. Secrets (API tokens, SMTP/Resend credentials, Geliver/Meta keys)
-- are intentionally omitted. The storefront must query this view instead of the base table.
CREATE OR REPLACE VIEW public.public_store_settings AS
SELECT
  id,
  store_name,
  currency,
  free_shipping_threshold,
  announcement_text,
  contact_email,
  contact_phone,
  shipping_fee,
  theme_config,
  payment_provider,
  payment_test_mode,
  cod_enabled,
  transfer_enabled,
  paytr_link_enabled,
  paytr_link_description,
  homepage_config,
  homepage_sections,
  bank_accounts,
  show_product_sku,
  ga4_measurement_id,
  meta_pixel_id,
  logo_url,
  favicon_url,
  sender_address,
  whatsapp_phone,
  whatsapp_floating_enabled,
  whatsapp_product_button_enabled,
  whatsapp_position,
  whatsapp_greeting
FROM public.store_settings;

COMMENT ON VIEW public.public_store_settings IS 'Public-safe subset of store_settings. Contains no server secrets.';

-- Anon may read the public view but no longer the raw table.
GRANT SELECT ON public.public_store_settings TO anon;
REVOKE SELECT ON public.store_settings FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.store_settings FROM anon;

-- Remove anon write privileges on sensitive tables (RLS is the primary defense; grants should follow least privilege).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.orders FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.order_items FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.customer_addresses FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.wishlists FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.email_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.abandoned_carts FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.product_costs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.pricing_rules FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.suppliers FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.supplier_product_links FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.coupons FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.payment_provider_settings FROM anon;

-- shipping_carriers is reference data: anon may read active carriers but never write them.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.shipping_carriers FROM anon;

-- Replace the broad public read policy on store_settings with an admin-only policy.
-- The storefront uses public_store_settings, so anonymous/public users do not need direct access.
DROP POLICY IF EXISTS "public read" ON public.store_settings;
CREATE POLICY "admin read store_settings" ON public.store_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Reload PostgREST schema cache so the new view and policies are exposed immediately.
NOTIFY pgrst, 'reload schema';
