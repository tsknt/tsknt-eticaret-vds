ALTER TABLE public.orders
  ADD COLUMN payment_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN cargo_company text,
  ADD COLUMN tracking_number text,
  ADD COLUMN coupon_code text,
  ADD COLUMN discount_amount numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.orders DROP CONSTRAINT orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check CHECK (status IN ('pending','confirmed','processing','shipped','delivered','cancelled','refunded'));
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN ('pending','paid','refunded','failed'));

ALTER TABLE public.store_settings ADD COLUMN shipping_fee numeric(12,2) NOT NULL DEFAULT 79.90;

-- Restock on cancel/refund, re-reserve when reactivated
CREATE OR REPLACE FUNCTION public.order_status_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  was_void boolean := OLD.status IN ('cancelled','refunded');
  is_void boolean := NEW.status IN ('cancelled','refunded');
  it record;
BEGIN
  IF is_void AND NOT was_void THEN
    UPDATE public.product_variants pv SET stock_quantity = pv.stock_quantity + oi.quantity
      FROM public.order_items oi WHERE oi.order_id = NEW.id AND oi.variant_id = pv.id;
  ELSIF was_void AND NOT is_void THEN
    FOR it IN SELECT oi.variant_id, oi.quantity, oi.title FROM public.order_items oi WHERE oi.order_id = NEW.id AND oi.variant_id IS NOT NULL LOOP
      UPDATE public.product_variants SET stock_quantity = stock_quantity - it.quantity
        WHERE id = it.variant_id AND stock_quantity >= it.quantity;
      IF NOT FOUND THEN RAISE EXCEPTION '% için yeterli stok yok, sipariş yeniden aktif edilemez', it.title; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_status_stock BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.order_status_stock();

-- Coupons
CREATE OR REPLACE FUNCTION public.coupon_discount(_code text, _subtotal numeric, _lock boolean DEFAULT false)
RETURNS TABLE (coupon_id uuid, code text, discount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.coupons%ROWTYPE;
BEGIN
  IF _lock THEN
    SELECT * INTO c FROM public.coupons WHERE upper(coupons.code) = upper(trim(_code)) FOR UPDATE;
  ELSE
    SELECT * INTO c FROM public.coupons WHERE upper(coupons.code) = upper(trim(_code));
  END IF;
  IF NOT FOUND OR NOT c.is_active THEN RAISE EXCEPTION 'Kupon kodu geçersiz'; END IF;
  IF c.expires_at IS NOT NULL AND c.expires_at < now() THEN RAISE EXCEPTION 'Kuponun süresi dolmuş'; END IF;
  IF c.usage_limit IS NOT NULL AND c.used_count >= c.usage_limit THEN RAISE EXCEPTION 'Kupon kullanım limiti dolmuş'; END IF;
  IF _subtotal < c.min_order_amount THEN RAISE EXCEPTION 'Bu kupon için minimum sepet tutarı % TL', c.min_order_amount; END IF;
  coupon_id := c.id; code := c.code;
  discount := CASE WHEN c.discount_type = 'percentage' THEN round(_subtotal * least(c.discount_value, 100) / 100, 2)
                   ELSE least(c.discount_value, _subtotal) END;
  RETURN NEXT;
END $$;
REVOKE EXECUTE ON FUNCTION public.coupon_discount(text, numeric, boolean) FROM PUBLIC, anon, authenticated;

-- Public check: subtotal recomputed from DB prices
CREATE OR REPLACE FUNCTION public.validate_coupon(_code text, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub numeric := 0; r record;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Geçersiz sepet'; END IF;
  SELECT coalesce(sum(coalesce(pv.price_override, p.base_price) * least(greatest((it->>'quantity')::int,1),99)),0) INTO v_sub
    FROM jsonb_array_elements(_items) it
    JOIN public.product_variants pv ON pv.id = (it->>'variant_id')::uuid
    JOIN public.products p ON p.id = pv.product_id;
  SELECT * INTO r FROM public.coupon_discount(_code, v_sub, false);
  RETURN jsonb_build_object('code', r.code, 'discount', r.discount, 'subtotal', v_sub);
END $$;
GRANT EXECUTE ON FUNCTION public.validate_coupon(text, jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int;
  v_payment text := coalesce(_customer->>'payment_method','cod');
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boş'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Çok fazla ürün'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF v_payment NOT IN ('cod','transfer','card_demo') THEN RAISE EXCEPTION 'Geçersiz ödeme yöntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, note, status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, left(_customer->>'note',500), 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
           p.id AS product_id, p.title, p.is_active,
           (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
      INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
    IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
    IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
    UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
    INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
    VALUES (v_order_id, v.product_id, v.id, v.title, concat_ws(' / ', v.color_name, v.size), v.img, v.price, q);
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  SELECT free_shipping_threshold, shipping_fee INTO v_threshold, v_fee FROM public.store_settings LIMIT 1;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;

-- Newsletter
CREATE TABLE public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT newsletter_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254)
);
CREATE UNIQUE INDEX newsletter_subscribers_email_key ON public.newsletter_subscribers (lower(email));
GRANT INSERT ON public.newsletter_subscribers TO anon, authenticated;
GRANT SELECT, DELETE ON public.newsletter_subscribers TO authenticated;
GRANT ALL ON public.newsletter_subscribers TO service_role;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone subscribe" ON public.newsletter_subscribers FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "admin read subscribers" ON public.newsletter_subscribers FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin delete subscribers" ON public.newsletter_subscribers FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Admin customers list
CREATE OR REPLACE FUNCTION public.admin_customers()
RETURNS TABLE (id uuid, email text, full_name text, phone text, created_at timestamptz, order_count bigint, revenue numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Yetkisiz'; END IF;
  RETURN QUERY
  SELECT p.id, u.email::text, p.full_name, p.phone, p.created_at,
         count(o.id), coalesce(sum(o.total_amount) FILTER (WHERE o.status NOT IN ('cancelled','refunded')), 0)
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.orders o ON o.user_id = p.id
  GROUP BY p.id, u.email ORDER BY p.created_at DESC;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_customers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_customers() TO authenticated;