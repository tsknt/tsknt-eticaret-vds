CREATE TABLE public.navigation_menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_location TEXT NOT NULL CHECK (menu_location IN ('header', 'footer')),
  title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '/',
  parent_id UUID REFERENCES public.navigation_menus(id) ON DELETE CASCADE,
  image_url TEXT,
  badge_text TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.navigation_menus TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.navigation_menus TO authenticated;
GRANT ALL ON public.navigation_menus TO service_role;

ALTER TABLE public.navigation_menus ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read active navigation menus"
ON public.navigation_menus FOR SELECT
TO anon, authenticated
USING (is_active = TRUE);

CREATE POLICY "Admins can read all navigation menus"
ON public.navigation_menus FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can insert navigation menus"
ON public.navigation_menus FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can update navigation menus"
ON public.navigation_menus FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can delete navigation menus"
ON public.navigation_menus FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE INDEX navigation_menus_location_sort_idx ON public.navigation_menus(menu_location, is_active, sort_order);
CREATE INDEX navigation_menus_parent_idx ON public.navigation_menus(parent_id, sort_order);

CREATE OR REPLACE FUNCTION public.validate_navigation_menu_depth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_parent UUID;
  parent_location TEXT;
  current_depth INTEGER := 1;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Bir menü kendi üst öğesi olamaz.';
  END IF;
  current_parent := NEW.parent_id;
  WHILE current_parent IS NOT NULL LOOP
    current_depth := current_depth + 1;
    IF current_depth > 3 THEN
      RAISE EXCEPTION 'Menüler en fazla 3 seviyeli olabilir.';
    END IF;
    SELECT parent_id, menu_location
      INTO current_parent, parent_location
      FROM public.navigation_menus
      WHERE id = current_parent;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Seçilen üst menü bulunamadı.';
    END IF;
    IF parent_location <> NEW.menu_location THEN
      RAISE EXCEPTION 'Üst menü aynı konumda olmalıdır.';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_navigation_menu_depth_trigger
BEFORE INSERT OR UPDATE ON public.navigation_menus
FOR EACH ROW EXECUTE FUNCTION public.validate_navigation_menu_depth();

INSERT INTO public.navigation_menus
  (id, menu_location, title, url, parent_id, image_url, badge_text, sort_order, is_active)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'header', 'Ana Sayfa', '/', NULL, NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000002', 'header', 'Mağaza', '/shop', NULL, NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000003', 'header', 'Koleksiyonlar', '/shop', NULL, 'https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-banner-01.jpg?v=1660279624', NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000004', 'header', 'Blog', '/blog', NULL, NULL, NULL, 3, TRUE),
  ('10000000-0000-4000-8000-000000000005', 'header', 'İletişim', '/contact', NULL, NULL, NULL, 4, TRUE),
  ('10000000-0000-4000-8000-000000000011', 'header', 'Yeni Gelenler', '/shop', '10000000-0000-4000-8000-000000000003', NULL, 'Yeni', 0, TRUE),
  ('10000000-0000-4000-8000-000000000012', 'header', 'İndirimli Ürünler', '/shop', '10000000-0000-4000-8000-000000000003', NULL, 'İndirim', 1, TRUE),
  ('10000000-0000-4000-8000-000000000013', 'header', 'Tüm Koleksiyon', '/shop', '10000000-0000-4000-8000-000000000003', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000021', 'header', 'Kadın Seçkisi', '/shop', '10000000-0000-4000-8000-000000000011', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000022', 'header', 'Erkek Seçkisi', '/shop', '10000000-0000-4000-8000-000000000011', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000101', 'footer', 'Alışveriş', '/shop', NULL, NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000102', 'footer', 'Bilgi', '/contact', NULL, NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000103', 'footer', 'Müşteri Hizmetleri', '/contact', NULL, NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000111', 'footer', 'Mağaza', '/shop', '10000000-0000-4000-8000-000000000101', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000112', 'footer', 'Favoriler', '/favorites', '10000000-0000-4000-8000-000000000101', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000113', 'footer', 'Sipariş Takibi', '/track-order', '10000000-0000-4000-8000-000000000101', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000121', 'footer', 'Blog', '/blog', '10000000-0000-4000-8000-000000000102', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000122', 'footer', 'Hakkımızda', '/contact', '10000000-0000-4000-8000-000000000102', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000123', 'footer', 'İletişim', '/contact', '10000000-0000-4000-8000-000000000102', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000131', 'footer', 'Hesabım', '/account', '10000000-0000-4000-8000-000000000103', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000132', 'footer', 'Müşteri Desteği', '/contact', '10000000-0000-4000-8000-000000000103', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000133', 'footer', 'İade & Değişim', '/contact', '10000000-0000-4000-8000-000000000103', NULL, NULL, 2, TRUE);

ALTER TABLE public.store_settings ADD COLUMN homepage_sections JSONB;
COMMENT ON COLUMN public.store_settings.homepage_sections IS 'Ordered, repeatable homepage section instances with title, category and product-count settings.';