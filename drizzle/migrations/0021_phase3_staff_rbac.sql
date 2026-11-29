CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role public.app_role, _enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Rol yönetimi için tam yönetici yetkisi gerekir';
  END IF;
  IF _role NOT IN ('admin', 'order_manager', 'catalog_editor') THEN
    RAISE EXCEPTION 'Bu rol personel rolü olarak atanamaz';
  END IF;
  IF _user_id = auth.uid() AND _role = 'admin' AND NOT _enabled THEN
    RAISE EXCEPTION 'Kendi yönetici yetkinizi kaldıramazsınız';
  END IF;
  IF _enabled THEN
    INSERT INTO public.user_roles(user_id, role) VALUES (_user_id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_user_role(uuid, public.app_role, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.set_admin_role(_user_id uuid, _make_admin boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.set_user_role(_user_id, 'admin', _make_admin);
END;
$$;

CREATE OR REPLACE FUNCTION public.manage_order(
  _order_id uuid,
  _status text,
  _payment_status text,
  _cargo_company text,
  _tracking_number text,
  _payment_link text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_is_admin boolean := public.has_role(auth.uid(), 'admin');
  v_is_order_manager boolean := public.has_role(auth.uid(), 'order_manager');
BEGIN
  IF NOT v_is_admin AND NOT v_is_order_manager THEN
    RAISE EXCEPTION 'Sipariş güncelleme yetkiniz yok';
  END IF;
  IF _status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Geçersiz sipariş durumu';
  END IF;
  IF _payment_status NOT IN ('pending', 'paid', 'failed', 'refunded') THEN
    RAISE EXCEPTION 'Geçersiz ödeme durumu';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sipariş bulunamadı'; END IF;
  IF NOT v_is_admin AND (
    v_order.payment_status IS DISTINCT FROM _payment_status OR
    v_order.payment_link IS DISTINCT FROM _payment_link
  ) THEN
    RAISE EXCEPTION 'Sipariş yöneticisi ödeme bilgilerini değiştiremez';
  END IF;
  UPDATE public.orders SET
    status = _status,
    payment_status = CASE WHEN v_is_admin THEN _payment_status ELSE payment_status END,
    cargo_company = NULLIF(TRIM(COALESCE(_cargo_company, '')), ''),
    tracking_number = NULLIF(TRIM(COALESCE(_tracking_number, '')), ''),
    payment_link = CASE WHEN v_is_admin THEN _payment_link ELSE payment_link END,
    updated_at = now()
  WHERE id = _order_id;
END;
$$;
REVOKE ALL ON FUNCTION public.manage_order(uuid, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_order(uuid, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_order(uuid, text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.update_homepage_sections(_sections jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') AND NOT public.has_role(auth.uid(), 'catalog_editor') THEN
    RAISE EXCEPTION 'Ana sayfa bölümlerini düzenleme yetkiniz yok';
  END IF;
  IF jsonb_typeof(_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(_sections) > 50 THEN
    RAISE EXCEPTION 'Ana sayfa bölümleri geçersiz';
  END IF;
  UPDATE public.store_settings SET homepage_sections = _sections
  WHERE id = (SELECT id FROM public.store_settings LIMIT 1);
  IF NOT FOUND THEN RAISE EXCEPTION 'Mağaza ayarları bulunamadı'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_homepage_sections(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_homepage_sections(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_homepage_sections(jsonb) TO service_role;

CREATE POLICY "Order managers read orders" ON public.orders FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'order_manager'));
CREATE POLICY "Order managers read order items" ON public.order_items FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'order_manager'));
CREATE POLICY "Order managers read abandoned carts" ON public.abandoned_carts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'order_manager'));
CREATE POLICY "Order managers read messages" ON public.contact_messages FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'order_manager'));

CREATE POLICY "Catalog editors manage products" ON public.products FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage product images" ON public.product_images FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage product variants" ON public.product_variants FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage product costs" ON public.product_costs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage categories" ON public.categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage banners" ON public.banners FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage blog posts" ON public.blog_posts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "Catalog editors manage pages" ON public.pages FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'catalog_editor')) WITH CHECK (public.has_role(auth.uid(), 'catalog_editor'));

CREATE POLICY "product images catalog insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "product images catalog update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'catalog_editor'))
  WITH CHECK (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'catalog_editor'));
CREATE POLICY "product images catalog delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'catalog_editor'));