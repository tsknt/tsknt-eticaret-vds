-- Faz 3A: marka kimligi, sanal POS yonetimi, detayli banka hesaplari,
-- WhatsApp iletisim ayarlari ve kargo firmasi ayarlari.
--
-- Idempotent: tekrar calistirilabilir (IF NOT EXISTS / ON CONFLICT / DROP ... IF EXISTS).
-- Tum yeni tablolarda RLS aktif; anon erisimi yoktur.

-- ---------------------------------------------------------------------------
-- 1) store_settings: logo, favicon, gonderici adresi, WhatsApp alanlari
--    (store_name zaten mevcut; bank_accounts JSONB oldugu icin yeni alanlar
--     uygulama tarafinda normalize edilir, DDL gerektirmez.)
-- ---------------------------------------------------------------------------
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS favicon_url text,
  ADD COLUMN IF NOT EXISTS sender_address text,
  ADD COLUMN IF NOT EXISTS whatsapp_phone text,
  ADD COLUMN IF NOT EXISTS whatsapp_floating_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_product_button_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_position text NOT NULL DEFAULT 'right',
  ADD COLUMN IF NOT EXISTS whatsapp_greeting text NOT NULL DEFAULT 'Merhaba, yardımcı olabilir misiniz?';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'store_settings_whatsapp_position_check') THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_whatsapp_position_check
      CHECK (whatsapp_position IN ('left', 'right'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'store_settings_whatsapp_phone_check') THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_whatsapp_phone_check
      CHECK (whatsapp_phone IS NULL OR whatsapp_phone ~ '^90[0-9]{10}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'store_settings_bank_accounts_array_check') THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_bank_accounts_array_check
      CHECK (jsonb_typeof(bank_accounts) = 'array');
  END IF;
END $$;

COMMENT ON COLUMN public.store_settings.bank_accounts IS
  'Havale/EFT hesaplari (JSON dizisi): bank_name, branch_name, branch_code, account_number, iban, swift_code, account_holder, currency (TL|USD|EUR).';

-- ---------------------------------------------------------------------------
-- 2) Sanal POS saglayici ayarlari (yalnizca admin; anahtarlar store_settings'te DEGIL)
--    Sunucu tarafi okur (service role). Bos alanlar process.env degerlerine duser.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_provider_settings (
  provider text PRIMARY KEY CHECK (provider IN ('iyzico', 'paytr')),
  merchant_id text NOT NULL DEFAULT '',
  merchant_key text NOT NULL DEFAULT '',
  merchant_salt text NOT NULL DEFAULT '',
  is_3d_required boolean NOT NULL DEFAULT true,
  is_test_mode boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.payment_provider_settings IS
  'PRIVATE: Sanal POS gizli anahtarlari. Yalnizca admin rolu ve service role erisebilir; istemciye asla donmez.';

ALTER TABLE public.payment_provider_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_provider_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_provider_settings TO authenticated;
GRANT ALL ON public.payment_provider_settings TO service_role;

DROP POLICY IF EXISTS "Admins manage payment provider settings" ON public.payment_provider_settings;
CREATE POLICY "Admins manage payment provider settings" ON public.payment_provider_settings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS payment_provider_settings_set_updated_at ON public.payment_provider_settings;
CREATE TRIGGER payment_provider_settings_set_updated_at
  BEFORE UPDATE ON public.payment_provider_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.payment_provider_settings (provider) VALUES ('iyzico'), ('paytr')
ON CONFLICT (provider) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3) Kargo firmalari (yalnizca admin; anlasma/API kodu gizlidir)
--    Varsayilan firmanin ucret ve baraji store_settings.shipping_fee /
--    free_shipping_threshold alanlarina trigger ile yansitilir; boylece
--    place_order ve checkout ayni kurali kullanmaya devam eder.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shipping_carriers (
  code text PRIMARY KEY CHECK (code IN ('yurtici', 'aras', 'mng_dhl', 'surat', 'ptt', 'hepsijet')),
  name text NOT NULL,
  api_code text NOT NULL DEFAULT '',
  fixed_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (fixed_fee >= 0),
  free_shipping_threshold numeric(12,2) NOT NULL DEFAULT 0 CHECK (free_shipping_threshold >= 0),
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.shipping_carriers IS
  'PRIVATE: Kargo firmasi anlasma/API kodlari ve ucret kurallari. Yalnizca admin erisir.';

ALTER TABLE public.shipping_carriers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shipping_carriers FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_carriers TO authenticated;
GRANT ALL ON public.shipping_carriers TO service_role;

DROP POLICY IF EXISTS "Admins manage shipping carriers" ON public.shipping_carriers;
CREATE POLICY "Admins manage shipping carriers" ON public.shipping_carriers
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.shipping_carriers (code, name, sort_order, fixed_fee, free_shipping_threshold, is_default)
SELECT c.code, c.name, c.sort_order,
  COALESCE((SELECT s.shipping_fee FROM public.store_settings s LIMIT 1), 79.90),
  COALESCE((SELECT s.free_shipping_threshold FROM public.store_settings s LIMIT 1), 750),
  c.is_default
FROM (VALUES
  ('yurtici', 'Yurtiçi Kargo', 1, true),
  ('aras', 'Aras Kargo', 2, false),
  ('mng_dhl', 'MNG/DHL', 3, false),
  ('surat', 'Sürat Kargo', 4, false),
  ('ptt', 'PTT Kargo', 5, false),
  ('hepsijet', 'HepsiJET', 6, false)
) AS c(code, name, sort_order, is_default)
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sync_default_shipping_carrier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_default AND NOT NEW.is_active THEN
    RAISE EXCEPTION 'Varsayilan kargo firmasi pasif yapilamaz';
  END IF;
  IF NEW.is_default THEN
    UPDATE public.shipping_carriers SET is_default = false
      WHERE code <> NEW.code AND is_default;
    UPDATE public.store_settings SET
      shipping_fee = NEW.fixed_fee,
      free_shipping_threshold = NEW.free_shipping_threshold
    WHERE id = (SELECT id FROM public.store_settings LIMIT 1);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipping_carriers_sync_default ON public.shipping_carriers;
CREATE TRIGGER shipping_carriers_sync_default
  AFTER INSERT OR UPDATE ON public.shipping_carriers
  FOR EACH ROW EXECUTE FUNCTION public.sync_default_shipping_carrier();

DROP TRIGGER IF EXISTS shipping_carriers_set_updated_at ON public.shipping_carriers;
CREATE TRIGGER shipping_carriers_set_updated_at
  BEFORE UPDATE ON public.shipping_carriers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
