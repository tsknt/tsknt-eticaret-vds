-- Idempotent seed for shipping_carriers. Ensures the admin "Kargo Firmaları"
-- table always has rows even if the initial seed migration was skipped or the
-- table was truncated.
INSERT INTO public.shipping_carriers
  (code, name, api_code, fixed_fee, free_shipping_threshold, is_active, is_default, sort_order)
VALUES
  ('yurtici', 'Yurtiçi Kargo', '', 79.90, 750, true, true, 1),
  ('aras', 'Aras Kargo', '', 79.90, 750, true, false, 2),
  ('mng_dhl', 'MNG/DHL', '', 79.90, 750, true, false, 3),
  ('surat', 'Sürat Kargo', '', 79.90, 750, true, false, 4),
  ('ptt', 'PTT Kargo', '', 79.90, 750, true, false, 5),
  ('hepsijet', 'HepsiJET', '', 79.90, 750, true, false, 6)
ON CONFLICT (code) DO NOTHING;

-- Geliver.io integration settings on the single store_settings row.
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS geliver_api_token text,
  ADD COLUMN IF NOT EXISTS geliver_sender_address_id text,
  ADD COLUMN IF NOT EXISTS geliver_strategy text NOT NULL DEFAULT 'cheapest',
  ADD COLUMN IF NOT EXISTS geliver_specific_carrier text;

COMMENT ON COLUMN public.store_settings.geliver_api_token IS 'Geliver.io API token (server-only)';
COMMENT ON COLUMN public.store_settings.geliver_sender_address_id IS 'Geliver.io sender address identifier';
COMMENT ON COLUMN public.store_settings.geliver_strategy IS 'cheapest | specific | manual';
COMMENT ON COLUMN public.store_settings.geliver_specific_carrier IS 'Carrier code when strategy is specific';
