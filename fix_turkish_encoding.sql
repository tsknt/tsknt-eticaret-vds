-- fix_turkish_encoding.sql
-- İlk kurulumdan kalan mojibake (Ã¼, Ã¶, Ã§, ÅŸ, Ä±, ÄŸ, Ãœ, Ã–, Ã‡, Åž, Ä°, Äž ...)
-- metinlerini doğru UTF-8 Türkçe karakterlere çevirir.
--
-- Kullanım (yerel Docker):
--   Get-Content fix_turkish_encoding.sql -Raw | docker exec -i supabase_db_amysjtemrewwadpklvxy psql -U postgres -d postgres
--
-- Betik idempotenttir: düzeltilecek metin yoksa hiçbir satırı değiştirmez.
-- Yalnızca bilinen mojibake dizileri değiştirilir; doğru Türkçe metne dokunulmaz.

SET client_encoding = 'UTF8';

-- Mojibake çözücü. Karakterler chr() ile yazıldığı için dosya kodlamasından bağımsızdır.
CREATE OR REPLACE FUNCTION pg_temp.fix_tr(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CASE WHEN input IS NULL THEN NULL ELSE
    replace(replace(replace(replace(replace(
    replace(replace(replace(replace(replace(
    replace(replace(replace(replace(replace(
    replace(replace(replace(replace(
      input,
      -- küçük harfler
      chr(195)||chr(188), chr(252)),  -- Ã¼ -> ü
      chr(195)||chr(182), chr(246)),  -- Ã¶ -> ö
      chr(195)||chr(167), chr(231)),  -- Ã§ -> ç
      chr(197)||chr(376), chr(351)),  -- ÅŸ -> ş (CP1252)
      chr(197)||chr(159), chr(351)),  -- ÅŸ -> ş (Latin-1 kontrol)
      chr(196)||chr(177), chr(305)),  -- Ä± -> ı
      chr(196)||chr(376), chr(287)),  -- ÄŸ -> ğ (CP1252)
      chr(196)||chr(159), chr(287)),  -- ÄŸ -> ğ (Latin-1 kontrol)
      -- büyük harfler
      chr(195)||chr(339), chr(220)),  -- Ãœ -> Ü (CP1252)
      chr(195)||chr(156), chr(220)),  -- Ãœ -> Ü (Latin-1 kontrol)
      chr(195)||chr(8211), chr(214)), -- Ã– -> Ö (CP1252)
      chr(195)||chr(150), chr(214)),  -- Ã– -> Ö (Latin-1 kontrol)
      chr(195)||chr(8225), chr(199)), -- Ã‡ -> Ç (CP1252)
      chr(195)||chr(135), chr(199)),  -- Ã‡ -> Ç (Latin-1 kontrol)
      chr(197)||chr(382), chr(350)),  -- Åž -> Ş (CP1252)
      chr(197)||chr(158), chr(350)),  -- Åž -> Ş (Latin-1 kontrol)
      chr(196)||chr(176), chr(304)),  -- Ä° -> İ
      chr(196)||chr(382), chr(286)),  -- Äž -> Ğ (CP1252)
      chr(196)||chr(158), chr(286))   -- Äž -> Ğ (Latin-1 kontrol)
  END;
$fn$;

DO $$
DECLARE
  spec record;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      -- store_settings
      ('store_settings', 'store_name',                'text'),
      ('store_settings', 'announcement_text',         'text'),
      ('store_settings', 'paytr_link_description',    'text'),
      ('store_settings', 'sender_address',            'text'),
      ('store_settings', 'whatsapp_greeting',         'text'),
      ('store_settings', 'email_from_name',           'text'),
      ('store_settings', 'marketing_from_address',    'text'),
      ('store_settings', 'geliver_specific_carrier',  'text'),
      ('store_settings', 'theme_config',              'jsonb'),
      ('store_settings', 'homepage_config',           'jsonb'),
      ('store_settings', 'homepage_sections',         'jsonb'),
      ('store_settings', 'bank_accounts',             'jsonb'),
      -- navigation_menus
      ('navigation_menus', 'title',      'text'),
      ('navigation_menus', 'badge_text', 'text'),
      ('navigation_menus', 'url',        'text'),
      -- pages
      ('pages', 'title',   'text'),
      ('pages', 'content', 'text'),
      -- categories
      ('categories', 'name', 'text'),
      -- banners
      ('banners', 'title',       'text'),
      ('banners', 'subtitle',    'text'),
      ('banners', 'button_text', 'text'),
      ('banners', 'content',     'jsonb'),
      -- blog_posts
      ('blog_posts', 'title',   'text'),
      ('blog_posts', 'excerpt', 'text'),
      ('blog_posts', 'content', 'text'),
      ('blog_posts', 'tag',     'text'),
      ('blog_posts', 'author',  'text'),
      -- products
      ('products', 'title',           'text'),
      ('products', 'description',     'text'),
      ('products', 'brand',           'text'),
      ('products', 'option_label',    'text'),
      ('products', 'specifications',  'jsonb'),
      -- shipping / campaigns / profiles
      ('shipping_carriers', 'name', 'text'),
      ('campaigns', 'name',         'text'),
      ('campaigns', 'target_brand', 'text'),
      ('profiles', 'full_name',     'text')
    ) AS t(tbl, col, kind)
  LOOP
    IF spec.kind = 'jsonb' THEN
      EXECUTE format(
        'UPDATE public.%I SET %I = pg_temp.fix_tr(%I::text)::jsonb WHERE %I::text IS DISTINCT FROM pg_temp.fix_tr(%I::text)',
        spec.tbl, spec.col, spec.col, spec.col, spec.col
      );
    ELSE
      EXECUTE format(
        'UPDATE public.%I SET %I = pg_temp.fix_tr(%I) WHERE %I IS DISTINCT FROM pg_temp.fix_tr(%I)',
        spec.tbl, spec.col, spec.col, spec.col, spec.col
      );
    END IF;
  END LOOP;
END $$;

-- PostgREST şema önbelleğini tazele (veri değiştiyse hemen yansısın).
NOTIFY pgrst, 'reload schema';
