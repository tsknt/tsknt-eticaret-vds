
CREATE TYPE public.app_role AS ENUM ('admin', 'customer');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text, phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "own roles read" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name) VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'customer');
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper: SELECT public.grant_admin_by_email('x@y.com'); (only via backend SQL)
CREATE OR REPLACE FUNCTION public.grant_admin_by_email(_email text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  SELECT id, 'admin' FROM auth.users WHERE lower(email) = lower(_email)
  ON CONFLICT DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION public.grant_admin_by_email(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL, slug text NOT NULL UNIQUE,
  parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  image_url text, is_active boolean NOT NULL DEFAULT true, sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  title text NOT NULL, slug text NOT NULL UNIQUE, description text,
  base_price numeric(12,2) NOT NULL DEFAULT 0, compare_at_price numeric(12,2),
  sku text, is_featured boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  color_name text, color_hex text, size text,
  stock_quantity int NOT NULL DEFAULT 0, price_override numeric(12,2), sku text
);
CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url text NOT NULL, sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL CHECK (section IN ('hero_slider','promo_grid','editorial')),
  subtitle text, title text, button_text text, link_url text, image_url text,
  is_active boolean NOT NULL DEFAULT true, sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  discount_type text NOT NULL CHECK (discount_type IN ('percentage','fixed')),
  discount_value numeric(12,2) NOT NULL, min_order_amount numeric(12,2) NOT NULL DEFAULT 0,
  usage_limit int, used_count int NOT NULL DEFAULT 0, expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.store_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name text NOT NULL DEFAULT 'MaÄŸazam', currency text NOT NULL DEFAULT 'TRY',
  free_shipping_threshold numeric(12,2) NOT NULL DEFAULT 0,
  announcement_text text, contact_email text, contact_phone text
);
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE DEFAULT ('SP-' || to_char(now(),'YYMMDD') || '-' || substr(gen_random_uuid()::text,1,6)),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_name text NOT NULL, customer_email text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','shipped','delivered','cancelled')),
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER orders_updated BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Public catalog tables
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['categories','products','product_variants','product_images','banners','store_settings'] LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "public read" ON public.%I FOR SELECT TO anon, authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "admin insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),''admin''))', t);
    EXECUTE format('CREATE POLICY "admin update" ON public.%I FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),''admin'')) WITH CHECK (public.has_role(auth.uid(),''admin''))', t);
    EXECUTE format('CREATE POLICY "admin delete" ON public.%I FOR DELETE TO authenticated USING (public.has_role(auth.uid(),''admin''))', t);
  END LOOP;
END $$;

-- Admin-only: coupons
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin all coupons" ON public.coupons FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- Orders: owner reads own, admin all
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own orders read" ON public.orders FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin write orders" ON public.orders FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

INSERT INTO public.store_settings (store_name, currency, free_shipping_threshold, announcement_text) VALUES ('MaÄŸazam','TRY',750,'750 TL Ã¼zeri kargo bedava');
INSERT INTO public.orders (customer_name, customer_email, status, total_amount, created_at) VALUES
 ('AyÅŸe YÄ±lmaz','ayse@example.com','pending',1249.90, now() - interval '2 hours'),
 ('Mehmet Kaya','mehmet@example.com','processing',589.00, now() - interval '5 hours'),
 ('Zeynep Demir','zeynep@example.com','shipped',2340.50, now() - interval '1 day'),
 ('Can Ã–ztÃ¼rk','can@example.com','delivered',799.00, now() - interval '2 days'),
 ('Elif Åahin','elif@example.com','pending',1599.00, now() - interval '3 days');

CREATE POLICY "product images admin insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "product images admin update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "product images admin delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "product images public read" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'product-images');

ALTER TABLE public.orders
  ADD COLUMN customer_phone text,
  ADD COLUMN shipping_address text,
  ADD COLUMN city text,
  ADD COLUMN payment_method text NOT NULL DEFAULT 'cod',
  ADD COLUMN subtotal numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN shipping_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN note text;

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  title text NOT NULL,
  variant_label text,
  image_url text,
  unit_price numeric(12,2) NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order items read" ON public.order_items FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid())
);

-- Shipping fee applied below the free-shipping threshold
CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_order_id uuid;
  v_number text;
  v_subtotal numeric(12,2) := 0;
  v_threshold numeric(12,2);
  v_shipping numeric(12,2);
  it jsonb;
  v record;
  q int;
  v_payment text := coalesce(_customer->>'payment_method','cod');
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF v_payment NOT IN ('cod','transfer','card_demo') THEN RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, note, status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, left(_customer->>'note',500), 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
           p.id AS product_id, p.title, p.is_active,
           (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
      INTO v
      FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
    IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
    IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
    UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
    INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
    VALUES (v_order_id, v.product_id, v.id, v.title, concat_ws(' / ', v.color_name, v.size), v.img, v.price, q);
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  SELECT free_shipping_threshold INTO v_threshold FROM public.store_settings LIMIT 1;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE 79.90 END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, total_amount = v_subtotal + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_number', v_number, 'total', v_subtotal + v_shipping);
END $$;
REVOKE EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated;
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
      IF NOT FOUND THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok, sipariÅŸ yeniden aktif edilemez', it.title; END IF;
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
  IF NOT FOUND OR NOT c.is_active THEN RAISE EXCEPTION 'Kupon kodu geÃ§ersiz'; END IF;
  IF c.expires_at IS NOT NULL AND c.expires_at < now() THEN RAISE EXCEPTION 'Kuponun sÃ¼resi dolmuÅŸ'; END IF;
  IF c.usage_limit IS NOT NULL AND c.used_count >= c.usage_limit THEN RAISE EXCEPTION 'Kupon kullanÄ±m limiti dolmuÅŸ'; END IF;
  IF _subtotal < c.min_order_amount THEN RAISE EXCEPTION 'Bu kupon iÃ§in minimum sepet tutarÄ± % TL', c.min_order_amount; END IF;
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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;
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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF v_payment NOT IN ('cod','transfer','card_demo') THEN RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, note, status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, left(_customer->>'note',500), 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
           p.id AS product_id, p.title, p.is_active,
           (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
      INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
    IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
    IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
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
ALTER TABLE public.products
  ADD COLUMN has_variants boolean NOT NULL DEFAULT true,
  ADD COLUMN stock_quantity integer NOT NULL DEFAULT 0,
  ADD COLUMN option_label text NOT NULL DEFAULT 'Beden',
  ADD COLUMN specifications jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.products ADD CONSTRAINT products_stock_nonneg CHECK (stock_quantity >= 0);
ALTER TABLE public.products ADD CONSTRAINT products_specs_array CHECK (jsonb_typeof(specifications) = 'array');
ALTER TABLE public.product_variants ALTER COLUMN color_name DROP NOT NULL;
ALTER TABLE public.product_variants ALTER COLUMN size DROP NOT NULL;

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
    UPDATE public.products p SET stock_quantity = p.stock_quantity + s.q
      FROM (SELECT product_id, sum(quantity) q FROM public.order_items WHERE order_id = NEW.id AND variant_id IS NULL GROUP BY product_id) s
      WHERE p.id = s.product_id AND NOT p.has_variants;
  ELSIF was_void AND NOT is_void THEN
    FOR it IN SELECT oi.variant_id, oi.product_id, oi.quantity, oi.title FROM public.order_items oi WHERE oi.order_id = NEW.id LOOP
      IF it.variant_id IS NOT NULL THEN
        UPDATE public.product_variants SET stock_quantity = stock_quantity - it.quantity WHERE id = it.variant_id AND stock_quantity >= it.quantity;
        IF NOT FOUND THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok, sipariÅŸ yeniden aktif edilemez', it.title; END IF;
      ELSIF it.product_id IS NOT NULL THEN
        UPDATE public.products SET stock_quantity = stock_quantity - it.quantity WHERE id = it.product_id AND NOT has_variants AND stock_quantity >= it.quantity;
        IF NOT FOUND AND EXISTS (SELECT 1 FROM public.products WHERE id = it.product_id AND NOT has_variants) THEN
          RAISE EXCEPTION '% iÃ§in yeterli stok yok, sipariÅŸ yeniden aktif edilemez', it.title;
        END IF;
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.validate_coupon(_code text, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub numeric := 0; r record;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;
  SELECT coalesce(sum(
      CASE WHEN it ? 'variant_id' AND it->>'variant_id' IS NOT NULL
        THEN (SELECT coalesce(pv.price_override, p.base_price) FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id WHERE pv.id = (it->>'variant_id')::uuid)
        ELSE (SELECT p.base_price FROM public.products p WHERE p.id = (it->>'product_id')::uuid AND NOT p.has_variants) END
      * least(greatest((it->>'quantity')::int,1),99)), 0) INTO v_sub
    FROM jsonb_array_elements(_items) it;
  SELECT * INTO r FROM public.coupon_discount(_code, v_sub, false);
  RETURN jsonb_build_object('code', r.code, 'discount', r.discount, 'subtotal', v_sub);
END $$;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int;
  v_payment text := coalesce(_customer->>'payment_method','cod');
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF v_payment NOT IN ('cod','transfer','card_demo') THEN RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, note, status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, left(_customer->>'note',500), 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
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
ALTER TABLE public.store_settings ADD COLUMN theme_config jsonb NOT NULL DEFAULT '{
  "preset_name": "hongo-minimal",
  "colors": {"primary": "#1A1A1A", "accent": "#D9383A", "background": "#FFFFFF", "surface": "#F7F6F2", "text": "#1A1A1A"},
  "typography": {"headingFont": "Plus Jakarta Sans", "bodyFont": "Inter"},
  "layout": {"borderRadius": "0px", "productAspectRatio": "3/4", "gridColumns": 5, "headerStyle": "centered-logo", "heroHeight": "full"},
  "sections_visibility": {"showTrustBadges": true, "showCategories": true, "showEditorialBanner": true, "showDealOfTheDay": true, "showBlog": true}
}'::jsonb;
ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_theme_object CHECK (jsonb_typeof(theme_config) = 'object');
CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT 'Ev',
  full_name text NOT NULL,
  phone text NOT NULL,
  city text NOT NULL,
  district text NOT NULL DEFAULT '',
  address_line text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_addresses_user_idx ON public.customer_addresses(user_id);
CREATE UNIQUE INDEX customer_addresses_one_default ON public.customer_addresses(user_id) WHERE is_default;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_addresses TO authenticated;
GRANT ALL ON public.customer_addresses TO service_role;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own addresses select" ON public.customer_addresses FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own addresses insert" ON public.customer_addresses FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own addresses update" ON public.customer_addresses FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own addresses delete" ON public.customer_addresses FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);
CREATE INDEX wishlists_product_idx ON public.wishlists(product_id);
GRANT SELECT, INSERT, DELETE ON public.wishlists TO authenticated;
GRANT ALL ON public.wishlists TO service_role;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own wishlist select" ON public.wishlists FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own wishlist insert" ON public.wishlists FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own wishlist delete" ON public.wishlists FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.track_order(_order_number text, _email text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status,
    'cargo_company', o.cargo_company, 'tracking_number', o.tracking_number,
    'created_at', o.created_at, 'updated_at', o.updated_at, 'total_amount', o.total_amount,
    'city', o.city,
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('title', i.title, 'variant_label', i.variant_label, 'quantity', i.quantity, 'image_url', i.image_url))
                       FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o
  WHERE upper(o.order_number) = upper(trim(_order_number))
    AND o.customer_email IS NOT NULL
    AND lower(o.customer_email) = lower(trim(_email))
    AND length(trim(_email)) > 3
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.track_order(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_order(text, text) TO anon, authenticated;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_provider text, ADD COLUMN IF NOT EXISTS payment_token text;
CREATE INDEX IF NOT EXISTS orders_payment_token_idx ON public.orders(payment_token);
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'off' CHECK (payment_provider IN ('off','iyzico','paytr')),
  ADD COLUMN IF NOT EXISTS payment_test_mode boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS cod_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS transfer_enabled boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;
CREATE OR REPLACE FUNCTION public.set_admin_role(_user_id uuid, _make_admin boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Bu iÅŸlem iÃ§in yÃ¶netici yetkisi gerekir'; END IF;
  IF _user_id = auth.uid() AND NOT _make_admin THEN RAISE EXCEPTION 'Kendi yÃ¶netici yetkinizi kaldÄ±ramazsÄ±nÄ±z'; END IF;
  IF _make_admin THEN
    INSERT INTO public.user_roles(user_id, role) SELECT _user_id, 'admin'
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role='admin');
  ELSE
    DELETE FROM public.user_roles WHERE user_id=_user_id AND role='admin';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_admin_role(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_admin_role(uuid, boolean) TO authenticated;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_link text;
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS paytr_link_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS paytr_link_description text NOT NULL DEFAULT 'SipariÅŸiniz oluÅŸturulduktan sonra gÃ¼venli PayTR Ã¶deme linkiniz WhatsApp/E-posta ile iletilecektir.';

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;
CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending')
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;
ALTER TABLE public.banners DROP CONSTRAINT IF EXISTS banners_section_check;
ALTER TABLE public.banners ADD CONSTRAINT banners_section_check CHECK (section = ANY (ARRAY['hero_slider','promo_grid','editorial','collection_grid','editorial_banner','brand_strip','deal_of_day','instagram_gallery']));
ALTER TABLE public.banners
  ADD COLUMN IF NOT EXISTS mobile_image_url text,
  ADD COLUMN IF NOT EXISTS content jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS homepage_config jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  excerpt text NOT NULL DEFAULT '',
  tag text NOT NULL DEFAULT 'Moda',
  author text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  published_at date NOT NULL DEFAULT CURRENT_DATE,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.blog_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blog_posts TO authenticated;
GRANT ALL ON public.blog_posts TO service_role;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can read active blog posts" ON public.blog_posts FOR SELECT TO anon, authenticated USING (is_active = true);
CREATE POLICY "Admins manage blog posts" ON public.blog_posts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

UPDATE public.banners SET subtitle='Bu ay 299 TLâ€™den baÅŸlayanlar', title='Yaz
KabanÄ±', button_text='Koleksiyonu keÅŸfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-01.jpg?v=1660279624&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-01.jpg?v=1685515621&width=1000', is_active=true WHERE id='b5de06c5-8029-40a4-9739-fae0fb16757a';
UPDATE public.banners SET subtitle='Bu ay 299 TLâ€™den baÅŸlayanlar', title='HÄ±rka
Sezonu', button_text='Koleksiyonu keÅŸfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-02.jpg?v=1679040707&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-02.jpg?v=1685515621&width=1000', is_active=true WHERE id='e46f5f47-27c1-4350-acee-362c10b889b0';
UPDATE public.banners SET subtitle='Bu ay 299 TLâ€™den baÅŸlayanlar', title='Yeni Sezon
Triko', button_text='Koleksiyonu keÅŸfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-03.jpg?v=1679041258&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-03.jpg?v=1685515621&width=1000', is_active=true WHERE id='a890523f-a46d-4e2c-ae06-192e926415f5';

INSERT INTO public.banners (id,section,sort_order,title,subtitle,button_text,link_url,image_url,is_active,content) VALUES
('10000000-0000-4000-8000-000000000001','collection_grid',0,'Yaz
Koleksiyonu','SON TASARIMLAR','Åimdi keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-01.jpg?v=1679034110&width=1200',true,'{"layout":"wide"}'),
('10000000-0000-4000-8000-000000000002','collection_grid',1,'KadÄ±n
Koleksiyonu','%20''YE VARAN Ä°NDÄ°RÄ°M','Åimdi keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-02.jpg?v=1679034111&width=1200',true,'{"layout":"tall"}'),
('10000000-0000-4000-8000-000000000003','collection_grid',2,'Erkek
Sweatshirt','SEZONUN FAVORÄ°SÄ°','Åimdi keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-03.jpg?v=1672923495&width=800',true,'{"layout":"small"}'),
('10000000-0000-4000-8000-000000000004','collection_grid',3,'','','Åimdi keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-04.jpg?v=1660279624&width=800',true,'{"layout":"small","image_only":true}'),
('10000000-0000-4000-8000-000000000011','editorial_banner',0,'Yeni sezon
kÄ±ÅŸ koleksiyonu','TASARIMCI KIÅ KOLEKSÄ°YONU','Koleksiyonu keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-05.jpg?v=1660279624&width=1200',true,'{"description":"Yeni sezonun zamansÄ±z parÃ§alarÄ±nÄ± keÅŸfedin. Ã–zenli dokular, modern kesimler ve her gÃ¼n birlikte giyebileceÄŸiniz tasarÄ±mlar."}'),
('10000000-0000-4000-8000-000000000021','brand_strip',0,'Hatson Handmade','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-01.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000022','brand_strip',1,'Nomad Creative Agency','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-02.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000023','brand_strip',2,'White Ink','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-03.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000024','brand_strip',3,'Nomad Studio London','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-04.png?v=1660279624',true,'{}'),
('10000000-0000-4000-8000-000000000031','deal_of_day',0,'GÃ¼nÃ¼n FÄ±rsatÄ±!','SÄ°PARÄ°ÅÄ°NÄ°ZDE %30 Ä°NDÄ°RÄ°M','Koleksiyonu keÅŸfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-07.jpg?v=1669268267',true,'{"ends_at":"2026-12-31T20:59:59.000Z"}'),
('10000000-0000-4000-8000-000000000041','instagram_gallery',0,'Instagram gÃ¶rseli 1','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-06_cf366fcc-6d1c-4a8b-b0f7-4baa7a1de494.jpg?v=1660125059&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000042','instagram_gallery',1,'Instagram gÃ¶rseli 2','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-05.jpg?v=1669798338&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000043','instagram_gallery',2,'Instagram gÃ¶rseli 3','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-15.jpg?v=1660124983&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000044','instagram_gallery',3,'Instagram gÃ¶rseli 4','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-01.jpg?v=1660125035&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000045','instagram_gallery',4,'Instagram gÃ¶rseli 5','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-04.jpg?v=1660125022&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000046','instagram_gallery',5,'Instagram gÃ¶rseli 6','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-08.jpg?v=1660125015&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000047','instagram_gallery',6,'Instagram gÃ¶rseli 7','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-14.jpg?v=1672220412&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000048','instagram_gallery',7,'Instagram gÃ¶rseli 8','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-02-c.jpg?v=1672654525&width=600',true,'{}')
ON CONFLICT (id) DO UPDATE SET section=EXCLUDED.section,sort_order=EXCLUDED.sort_order,title=EXCLUDED.title,subtitle=EXCLUDED.subtitle,button_text=EXCLUDED.button_text,link_url=EXCLUDED.link_url,image_url=EXCLUDED.image_url,is_active=EXCLUDED.is_active,content=EXCLUDED.content;

INSERT INTO public.blog_posts (id,slug,title,excerpt,tag,author,image_url,published_at,sort_order) VALUES
('20000000-0000-4000-8000-000000000001','kadina-guven-veren-tasarimlar','KadÄ±nlarÄ±n kendine gÃ¼venmesi iÃ§in tasarlÄ±yorum.','KadÄ±nlarÄ±n kendini Ã¶zgÃ¼r ve gÃ¼Ã§lÃ¼ hissetmesini saÄŸlayan tasarÄ±m yaklaÅŸÄ±mÄ±.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-01.jpg?v=1671784111&width=1000','2022-08-09',0),
('20000000-0000-4000-8000-000000000002','midi-etek-kombin-rehberi','Midi etekler hakkÄ±nda bildiklerim ve kombin Ã¶nerileri.','Midi etekleri farklÄ± mevsimlerde ve stillerde kullanmanÄ±n yollarÄ±.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-02_bf2b8e16-a54f-42c4-b281-3b4c894330d2.jpg?v=1671784194&width=1000','2022-08-09',1),
('20000000-0000-4000-8000-000000000003','tasarim-ve-stil','Bir tasarÄ±mcÄ±, tasarÄ±mÄ±nÄ± taÅŸÄ±yan yÄ±ldÄ±z kadar iyidir.','TasarÄ±m, kiÅŸisel stil ve doÄŸru parÃ§alarÄ±n birlikte yarattÄ±ÄŸÄ± etki.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-05_ba78ae86-4e1c-4d32-83e8-c04026932974.jpg?v=1671784263&width=1000','2022-08-09',2)
ON CONFLICT (id) DO UPDATE SET slug=EXCLUDED.slug,title=EXCLUDED.title,excerpt=EXCLUDED.excerpt,tag=EXCLUDED.tag,author=EXCLUDED.author,image_url=EXCLUDED.image_url,published_at=EXCLUDED.published_at,sort_order=EXCLUDED.sort_order,is_active=true;

UPDATE public.store_settings SET
 theme_config='{"preset_name":"hongo-minimal","colors":{"primary":"#262626","accent":"#E7C300","sale":"#00B67A","background":"#FFFFFF","surface":"#F7F7F7","text":"#262626"},"typography":{"headingFont":"Jost","bodyFont":"Jost"},"layout":{"borderRadius":"0px","productAspectRatio":"3/4","gridColumns":5,"headerStyle":"centered-logo","heroHeight":"full"},"sections_visibility":{"showAnnouncement":false,"showTrustBadges":true,"showCategories":true,"showEditorialBanner":true,"showBrands":true,"showDealOfTheDay":true,"showBlog":true,"showNewsletter":true,"showInstagram":true}}'::jsonb,
 homepage_config='{"featuredTitle":"Ã–ne Ã‡Ä±kan ÃœrÃ¼nler","featuredSubtitle":"En popÃ¼ler trendleri takip edin","featuredProductCount":10,"blogTitle":"Moda Blogu","blogSubtitle":"En yeni ve ilham veren yazÄ±lar","newsletterTitle":"%30 indirim iÃ§in abone olun!","instagramHandle":"MaÄŸazam","instagramUrl":"https://www.instagram.com/"}'::jsonb;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS brand text,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS metal text,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[];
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
    RAISE EXCEPTION 'Bir menÃ¼ kendi Ã¼st Ã¶ÄŸesi olamaz.';
  END IF;
  current_parent := NEW.parent_id;
  WHILE current_parent IS NOT NULL LOOP
    current_depth := current_depth + 1;
    IF current_depth > 3 THEN
      RAISE EXCEPTION 'MenÃ¼ler en fazla 3 seviyeli olabilir.';
    END IF;
    SELECT parent_id, menu_location
      INTO current_parent, parent_location
      FROM public.navigation_menus
      WHERE id = current_parent;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SeÃ§ilen Ã¼st menÃ¼ bulunamadÄ±.';
    END IF;
    IF parent_location <> NEW.menu_location THEN
      RAISE EXCEPTION 'Ãœst menÃ¼ aynÄ± konumda olmalÄ±dÄ±r.';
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
  ('10000000-0000-4000-8000-000000000002', 'header', 'MaÄŸaza', '/shop', NULL, NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000003', 'header', 'Koleksiyonlar', '/shop', NULL, 'https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-banner-01.jpg?v=1660279624', NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000004', 'header', 'Blog', '/blog', NULL, NULL, NULL, 3, TRUE),
  ('10000000-0000-4000-8000-000000000005', 'header', 'Ä°letiÅŸim', '/contact', NULL, NULL, NULL, 4, TRUE),
  ('10000000-0000-4000-8000-000000000011', 'header', 'Yeni Gelenler', '/shop', '10000000-0000-4000-8000-000000000003', NULL, 'Yeni', 0, TRUE),
  ('10000000-0000-4000-8000-000000000012', 'header', 'Ä°ndirimli ÃœrÃ¼nler', '/shop', '10000000-0000-4000-8000-000000000003', NULL, 'Ä°ndirim', 1, TRUE),
  ('10000000-0000-4000-8000-000000000013', 'header', 'TÃ¼m Koleksiyon', '/shop', '10000000-0000-4000-8000-000000000003', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000021', 'header', 'KadÄ±n SeÃ§kisi', '/shop', '10000000-0000-4000-8000-000000000011', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000022', 'header', 'Erkek SeÃ§kisi', '/shop', '10000000-0000-4000-8000-000000000011', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000101', 'footer', 'AlÄ±ÅŸveriÅŸ', '/shop', NULL, NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000102', 'footer', 'Bilgi', '/contact', NULL, NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000103', 'footer', 'MÃ¼ÅŸteri Hizmetleri', '/contact', NULL, NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000111', 'footer', 'MaÄŸaza', '/shop', '10000000-0000-4000-8000-000000000101', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000112', 'footer', 'Favoriler', '/favorites', '10000000-0000-4000-8000-000000000101', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000113', 'footer', 'SipariÅŸ Takibi', '/track-order', '10000000-0000-4000-8000-000000000101', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000121', 'footer', 'Blog', '/blog', '10000000-0000-4000-8000-000000000102', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000122', 'footer', 'HakkÄ±mÄ±zda', '/contact', '10000000-0000-4000-8000-000000000102', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000123', 'footer', 'Ä°letiÅŸim', '/contact', '10000000-0000-4000-8000-000000000102', NULL, NULL, 2, TRUE),
  ('10000000-0000-4000-8000-000000000131', 'footer', 'HesabÄ±m', '/account', '10000000-0000-4000-8000-000000000103', NULL, NULL, 0, TRUE),
  ('10000000-0000-4000-8000-000000000132', 'footer', 'MÃ¼ÅŸteri DesteÄŸi', '/contact', '10000000-0000-4000-8000-000000000103', NULL, NULL, 1, TRUE),
  ('10000000-0000-4000-8000-000000000133', 'footer', 'Ä°ade & DeÄŸiÅŸim', '/contact', '10000000-0000-4000-8000-000000000103', NULL, NULL, 2, TRUE);

ALTER TABLE public.store_settings ADD COLUMN homepage_sections JSONB;
COMMENT ON COLUMN public.store_settings.homepage_sections IS 'Ordered, repeatable homepage section instances with title, category and product-count settings.';
CREATE TABLE public.pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pages TO authenticated;
GRANT ALL ON public.pages TO service_role;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published pages are public" ON public.pages FOR SELECT TO anon, authenticated USING (is_published OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins insert pages" ON public.pages FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update pages" ON public.pages FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete pages" ON public.pages FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER pages_set_updated_at BEFORE UPDATE ON public.pages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 200 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 40),
  subject text CHECK (subject IS NULL OR char_length(subject) <= 200),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 3000),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.contact_messages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_messages TO authenticated;
GRANT ALL ON public.contact_messages TO service_role;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can send a message" ON public.contact_messages FOR INSERT TO anon, authenticated WITH CHECK (is_read = false);
CREATE POLICY "Admins read messages" ON public.contact_messages FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update messages" ON public.contact_messages FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete messages" ON public.contact_messages FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.orders ADD COLUMN legal_consent_at timestamptz, ADD COLUMN legal_consent_ip text;
ALTER TABLE public.store_settings ADD COLUMN bank_accounts jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.blog_posts ADD COLUMN content text NOT NULL DEFAULT '';

INSERT INTO public.pages (slug, title, content) VALUES
('hakkimizda', 'HakkÄ±mÄ±zda', $t$## Biz Kimiz?
[MaÄŸaza AdÄ±], kaliteli Ã¼rÃ¼nleri uygun fiyatlarla mÃ¼ÅŸterilerine ulaÅŸtÄ±rmak amacÄ±yla kurulmuÅŸ bir e-ticaret markasÄ±dÄ±r.

## Misyonumuz
GÃ¼venli alÄ±ÅŸveriÅŸ, hÄ±zlÄ± teslimat ve memnuniyet odaklÄ± mÃ¼ÅŸteri hizmetiyle her sipariÅŸte gÃ¼ven vermek.

## Ä°letiÅŸim Bilgilerimiz
- Unvan: [Åirket UnvanÄ±]
- Adres: [AÃ§Ä±k Adres]
- Telefon: [Telefon]
- E-posta: [E-posta]
- Vergi Dairesi / No: [Vergi Dairesi] / [Vergi No]
- MERSÄ°S No: [MERSÄ°S No]$t$),
('mesafeli-satis-sozlesmesi', 'Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi', $t$## 1. Taraflar
SATICI: [Åirket UnvanÄ±], [AÃ§Ä±k Adres], Tel: [Telefon], E-posta: [E-posta], MERSÄ°S: [MERSÄ°S No]
ALICI: SipariÅŸ formunda adÄ±, adresi ve iletiÅŸim bilgileri yer alan kiÅŸi.

## 2. Konu
Bu sÃ¶zleÅŸme, ALICI'nÄ±n SATICI'ya ait internet sitesi Ã¼zerinden elektronik ortamda sipariÅŸ verdiÄŸi Ã¼rÃ¼nlerin satÄ±ÅŸÄ± ve teslimi ile ilgili olarak 6502 sayÄ±lÄ± TÃ¼keticinin KorunmasÄ± HakkÄ±nda Kanun ve Mesafeli SÃ¶zleÅŸmeler YÃ¶netmeliÄŸi hÃ¼kÃ¼mleri gereÄŸince taraflarÄ±n hak ve yÃ¼kÃ¼mlÃ¼lÃ¼klerini dÃ¼zenler.

## 3. SÃ¶zleÅŸme Konusu ÃœrÃ¼n ve Bedel
ÃœrÃ¼nlerin tÃ¼rÃ¼, miktarÄ±, satÄ±ÅŸ bedeli, kargo Ã¼creti ve Ã¶deme ÅŸekli sipariÅŸ Ã¶zetinde belirtildiÄŸi gibidir. Fiyatlara KDV dahildir.

## 4. Teslimat
ÃœrÃ¼n, ALICI'nÄ±n belirttiÄŸi adrese en geÃ§ 30 gÃ¼n iÃ§inde kargo ile teslim edilir. Teslimat masraflarÄ± sipariÅŸ Ã¶zetinde belirtilir.

## 5. Cayma HakkÄ±
ALICI, Ã¼rÃ¼nÃ¼ teslim aldÄ±ÄŸÄ± tarihten itibaren 14 gÃ¼n iÃ§inde hiÃ§bir gerekÃ§e gÃ¶stermeden ve cezai ÅŸart Ã¶demeden cayma hakkÄ±nÄ± kullanabilir. Cayma bildirimi [E-posta] adresine yazÄ±lÄ± olarak yapÄ±lÄ±r. SATICI, bildirimin ulaÅŸmasÄ±ndan itibaren 14 gÃ¼n iÃ§inde Ã¶denen bedeli iade eder.

## 6. Cayma HakkÄ±nÄ±n KullanÄ±lamayacaÄŸÄ± Durumlar
- TÃ¼keticinin istekleri doÄŸrultusunda kiÅŸiselleÅŸtirilen Ã¼rÃ¼nler
- AmbalajÄ± aÃ§Ä±lmÄ±ÅŸ, saÄŸlÄ±k ve hijyen aÃ§Ä±sÄ±ndan iadesi uygun olmayan Ã¼rÃ¼nler
- Mevzuatta sayÄ±lan diÄŸer istisnalar

## 7. UyuÅŸmazlÄ±klarÄ±n Ã‡Ã¶zÃ¼mÃ¼
UyuÅŸmazlÄ±klarda, Ticaret BakanlÄ±ÄŸÄ±nca ilan edilen parasal sÄ±nÄ±rlar dahilinde ALICI'nÄ±n yerleÅŸim yerindeki TÃ¼ketici Hakem Heyetleri ve TÃ¼ketici Mahkemeleri yetkilidir.

## 8. YÃ¼rÃ¼rlÃ¼k
ALICI, sipariÅŸi onaylamakla bu sÃ¶zleÅŸmenin tÃ¼m koÅŸullarÄ±nÄ± kabul etmiÅŸ sayÄ±lÄ±r.$t$),
('on-bilgilendirme-formu', 'Ã–n Bilgilendirme Formu', $t$## 1. SatÄ±cÄ± Bilgileri
- Unvan: [Åirket UnvanÄ±]
- Adres: [AÃ§Ä±k Adres]
- Telefon: [Telefon]
- E-posta: [E-posta]
- MERSÄ°S No: [MERSÄ°S No]

## 2. ÃœrÃ¼n ve Ã–deme Bilgileri
SÃ¶zleÅŸme konusu Ã¼rÃ¼nlerin temel nitelikleri, KDV dahil toplam fiyatÄ±, kargo Ã¼creti ve Ã¶deme yÃ¶ntemi sipariÅŸ Ã¶zeti sayfasÄ±nda gÃ¶sterilmektedir.

## 3. Teslimat
ÃœrÃ¼nler, sipariÅŸ onayÄ±ndan itibaren yasal 30 gÃ¼nlÃ¼k sÃ¼reyi aÅŸmamak kaydÄ±yla ALICI'nÄ±n bildirdiÄŸi adrese teslim edilir.

## 4. Cayma HakkÄ±
ALICI, teslim tarihinden itibaren 14 gÃ¼n iÃ§inde cayma hakkÄ±na sahiptir. Cayma hakkÄ±nÄ±n kullanÄ±mÄ±, istisnalarÄ± ve iade sÃ¼reci Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi'nde ve Ä°ade ve DeÄŸiÅŸim KoÅŸullarÄ± sayfasÄ±nda aÃ§Ä±klanmÄ±ÅŸtÄ±r.

## 5. ÅikÃ¢yet ve Ä°tirazlar
ÅikÃ¢yetlerinizi [E-posta] adresine iletebilir; yasal sÄ±nÄ±rlar dahilinde TÃ¼ketici Hakem Heyetine veya TÃ¼ketici Mahkemesine baÅŸvurabilirsiniz.$t$),
('kvkk-aydinlatma-metni', 'KVKK ve Gizlilik PolitikasÄ±', $t$## Veri Sorumlusu
6698 sayÄ±lÄ± KiÅŸisel Verilerin KorunmasÄ± Kanunu (KVKK) uyarÄ±nca kiÅŸisel verileriniz veri sorumlusu sÄ±fatÄ±yla [Åirket UnvanÄ±] tarafÄ±ndan iÅŸlenmektedir.

## Ä°ÅŸlenen KiÅŸisel Veriler
- Kimlik ve iletiÅŸim bilgileri (ad soyad, telefon, e-posta, adres)
- SipariÅŸ ve iÅŸlem bilgileri
- Ä°ÅŸlem gÃ¼venliÄŸi bilgileri (IP adresi, sÃ¶zleÅŸme onay zamanÄ±)

## Ä°ÅŸleme AmaÃ§larÄ±
SipariÅŸlerin alÄ±nmasÄ± ve teslimi, Ã¶deme sÃ¼reÃ§lerinin yÃ¼rÃ¼tÃ¼lmesi, yasal yÃ¼kÃ¼mlÃ¼lÃ¼klerin yerine getirilmesi ve mÃ¼ÅŸteri taleplerinin yanÄ±tlanmasÄ±.

## Hukuki Sebep
KVKK m.5/2 kapsamÄ±nda sÃ¶zleÅŸmenin kurulmasÄ± ve ifasÄ±, hukuki yÃ¼kÃ¼mlÃ¼lÃ¼ÄŸÃ¼n yerine getirilmesi ve meÅŸru menfaat.

## AktarÄ±m
Verileriniz yalnÄ±zca kargo, Ã¶deme ve muhasebe hizmeti alÄ±nan iÅŸ ortaklarÄ±na ve yetkili kamu kurumlarÄ±na, amaÃ§la sÄ±nÄ±rlÄ± olarak aktarÄ±lÄ±r. Kart bilgileriniz maÄŸazamÄ±zda saklanmaz.

## HaklarÄ±nÄ±z
KVKK m.11 uyarÄ±nca verilerinizin iÅŸlenip iÅŸlenmediÄŸini Ã¶ÄŸrenme, dÃ¼zeltilmesini veya silinmesini isteme ve itiraz etme haklarÄ±na sahipsiniz. BaÅŸvurularÄ±nÄ±zÄ± [E-posta] adresine iletebilirsiniz.$t$),
('iade-ve-iptal-kosullari', 'Ä°ade ve DeÄŸiÅŸim KoÅŸullarÄ±', $t$## Ä°ade SÃ¼resi
ÃœrÃ¼nÃ¼ teslim aldÄ±ÄŸÄ±nÄ±z tarihten itibaren 14 gÃ¼n iÃ§inde iade edebilirsiniz.

## Ä°ade ÅartlarÄ±
- ÃœrÃ¼n kullanÄ±lmamÄ±ÅŸ, etiketi sÃ¶kÃ¼lmemiÅŸ ve orijinal ambalajÄ±nda olmalÄ±dÄ±r.
- FaturanÄ±n aslÄ± Ã¼rÃ¼nle birlikte gÃ¶nderilmelidir.
- KiÅŸiye Ã¶zel Ã¼retilen ve hijyen gereÄŸi iadesi uygun olmayan Ã¼rÃ¼nler iade alÄ±nmaz.

## Ä°ade SÃ¼reci
1. [E-posta] adresine sipariÅŸ numaranÄ±zla iade talebinizi iletin.
2. Size bildirilen anlaÅŸmalÄ± kargo ile Ã¼rÃ¼nÃ¼ gÃ¶nderin.
3. ÃœrÃ¼n incelendikten sonra Ã¼cret iadesi 14 gÃ¼n iÃ§inde Ã¶deme yaptÄ±ÄŸÄ±nÄ±z yÃ¶nteme yapÄ±lÄ±r.

## DeÄŸiÅŸim
Beden veya renk deÄŸiÅŸimi stok durumuna gÃ¶re yapÄ±lÄ±r. DeÄŸiÅŸim talebinizi iade sÃ¼resi iÃ§inde iletmeniz yeterlidir.

## SipariÅŸ Ä°ptali
Kargoya verilmemiÅŸ sipariÅŸlerinizi bizimle iletiÅŸime geÃ§erek Ã¼cretsiz iptal edebilirsiniz.$t$)
ON CONFLICT (slug) DO NOTHING;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ã–n Bilgilendirme Formu ve Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi onaylanmalÄ±dÄ±r';
  END IF;
  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64))
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;
ALTER TABLE public.orders
  ADD COLUMN invoice_type text NOT NULL DEFAULT 'individual',
  ADD COLUMN company_name text,
  ADD COLUMN tax_office text,
  ADD COLUMN tax_number text,
  ADD COLUMN campaign_discount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN campaign_name text;

ALTER TABLE public.customer_addresses
  ADD COLUMN invoice_type text NOT NULL DEFAULT 'individual',
  ADD COLUMN company_name text,
  ADD COLUMN tax_office text,
  ADD COLUMN tax_number text;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_invoice_type_check CHECK (invoice_type IN ('individual', 'corporate')),
  ADD CONSTRAINT orders_tax_number_check CHECK (tax_number IS NULL OR tax_number ~ '^[0-9]{10}([0-9])?$');
ALTER TABLE public.customer_addresses
  ADD CONSTRAINT customer_addresses_invoice_type_check CHECK (invoice_type IN ('individual', 'corporate')),
  ADD CONSTRAINT customer_addresses_tax_number_check CHECK (tax_number IS NULL OR tax_number ~ '^[0-9]{10}([0-9])?$');

CREATE TABLE public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  campaign_type text NOT NULL,
  min_quantity integer,
  pay_quantity integer,
  min_cart_amount numeric(12,2),
  discount_percent numeric(5,2),
  target_category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaigns_type_check CHECK (campaign_type IN ('buy_x_get_y', 'cart_threshold_discount')),
  CONSTRAINT campaigns_buy_x_get_y_check CHECK (campaign_type <> 'buy_x_get_y' OR (min_quantity >= 2 AND pay_quantity >= 0 AND pay_quantity < min_quantity)),
  CONSTRAINT campaigns_threshold_check CHECK (campaign_type <> 'cart_threshold_discount' OR (min_cart_amount > 0 AND discount_percent > 0 AND discount_percent <= 100)),
  CONSTRAINT campaigns_dates_check CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
GRANT SELECT ON public.campaigns TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaigns TO authenticated;
GRANT ALL ON public.campaigns TO service_role;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public read active campaigns" ON public.campaigns FOR SELECT TO anon, authenticated
  USING (is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()));
CREATE POLICY "admin read all campaigns" ON public.campaigns FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin insert campaigns" ON public.campaigns FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin update campaigns" ON public.campaigns FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin delete campaigns" ON public.campaigns FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.abandoned_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL UNIQUE,
  customer_email text,
  customer_phone text,
  customer_name text,
  cart_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  cart_total numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'abandoned',
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT abandoned_carts_status_check CHECK (status IN ('abandoned', 'recovered', 'converted')),
  CONSTRAINT abandoned_carts_items_array_check CHECK (jsonb_typeof(cart_items) = 'array')
);
GRANT SELECT, UPDATE ON public.abandoned_carts TO authenticated;
GRANT ALL ON public.abandoned_carts TO service_role;
ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin read abandoned carts" ON public.abandoned_carts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin update abandoned carts" ON public.abandoned_carts FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX abandoned_carts_status_updated_idx ON public.abandoned_carts(status, updated_at DESC);
CREATE TRIGGER abandoned_carts_set_updated_at BEFORE UPDATE ON public.abandoned_carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.track_abandoned_cart(_session_id text, _customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  it jsonb;
  q integer;
  v record;
  v_total numeric(12,2) := 0;
  v_items jsonb := '[]'::jsonb;
  v_email text := left(nullif(trim(coalesce(_customer->>'email', '')), ''), 254);
  v_phone text := left(nullif(trim(coalesce(_customer->>'phone', '')), ''), 40);
  v_name text := left(nullif(trim(coalesce(_customer->>'name', '')), ''), 120);
  v_id uuid;
BEGIN
  IF _session_id IS NULL OR _session_id !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'GeÃ§ersiz sepet oturumu'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'E-posta veya telefon gereklidir'; END IF;
  IF v_email IS NOT NULL AND v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'GeÃ§erli bir e-posta girin'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.title, nullif(concat_ws(' / ', pv.color_name, pv.size), '') AS variant_label,
             coalesce(pv.price_override, p.base_price) AS price,
             (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.title, NULL::text AS variant_label, p.base_price AS price,
             (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir Ã¼rÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
    v_total := v_total + v.price * q;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v.product_id, 'variant_id', v.variant_id, 'title', v.title,
      'variant_label', v.variant_label, 'image_url', v.image_url,
      'unit_price', v.price, 'quantity', q, 'line_total', v.price * q
    ));
  END LOOP;

  INSERT INTO public.abandoned_carts (session_id, customer_email, customer_phone, customer_name, cart_items, cart_total, status)
  VALUES (_session_id, v_email, v_phone, v_name, v_items, v_total, 'abandoned')
  ON CONFLICT (session_id) DO UPDATE SET
    customer_email = excluded.customer_email, customer_phone = excluded.customer_phone,
    customer_name = excluded.customer_name, cart_items = excluded.cart_items,
    cart_total = excluded.cart_total, status = 'abandoned', updated_at = now()
  WHERE public.abandoned_carts.status <> 'converted'
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'cart_total', v_total);
END $function$;
REVOKE EXECUTE ON FUNCTION public.track_abandoned_cart(text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_abandoned_cart(text, jsonb, jsonb) TO anon, authenticated;
ALTER TABLE public.campaigns
  ADD COLUMN coupon_combination text NOT NULL DEFAULT 'best',
  ADD COLUMN campaign_combination text NOT NULL DEFAULT 'best';
ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_coupon_combination_check CHECK (coupon_combination IN ('best', 'stack')),
  ADD CONSTRAINT campaigns_campaign_combination_check CHECK (campaign_combination IN ('best', 'stack'));

CREATE OR REPLACE FUNCTION public.normalized_cart_items(_items jsonb)
RETURNS TABLE(product_id uuid, variant_id uuid, category_id uuid, title text, unit_price numeric, quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  it jsonb;
  q integer;
  v record;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.category_id, p.title, coalesce(pv.price_override, p.base_price) AS unit_price, q AS quantity
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.category_id, p.title, p.base_price AS unit_price, q AS quantity
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir Ã¼rÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
    product_id := v.product_id; variant_id := v.variant_id; category_id := v.category_id;
    title := v.title; unit_price := v.unit_price; quantity := v.quantity;
    RETURN NEXT;
  END LOOP;
END $function$;
REVOKE EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.campaign_discount_for(_campaign_id uuid, _items jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  c public.campaigns%ROWTYPE;
  v_subtotal numeric(12,2);
  v_eligible numeric(12,2);
  v_quantity integer;
  v_free integer;
  v_discount numeric(12,2) := 0;
BEGIN
  SELECT * INTO c FROM public.campaigns WHERE id = _campaign_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT coalesce(sum(unit_price * quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items);
  IF c.campaign_type = 'buy_x_get_y' THEN
    SELECT coalesce(sum(quantity), 0) INTO v_quantity FROM public.normalized_cart_items(_items)
     WHERE c.target_category_id IS NULL OR category_id = c.target_category_id;
    v_free := floor(v_quantity / c.min_quantity) * (c.min_quantity - c.pay_quantity);
    IF v_free > 0 THEN
      WITH units AS (
        SELECT n.unit_price FROM public.normalized_cart_items(_items) n
        CROSS JOIN LATERAL generate_series(1, n.quantity)
        WHERE c.target_category_id IS NULL OR n.category_id = c.target_category_id
      ), cheapest AS (
        SELECT unit_price FROM units ORDER BY unit_price LIMIT v_free
      )
      SELECT coalesce(sum(unit_price), 0) INTO v_discount FROM cheapest;
    END IF;
  ELSE
    IF v_subtotal < c.min_cart_amount THEN RETURN 0; END IF;
    SELECT coalesce(sum(unit_price * quantity), 0) INTO v_eligible FROM public.normalized_cart_items(_items)
     WHERE c.target_category_id IS NULL OR category_id = c.target_category_id;
    v_discount := round(v_eligible * least(c.discount_percent, 100) / 100, 2);
  END IF;
  RETURN least(v_subtotal, greatest(v_discount, 0));
END $function$;
REVOKE EXECUTE ON FUNCTION public.campaign_discount_for(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.calculate_cart_discounts_internal(_items jsonb, _code text, _lock_coupon boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_subtotal numeric(12,2) := 0;
  v_code text := nullif(trim(coalesce(_code, '')), '');
  cp public.coupons%ROWTYPE;
  c public.campaigns%ROWTYPE;
  v_candidates jsonb := '[]'::jsonb;
  candidate jsonb;
  v_discount numeric(12,2);
  v_group_discount numeric(12,2) := 0;
  v_group_name text := '';
  v_group_ids jsonb := '[]'::jsonb;
  v_group_coupon_mode text := 'best';
  v_base numeric(12,2);
  v_candidate_coupon numeric(12,2);
  v_candidate_total numeric(12,2);
  v_best numeric(12,2) := 0;
  v_best_campaign numeric(12,2) := 0;
  v_best_coupon numeric(12,2) := 0;
  v_best_campaign_name text;
  v_best_campaign_ids jsonb := '[]'::jsonb;
  v_best_code text;
  v_message text;
BEGIN
  SELECT coalesce(sum(unit_price * quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items);

  IF v_code IS NOT NULL THEN
    IF _lock_coupon THEN
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code) FOR UPDATE;
    ELSE
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code);
    END IF;
    IF NOT FOUND OR NOT cp.is_active THEN RAISE EXCEPTION 'Kupon kodu geÃ§ersiz'; END IF;
    IF cp.expires_at IS NOT NULL AND cp.expires_at < now() THEN RAISE EXCEPTION 'Kuponun sÃ¼resi dolmuÅŸ'; END IF;
    IF cp.usage_limit IS NOT NULL AND cp.used_count >= cp.usage_limit THEN RAISE EXCEPTION 'Kupon kullanÄ±m limiti dolmuÅŸ'; END IF;
    IF v_subtotal < cp.min_order_amount THEN RAISE EXCEPTION 'Bu kupon iÃ§in minimum sepet tutarÄ± % TL', cp.min_order_amount; END IF;
    v_best_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_subtotal * least(cp.discount_value, 100) / 100, 2)
                          ELSE least(cp.discount_value, v_subtotal) END;
    v_best := v_best_coupon;
    v_best_code := cp.code;
  END IF;

  FOR c IN SELECT * FROM public.campaigns
    WHERE is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
    ORDER BY created_at, id LOOP
    v_discount := public.campaign_discount_for(c.id, _items);
    IF v_discount <= 0 THEN CONTINUE; END IF;
    IF c.campaign_combination = 'best' THEN
      v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
        'ids', jsonb_build_array(c.id), 'name', c.name, 'discount', v_discount,
        'coupon_combination', c.coupon_combination
      ));
    ELSE
      v_group_discount := v_group_discount + v_discount;
      v_group_name := nullif(concat_ws(' + ', nullif(v_group_name, ''), c.name), '');
      v_group_ids := v_group_ids || jsonb_build_array(c.id);
      v_group_coupon_mode := c.coupon_combination;
    END IF;
  END LOOP;

  IF v_group_discount > 0 THEN
    v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
      'ids', v_group_ids, 'name', v_group_name, 'discount', least(v_group_discount, v_subtotal),
      'coupon_combination', v_group_coupon_mode
    ));
  END IF;

  FOR candidate IN SELECT * FROM jsonb_array_elements(v_candidates) LOOP
    v_discount := least((candidate->>'discount')::numeric, v_subtotal);
    v_base := v_subtotal - v_discount;
    v_candidate_coupon := 0;
    IF candidate->>'coupon_combination' = 'stack' AND cp.id IS NOT NULL AND v_base >= cp.min_order_amount THEN
      v_candidate_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_base * least(cp.discount_value, 100) / 100, 2)
                                 ELSE least(cp.discount_value, v_base) END;
    END IF;
    v_candidate_total := least(v_subtotal, v_discount + v_candidate_coupon);
    IF v_candidate_total > v_best THEN
      v_best := v_candidate_total;
      v_best_campaign := v_discount;
      v_best_coupon := v_candidate_total - v_discount;
      v_best_campaign_name := candidate->>'name';
      v_best_campaign_ids := candidate->'ids';
      v_best_code := CASE WHEN v_best_coupon > 0 THEN cp.code ELSE NULL END;
    END IF;
  END LOOP;

  IF v_best = 0 THEN v_best_coupon := 0; v_best_code := NULL; END IF;
  IF _lock_coupon AND v_best_code IS NOT NULL THEN
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.id;
  END IF;
  IF v_code IS NOT NULL AND v_best_code IS NULL AND v_best_campaign_name IS NOT NULL THEN
    v_message := 'Otomatik kampanya kupondan daha avantajlÄ± olduÄŸu veya kupon minimumu kalan tutarda karÅŸÄ±lanmadÄ±ÄŸÄ± iÃ§in kupon uygulanmadÄ±.';
  END IF;

  RETURN jsonb_build_object(
    'subtotal', v_subtotal,
    'campaign_id', CASE WHEN jsonb_array_length(v_best_campaign_ids) = 1 THEN v_best_campaign_ids->>0 ELSE NULL END,
    'campaign_ids', v_best_campaign_ids,
    'campaign_name', v_best_campaign_name,
    'campaign_discount', v_best_campaign,
    'coupon_code', v_best_code,
    'coupon_discount', v_best_coupon,
    'total_discount', v_best,
    'coupon_message', v_message
  );
END $function$;
REVOKE EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.calculate_cart_discounts(_items jsonb, _code text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $function$
  SELECT public.calculate_cart_discounts_internal(_items, _code, false);
$function$;
REVOKE EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
  v_invoice_type text := coalesce(_customer->>'invoice_type', 'individual');
  v_company text := left(trim(coalesce(_customer->>'company_name', '')), 160);
  v_tax_office text := left(trim(coalesce(_customer->>'tax_office', '')), 120);
  v_tax_number text := nullif(regexp_replace(coalesce(_customer->>'tax_number', ''), '[^0-9]', '', 'g'), '');
  v_session text := nullif(trim(coalesce(_customer->>'cart_session_id', '')), '');
  v_totals jsonb;
  v_campaign_discount numeric(12,2);
  v_coupon_discount numeric(12,2);
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ã–n Bilgilendirme Formu ve Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi onaylanmalÄ±dÄ±r';
  END IF;
  IF v_invoice_type NOT IN ('individual', 'corporate') THEN RAISE EXCEPTION 'GeÃ§ersiz fatura tipi'; END IF;
  IF v_invoice_type = 'corporate' THEN
    IF v_company = '' OR v_tax_office = '' THEN RAISE EXCEPTION 'Kurumsal fatura iÃ§in firma unvanÄ± ve vergi dairesi zorunludur'; END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10}$' THEN RAISE EXCEPTION 'Kurumsal fatura iÃ§in 10 haneli VKN zorunludur'; END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NOT NULL AND v_tax_number !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'Bireysel fatura iÃ§in 11 haneli TCKN girin veya alanÄ± boÅŸ bÄ±rakÄ±n'; END IF;
  END IF;
  IF v_session IS NOT NULL AND v_session !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'GeÃ§ersiz sepet oturumu'; END IF;

  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip, invoice_type, company_name, tax_office, tax_number)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'ÃœrÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  v_totals := public.calculate_cart_discounts_internal(_items, nullif(trim(coalesce(_customer->>'coupon_code', '')), ''), true);
  v_campaign_discount := coalesce((v_totals->>'campaign_discount')::numeric, 0);
  v_coupon_discount := coalesce((v_totals->>'coupon_discount')::numeric, 0);
  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping,
    discount_amount = v_coupon_discount, coupon_code = v_totals->>'coupon_code',
    campaign_discount = v_campaign_discount, campaign_name = v_totals->>'campaign_name',
    total_amount = v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping
  WHERE id = v_order_id;

  IF v_session IS NOT NULL THEN
    UPDATE public.abandoned_carts SET status = 'converted', updated_at = now()
     WHERE session_id = v_session AND status <> 'converted';
  END IF;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
    'total', v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping,
    'campaign_discount', v_campaign_discount, 'coupon_discount', v_coupon_discount);
END $function$;
REVOKE EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.campaign_discount_for(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.track_abandoned_cart(text, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO service_role;
ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_buy_fields_present CHECK (campaign_type <> 'buy_x_get_y' OR (min_quantity IS NOT NULL AND pay_quantity IS NOT NULL)),
  ADD CONSTRAINT campaigns_threshold_fields_present CHECK (campaign_type <> 'cart_threshold_discount' OR (min_cart_amount IS NOT NULL AND discount_percent IS NOT NULL));
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'order_manager';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'catalog_editor';

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS show_product_sku boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ga4_measurement_id text,
  ADD COLUMN IF NOT EXISTS meta_pixel_id text;

CREATE TABLE IF NOT EXISTS public.product_costs (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  cost_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_costs TO authenticated;
GRANT ALL ON public.product_costs TO service_role;
ALTER TABLE public.product_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage product costs" ON public.product_costs
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.product_costs (product_id, cost_price)
SELECT id, 0 FROM public.products
ON CONFLICT (product_id) DO NOTHING;

DROP TRIGGER IF EXISTS set_product_costs_updated_at ON public.product_costs;
CREATE TRIGGER set_product_costs_updated_at
BEFORE UPDATE ON public.product_costs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start date := current_date - 29;
  v_daily jsonb;
  v_top jsonb;
  v_total_revenue numeric;
  v_total_profit numeric;
  v_paid_orders bigint;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Finans raporlarÄ± iÃ§in tam yÃ¶netici yetkisi gerekir';
  END IF;

  WITH paid AS (
    SELECT o.* FROM public.orders o WHERE o.payment_status = 'paid'
  ), order_profit AS (
    SELECT o.id, o.created_at, o.total_amount,
      COALESCE((
        SELECT SUM((oi.unit_price - COALESCE(pc.cost_price, 0)) * oi.quantity)
        FROM public.order_items oi
        LEFT JOIN public.product_costs pc ON pc.product_id = oi.product_id
        WHERE oi.order_id = o.id
      ), 0) - COALESCE(o.discount_amount, 0) - COALESCE(o.campaign_discount, 0) AS profit
    FROM paid o
  ), days AS (
    SELECT generate_series(v_start, current_date, interval '1 day')::date AS day
  ), daily_values AS (
    SELECT d.day,
      COALESCE(SUM(op.total_amount) FILTER (WHERE op.created_at::date = d.day), 0) AS revenue,
      COALESCE(SUM(op.profit) FILTER (WHERE op.created_at::date = d.day), 0) AS profit
    FROM days d
    LEFT JOIN order_profit op ON op.created_at::date = d.day
    GROUP BY d.day ORDER BY d.day
  )
  SELECT jsonb_agg(jsonb_build_object('day', day, 'revenue', revenue, 'profit', profit) ORDER BY day)
  INTO v_daily FROM daily_values;

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb) INTO v_top
  FROM (
    SELECT jsonb_build_object(
      'product_id', oi.product_id,
      'title', oi.title,
      'quantity', SUM(oi.quantity),
      'revenue', SUM(oi.unit_price * oi.quantity)
    ) AS row_data
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.payment_status = 'paid' AND o.created_at::date >= v_start
    GROUP BY oi.product_id, oi.title
    ORDER BY SUM(oi.quantity) DESC, SUM(oi.unit_price * oi.quantity) DESC
    LIMIT 5
  ) ranked;

  WITH paid AS (
    SELECT o.* FROM public.orders o WHERE o.payment_status = 'paid'
  ), profits AS (
    SELECT o.id, o.total_amount,
      COALESCE((
        SELECT SUM((oi.unit_price - COALESCE(pc.cost_price, 0)) * oi.quantity)
        FROM public.order_items oi
        LEFT JOIN public.product_costs pc ON pc.product_id = oi.product_id
        WHERE oi.order_id = o.id
      ), 0) - COALESCE(o.discount_amount, 0) - COALESCE(o.campaign_discount, 0) AS profit
    FROM paid o
  )
  SELECT COALESCE(SUM(total_amount), 0), COALESCE(SUM(profit), 0), COUNT(*)
  INTO v_total_revenue, v_total_profit, v_paid_orders FROM profits;

  RETURN jsonb_build_object(
    'daily', COALESCE(v_daily, '[]'::jsonb),
    'top_products', v_top,
    'total_revenue', v_total_revenue,
    'total_profit', v_total_profit,
    'paid_orders', v_paid_orders
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_dashboard_metrics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_metrics() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_metrics() TO service_role;

COMMENT ON TABLE public.product_costs IS 'PRIVATE: Product cost prices; never expose to storefront or anonymous users.';
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role public.app_role, _enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Rol yÃ¶netimi iÃ§in tam yÃ¶netici yetkisi gerekir';
  END IF;
  IF _role NOT IN ('admin', 'order_manager', 'catalog_editor') THEN
    RAISE EXCEPTION 'Bu rol personel rolÃ¼ olarak atanamaz';
  END IF;
  IF _user_id = auth.uid() AND _role = 'admin' AND NOT _enabled THEN
    RAISE EXCEPTION 'Kendi yÃ¶netici yetkinizi kaldÄ±ramazsÄ±nÄ±z';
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
    RAISE EXCEPTION 'SipariÅŸ gÃ¼ncelleme yetkiniz yok';
  END IF;
  IF _status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded') THEN
    RAISE EXCEPTION 'GeÃ§ersiz sipariÅŸ durumu';
  END IF;
  IF _payment_status NOT IN ('pending', 'paid', 'failed', 'refunded') THEN
    RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme durumu';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SipariÅŸ bulunamadÄ±'; END IF;
  IF NOT v_is_admin AND (
    v_order.payment_status IS DISTINCT FROM _payment_status OR
    v_order.payment_link IS DISTINCT FROM _payment_link
  ) THEN
    RAISE EXCEPTION 'SipariÅŸ yÃ¶neticisi Ã¶deme bilgilerini deÄŸiÅŸtiremez';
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
    RAISE EXCEPTION 'Ana sayfa bÃ¶lÃ¼mlerini dÃ¼zenleme yetkiniz yok';
  END IF;
  IF jsonb_typeof(_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(_sections) > 50 THEN
    RAISE EXCEPTION 'Ana sayfa bÃ¶lÃ¼mleri geÃ§ersiz';
  END IF;
  UPDATE public.store_settings SET homepage_sections = _sections
  WHERE id = (SELECT id FROM public.store_settings LIMIT 1);
  IF NOT FOUND THEN RAISE EXCEPTION 'MaÄŸaza ayarlarÄ± bulunamadÄ±'; END IF;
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
  ADD COLUMN IF NOT EXISTS whatsapp_greeting text NOT NULL DEFAULT 'Merhaba, yardÄ±mcÄ± olabilir misiniz?';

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
  ('yurtici', 'YurtiÃ§i Kargo', 1, true),
  ('aras', 'Aras Kargo', 2, false),
  ('mng_dhl', 'MNG/DHL', 3, false),
  ('surat', 'SÃ¼rat Kargo', 4, false),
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
-- Faz 3B: dinamik urun ozellik filtreleri, tedarikci XML senkronizasyonu
-- ve gelismis kampanya kurallari (odeme tipi, kademeli adet, hediye urun,
-- sureli marka/kategori indirimi).
--
-- Idempotent: tekrar calistirilabilir (IF NOT EXISTS, DROP ... IF EXISTS, CREATE OR REPLACE).
-- Yeni tablolarda RLS aktif; anon erisimi yalnizca vitrinde gosterilen veriyle sinirlidir.

-- ---------------------------------------------------------------------------
-- 1) Kampanya alanlari ve yeni kural tipleri
-- ---------------------------------------------------------------------------
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS target_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS target_brand text,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS discount_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS gift_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS gift_trigger text;

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_type_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_type_check CHECK (campaign_type IN (
  'buy_x_get_y', 'cart_threshold_discount', 'tiered_quantity', 'payment_method', 'scheduled_percent', 'gift_product'));

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_payment_method_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_payment_method_check CHECK (
  payment_method IS NULL OR payment_method IN ('cod', 'transfer', 'card', 'paytr_link'));

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_discount_amount_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_discount_amount_check CHECK (discount_amount IS NULL OR discount_amount > 0);

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_payment_fields_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_payment_fields_check CHECK (
  campaign_type <> 'payment_method' OR (
    payment_method IS NOT NULL AND (
      (discount_percent > 0 AND discount_percent <= 100 AND discount_amount IS NULL) OR
      (discount_amount > 0 AND discount_percent IS NULL))));

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_scheduled_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_scheduled_check CHECK (
  campaign_type <> 'scheduled_percent' OR (
    discount_percent > 0 AND discount_percent <= 100 AND (target_category_id IS NOT NULL OR target_brand IS NOT NULL)));

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_gift_trigger_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_gift_trigger_check CHECK (
  gift_trigger IS NULL OR gift_trigger IN ('cart_threshold', 'target_product'));

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_gift_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_gift_check CHECK (
  campaign_type <> 'gift_product' OR (
    gift_product_id IS NOT NULL AND gift_trigger IS NOT NULL AND (
      (gift_trigger = 'cart_threshold' AND min_cart_amount > 0) OR
      (gift_trigger = 'target_product' AND target_product_id IS NOT NULL))));

-- ---------------------------------------------------------------------------
-- 2) Kademeli adet kampanyasi basamaklari
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  min_quantity integer NOT NULL CHECK (min_quantity >= 1),
  max_quantity integer CHECK (max_quantity IS NULL OR max_quantity >= min_quantity),
  discount_percent numeric(5,2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_tiers_campaign_idx ON public.campaign_tiers(campaign_id);

GRANT SELECT ON public.campaign_tiers TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_tiers TO authenticated;
GRANT ALL ON public.campaign_tiers TO service_role;
ALTER TABLE public.campaign_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read tiers of active campaigns" ON public.campaign_tiers;
CREATE POLICY "public read tiers of active campaigns" ON public.campaign_tiers FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c.id = campaign_tiers.campaign_id AND c.is_active
      AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.ends_at IS NULL OR c.ends_at > now())));
DROP POLICY IF EXISTS "admin manage campaign tiers" ON public.campaign_tiers;
CREATE POLICY "admin manage campaign tiers" ON public.campaign_tiers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- ---------------------------------------------------------------------------
-- 3) Dinamik ozellik filtresi gorunurlugu (otomatik algilanan spec anahtarlari)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_spec_filters (
  spec_key text PRIMARY KEY CHECK (char_length(spec_key) BETWEEN 1 AND 120),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  is_visible boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_spec_filters TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_spec_filters TO authenticated;
GRANT ALL ON public.product_spec_filters TO service_role;
ALTER TABLE public.product_spec_filters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read spec filters" ON public.product_spec_filters;
CREATE POLICY "public read spec filters" ON public.product_spec_filters FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "catalog managers manage spec filters" ON public.product_spec_filters;
CREATE POLICY "catalog managers manage spec filters" ON public.product_spec_filters FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'));

DROP TRIGGER IF EXISTS product_spec_filters_set_updated_at ON public.product_spec_filters;
CREATE TRIGGER product_spec_filters_set_updated_at BEFORE UPDATE ON public.product_spec_filters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4) Tedarikci XML senkronizasyonu: tedarikciler, urun baglantilari, fiyat kurallari
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  feed_url text NOT NULL CHECK (feed_url ~* '^https?://'),
  items_path text NOT NULL DEFAULT '',
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(mapping) = 'object'),
  default_markup_percent numeric(7,2) NOT NULL DEFAULT 0 CHECK (default_markup_percent >= 0),
  default_markup_fixed numeric(12,2) NOT NULL DEFAULT 0 CHECK (default_markup_fixed >= 0),
  vat_percent numeric(5,2) NOT NULL DEFAULT 20 CHECK (vat_percent >= 0 AND vat_percent <= 100),
  is_active boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_sync_status text CHECK (last_sync_status IS NULL OR last_sync_status IN ('running', 'ok', 'error')),
  last_sync_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.suppliers IS 'PRIVATE: tedarikci feed adresleri ve alan eslemeleri. Yalnizca admin ve katalog editoru.';

CREATE TABLE IF NOT EXISTS public.supplier_product_links (
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  external_sku text NOT NULL CHECK (char_length(external_sku) BETWEEN 1 AND 120),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (supplier_id, external_sku),
  CONSTRAINT supplier_product_links_product_unique UNIQUE (product_id)
);

CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  cost_min numeric(12,2) CHECK (cost_min IS NULL OR cost_min >= 0),
  cost_max numeric(12,2) CHECK (cost_max IS NULL OR cost_max >= 0),
  markup_percent numeric(7,2) NOT NULL DEFAULT 0 CHECK (markup_percent >= 0),
  fixed_markup numeric(12,2) NOT NULL DEFAULT 0 CHECK (fixed_markup >= 0),
  priority integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pricing_rules_cost_range_check CHECK (cost_min IS NULL OR cost_max IS NULL OR cost_max >= cost_min)
);
CREATE INDEX IF NOT EXISTS pricing_rules_supplier_idx ON public.pricing_rules(supplier_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers, public.supplier_product_links, public.pricing_rules TO authenticated;
GRANT ALL ON public.suppliers, public.supplier_product_links, public.pricing_rules TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_product_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "catalog managers manage suppliers" ON public.suppliers;
CREATE POLICY "catalog managers manage suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'));
DROP POLICY IF EXISTS "catalog managers manage supplier links" ON public.supplier_product_links;
CREATE POLICY "catalog managers manage supplier links" ON public.supplier_product_links FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'));
DROP POLICY IF EXISTS "catalog managers manage pricing rules" ON public.pricing_rules;
CREATE POLICY "catalog managers manage pricing rules" ON public.pricing_rules FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'catalog_editor'));

DROP TRIGGER IF EXISTS suppliers_set_updated_at ON public.suppliers;
CREATE TRIGGER suppliers_set_updated_at BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5) Kampanya hesabi: ortak hedef eslesmesi
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.normalized_cart_items(jsonb); -- return type gained "brand"
CREATE OR REPLACE FUNCTION public.normalized_cart_items(_items jsonb)
RETURNS TABLE(product_id uuid, variant_id uuid, category_id uuid, brand text, title text, unit_price numeric, quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  it jsonb;
  q integer;
  v record;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.category_id, p.brand, p.title, coalesce(pv.price_override, p.base_price) AS unit_price, q AS quantity
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.category_id, p.brand, p.title, p.base_price AS unit_price, q AS quantity
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir Ã¼rÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
    product_id := v.product_id; variant_id := v.variant_id; category_id := v.category_id;
    brand := v.brand; title := v.title; unit_price := v.unit_price; quantity := v.quantity;
    RETURN NEXT;
  END LOOP;
END $function$;
REVOKE EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.campaign_targets_item(_c public.campaigns, _product_id uuid, _category_id uuid, _brand text)
RETURNS boolean LANGUAGE sql STABLE AS $function$
  SELECT (_c.target_product_id IS NULL OR _c.target_product_id = _product_id)
     AND (_c.target_category_id IS NULL OR _c.target_category_id = _category_id)
     AND (_c.target_brand IS NULL OR lower(trim(_c.target_brand)) = lower(trim(coalesce(_brand, ''))));
$function$;
REVOKE EXECUTE ON FUNCTION public.campaign_targets_item(public.campaigns, uuid, uuid, text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.campaign_discount_for(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.campaign_discount_for(_campaign_id uuid, _items jsonb, _payment_method text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  c public.campaigns%ROWTYPE;
  v_subtotal numeric(12,2);
  v_eligible numeric(12,2);
  v_quantity integer;
  v_free integer;
  v_pct numeric(5,2);
  v_discount numeric(12,2) := 0;
BEGIN
  SELECT * INTO c FROM public.campaigns WHERE id = _campaign_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT coalesce(sum(n.unit_price * n.quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items) n;
  SELECT coalesce(sum(n.unit_price * n.quantity), 0), coalesce(sum(n.quantity), 0)::integer
    INTO v_eligible, v_quantity
    FROM public.normalized_cart_items(_items) n
   WHERE public.campaign_targets_item(c, n.product_id, n.category_id, n.brand);

  CASE c.campaign_type
    WHEN 'buy_x_get_y' THEN
      v_free := floor(v_quantity / c.min_quantity) * (c.min_quantity - c.pay_quantity);
      IF v_free > 0 THEN
        WITH units AS (
          SELECT n.unit_price FROM public.normalized_cart_items(_items) n
          CROSS JOIN LATERAL generate_series(1, n.quantity)
          WHERE public.campaign_targets_item(c, n.product_id, n.category_id, n.brand)
        ), cheapest AS (
          SELECT unit_price FROM units ORDER BY unit_price LIMIT v_free
        )
        SELECT coalesce(sum(unit_price), 0) INTO v_discount FROM cheapest;
      END IF;
    WHEN 'cart_threshold_discount' THEN
      IF v_subtotal < c.min_cart_amount THEN RETURN 0; END IF;
      v_discount := round(v_eligible * least(c.discount_percent, 100) / 100, 2);
    WHEN 'scheduled_percent' THEN
      v_discount := round(v_eligible * least(c.discount_percent, 100) / 100, 2);
    WHEN 'tiered_quantity' THEN
      SELECT t.discount_percent INTO v_pct FROM public.campaign_tiers t
       WHERE t.campaign_id = c.id AND v_quantity >= t.min_quantity AND (t.max_quantity IS NULL OR v_quantity <= t.max_quantity)
       ORDER BY t.min_quantity DESC LIMIT 1;
      IF v_pct IS NOT NULL THEN v_discount := round(v_eligible * least(v_pct, 100) / 100, 2); END IF;
    WHEN 'payment_method' THEN
      IF _payment_method IS NULL OR _payment_method <> c.payment_method THEN RETURN 0; END IF;
      IF c.discount_amount IS NOT NULL THEN
        v_discount := least(c.discount_amount, v_eligible);
      ELSE
        v_discount := round(v_eligible * least(c.discount_percent, 100) / 100, 2);
      END IF;
    ELSE
      v_discount := 0; -- gift_product is an item, not a price discount
  END CASE;
  RETURN least(v_subtotal, greatest(v_discount, 0));
END $function$;
REVOKE EXECUTE ON FUNCTION public.campaign_discount_for(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) Kupon + kampanya birlesimi (odeme tipi parametresi eklendi)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.calculate_cart_discounts_internal(jsonb, text, boolean);
CREATE OR REPLACE FUNCTION public.calculate_cart_discounts_internal(_items jsonb, _code text, _lock_coupon boolean, _payment_method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_subtotal numeric(12,2) := 0;
  v_code text := nullif(trim(coalesce(_code, '')), '');
  cp public.coupons%ROWTYPE;
  c public.campaigns%ROWTYPE;
  v_candidates jsonb := '[]'::jsonb;
  candidate jsonb;
  v_discount numeric(12,2);
  v_group_discount numeric(12,2) := 0;
  v_group_name text := '';
  v_group_ids jsonb := '[]'::jsonb;
  v_group_coupon_mode text := 'best';
  v_base numeric(12,2);
  v_candidate_coupon numeric(12,2);
  v_candidate_total numeric(12,2);
  v_best numeric(12,2) := 0;
  v_best_campaign numeric(12,2) := 0;
  v_best_coupon numeric(12,2) := 0;
  v_best_campaign_name text;
  v_best_campaign_ids jsonb := '[]'::jsonb;
  v_best_code text;
  v_message text;
BEGIN
  SELECT coalesce(sum(unit_price * quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items);

  IF v_code IS NOT NULL THEN
    IF _lock_coupon THEN
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code) FOR UPDATE;
    ELSE
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code);
    END IF;
    IF NOT FOUND OR NOT cp.is_active THEN RAISE EXCEPTION 'Kupon kodu geÃ§ersiz'; END IF;
    IF cp.expires_at IS NOT NULL AND cp.expires_at < now() THEN RAISE EXCEPTION 'Kuponun sÃ¼resi dolmuÅŸ'; END IF;
    IF cp.usage_limit IS NOT NULL AND cp.used_count >= cp.usage_limit THEN RAISE EXCEPTION 'Kupon kullanÄ±m limiti dolmuÅŸ'; END IF;
    IF v_subtotal < cp.min_order_amount THEN RAISE EXCEPTION 'Bu kupon iÃ§in minimum sepet tutarÄ± % TL', cp.min_order_amount; END IF;
    v_best_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_subtotal * least(cp.discount_value, 100) / 100, 2)
                          ELSE least(cp.discount_value, v_subtotal) END;
    v_best := v_best_coupon;
    v_best_code := cp.code;
  END IF;

  FOR c IN SELECT * FROM public.campaigns
    WHERE is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
      AND campaign_type <> 'gift_product'
    ORDER BY created_at, id LOOP
    v_discount := public.campaign_discount_for(c.id, _items, _payment_method);
    IF v_discount <= 0 THEN CONTINUE; END IF;
    IF c.campaign_combination = 'best' THEN
      v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
        'ids', jsonb_build_array(c.id), 'name', c.name, 'discount', v_discount,
        'coupon_combination', c.coupon_combination
      ));
    ELSE
      v_group_discount := v_group_discount + v_discount;
      v_group_name := nullif(concat_ws(' + ', nullif(v_group_name, ''), c.name), '');
      v_group_ids := v_group_ids || jsonb_build_array(c.id);
      v_group_coupon_mode := c.coupon_combination;
    END IF;
  END LOOP;

  IF v_group_discount > 0 THEN
    v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
      'ids', v_group_ids, 'name', v_group_name, 'discount', least(v_group_discount, v_subtotal),
      'coupon_combination', v_group_coupon_mode
    ));
  END IF;

  FOR candidate IN SELECT * FROM jsonb_array_elements(v_candidates) LOOP
    v_discount := least((candidate->>'discount')::numeric, v_subtotal);
    v_base := v_subtotal - v_discount;
    v_candidate_coupon := 0;
    IF candidate->>'coupon_combination' = 'stack' AND cp.id IS NOT NULL AND v_base >= cp.min_order_amount THEN
      v_candidate_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_base * least(cp.discount_value, 100) / 100, 2)
                                 ELSE least(cp.discount_value, v_base) END;
    END IF;
    v_candidate_total := least(v_subtotal, v_discount + v_candidate_coupon);
    IF v_candidate_total > v_best THEN
      v_best := v_candidate_total;
      v_best_campaign := v_discount;
      v_best_coupon := v_candidate_total - v_discount;
      v_best_campaign_name := candidate->>'name';
      v_best_campaign_ids := candidate->'ids';
      v_best_code := CASE WHEN v_best_coupon > 0 THEN cp.code ELSE NULL END;
    END IF;
  END LOOP;

  IF v_best = 0 THEN v_best_coupon := 0; v_best_code := NULL; END IF;
  IF _lock_coupon AND v_best_code IS NOT NULL THEN
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.id;
  END IF;
  IF v_code IS NOT NULL AND v_best_code IS NULL AND v_best_campaign_name IS NOT NULL THEN
    v_message := 'Otomatik kampanya kupondan daha avantajlÄ± olduÄŸu veya kupon minimumu kalan tutarda karÅŸÄ±lanmadÄ±ÄŸÄ± iÃ§in kupon uygulanmadÄ±.';
  END IF;

  RETURN jsonb_build_object(
    'subtotal', v_subtotal,
    'campaign_id', CASE WHEN jsonb_array_length(v_best_campaign_ids) = 1 THEN v_best_campaign_ids->>0 ELSE NULL END,
    'campaign_ids', v_best_campaign_ids,
    'campaign_name', v_best_campaign_name,
    'campaign_discount', v_best_campaign,
    'coupon_code', v_best_code,
    'coupon_discount', v_best_coupon,
    'total_discount', v_best,
    'coupon_message', v_message
  );
END $function$;
REVOKE EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean, text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.calculate_cart_discounts(jsonb, text);
CREATE OR REPLACE FUNCTION public.calculate_cart_discounts(_items jsonb, _code text DEFAULT NULL, _payment_method text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $function$
  SELECT public.calculate_cart_discounts_internal(_items, _code, false, _payment_method);
$function$;
REVOKE EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7) Hediye urun kampanyasi: sepet baraji veya hedef urun kosulu
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.campaign_gifts_internal(_items jsonb)
RETURNS TABLE(campaign_id uuid, campaign_name text, product_id uuid, title text, image_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
#variable_conflict use_column
DECLARE
  c public.campaigns%ROWTYPE;
  v_subtotal numeric(12,2);
  v_ok boolean;
BEGIN
  SELECT coalesce(sum(n.unit_price * n.quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items) n;
  FOR c IN SELECT * FROM public.campaigns
    WHERE campaign_type = 'gift_product' AND is_active
      AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
    ORDER BY created_at, id LOOP
    IF c.gift_trigger = 'cart_threshold' THEN
      v_ok := v_subtotal >= c.min_cart_amount;
    ELSE
      SELECT EXISTS (SELECT 1 FROM public.normalized_cart_items(_items) n WHERE n.product_id = c.target_product_id) INTO v_ok;
    END IF;
    CONTINUE WHEN NOT coalesce(v_ok, false);
    RETURN QUERY
      SELECT c.id, c.name, p.id, p.title,
        (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1)
      FROM public.products p
      WHERE p.id = c.gift_product_id AND p.is_active AND NOT p.has_variants AND p.stock_quantity >= 1;
  END LOOP;
END $function$;
REVOKE EXECUTE ON FUNCTION public.campaign_gifts_internal(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cart_gifts(_items jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'campaign_id', g.campaign_id, 'campaign_name', g.campaign_name, 'product_id', g.product_id,
    'title', g.title, 'image_url', g.image_url) ORDER BY g.campaign_name), '[]'::jsonb)
  FROM public.campaign_gifts_internal(_items) g;
$function$;
REVOKE EXECUTE ON FUNCTION public.cart_gifts(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_gifts(jsonb) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8) Siparis olusturma: odeme tipi indirimi + hediye urun kalemleri
--    (Faz 3A ile ayni kurallar; yalnizca kampanya cagrilari ve hediye adimi degisti.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  cp record; it jsonb; v record; q int; s record; g record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
  v_invoice_type text := coalesce(_customer->>'invoice_type', 'individual');
  v_company text := left(trim(coalesce(_customer->>'company_name', '')), 160);
  v_tax_office text := left(trim(coalesce(_customer->>'tax_office', '')), 120);
  v_tax_number text := nullif(regexp_replace(coalesce(_customer->>'tax_number', ''), '[^0-9]', '', 'g'), '');
  v_session text := nullif(trim(coalesce(_customer->>'cart_session_id', '')), '');
  v_totals jsonb;
  v_campaign_discount numeric(12,2);
  v_coupon_discount numeric(12,2);
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ã–n Bilgilendirme Formu ve Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi onaylanmalÄ±dÄ±r';
  END IF;
  IF v_invoice_type NOT IN ('individual', 'corporate') THEN RAISE EXCEPTION 'GeÃ§ersiz fatura tipi'; END IF;
  IF v_invoice_type = 'corporate' THEN
    IF v_company = '' OR v_tax_office = '' THEN RAISE EXCEPTION 'Kurumsal fatura iÃ§in firma unvanÄ± ve vergi dairesi zorunludur'; END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10}$' THEN RAISE EXCEPTION 'Kurumsal fatura iÃ§in 10 haneli VKN zorunludur'; END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NOT NULL AND v_tax_number !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'Bireysel fatura iÃ§in 11 haneli TCKN girin veya alanÄ± boÅŸ bÄ±rakÄ±n'; END IF;
  END IF;
  IF v_session IS NOT NULL AND v_session !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'GeÃ§ersiz sepet oturumu'; END IF;

  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip, invoice_type, company_name, tax_office, tax_number)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  -- Hediye urunler: kosul sepette saglanirken 0 TL kalem olarak eklenir; stoktan bir adet duser.
  FOR g IN SELECT * FROM public.campaign_gifts_internal(_items) LOOP
    PERFORM 1 FROM public.products WHERE id = g.product_id FOR UPDATE;
    UPDATE public.products SET stock_quantity = stock_quantity - 1 WHERE id = g.product_id AND stock_quantity >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Hediye Ã¼rÃ¼n stoÄŸu tÃ¼kendi'; END IF;
    INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
    VALUES (v_order_id, g.product_id, NULL, g.title, 'Hediye', g.image_url, 0, 1);
  END LOOP;

  v_totals := public.calculate_cart_discounts_internal(_items, nullif(trim(coalesce(_customer->>'coupon_code', '')), ''), true, v_payment);
  v_campaign_discount := coalesce((v_totals->>'campaign_discount')::numeric, 0);
  v_coupon_discount := coalesce((v_totals->>'coupon_discount')::numeric, 0);
  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping,
    discount_amount = v_coupon_discount, coupon_code = v_totals->>'coupon_code',
    campaign_discount = v_campaign_discount, campaign_name = v_totals->>'campaign_name',
    total_amount = v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping
  WHERE id = v_order_id;

  IF v_session IS NOT NULL THEN
    UPDATE public.abandoned_carts SET status = 'converted', updated_at = now()
     WHERE session_id = v_session AND status <> 'converted';
  END IF;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
    'total', v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping,
    'campaign_discount', v_campaign_discount, 'coupon_discount', v_coupon_discount);
END $function$;
REVOKE EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated;
-- Idempotent seed for shipping_carriers. Ensures the admin "Kargo FirmalarÄ±"
-- table always has rows even if the initial seed migration was skipped or the
-- table was truncated.
INSERT INTO public.shipping_carriers
  (code, name, api_code, fixed_fee, free_shipping_threshold, is_active, is_default, sort_order)
VALUES
  ('yurtici', 'YurtiÃ§i Kargo', '', 79.90, 750, true, true, 1),
  ('aras', 'Aras Kargo', '', 79.90, 750, true, false, 2),
  ('mng_dhl', 'MNG/DHL', '', 79.90, 750, true, false, 3),
  ('surat', 'SÃ¼rat Kargo', '', 79.90, 750, true, false, 4),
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
-- Add barcode_url to orders for Geliver shipping labels.
alter table public.orders add column if not exists barcode_url text;

comment on column public.orders.barcode_url is 'Shipping label/barcode PDF URL returned by Geliver.';
-- Add Meta Conversions API fields to store_settings.
alter table public.store_settings add column if not exists meta_capi_access_token text;
alter table public.store_settings add column if not exists meta_test_event_code text;

comment on column public.store_settings.meta_capi_access_token is 'Meta Conversions API access token for server-side Purchase events.';
comment on column public.store_settings.meta_test_event_code is 'Optional Meta CAPI test_event_code for debugging server events.';
-- Email provider settings on store_settings.
alter table public.store_settings
  add column if not exists email_provider text default 'smtp',
  add column if not exists smtp_host text,
  add column if not exists smtp_port integer,
  add column if not exists smtp_secure boolean default true,
  add column if not exists smtp_user text,
  add column if not exists smtp_pass text,
  add column if not exists email_from_name text,
  add column if not exists email_from_address text,
  add column if not exists marketing_from_address text,
  add column if not exists resend_api_key text;

alter table public.store_settings drop constraint if exists store_settings_email_provider_check;
alter table public.store_settings add constraint store_settings_email_provider_check
  check (email_provider in ('brevo', 'ses', 'smtp', 'resend'));

comment on column public.store_settings.email_provider is 'Active email provider: brevo, ses, smtp, resend.';
comment on column public.store_settings.smtp_pass is 'SMTP password or API key; server-only.';
comment on column public.store_settings.resend_api_key is 'Resend API key; server-only.';

-- Email send logs.
create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  template text not null,
  to_address text not null,
  subject text not null,
  status text not null default 'pending',
  provider text,
  error_message text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  constraint email_logs_status_check check (status in ('pending', 'sent', 'failed'))
);

comment on table public.email_logs is 'Outbound email delivery log for order, shipping and marketing notifications.';

-- Enable RLS and allow only admins/service role to read/write.
alter table public.email_logs enable row level security;

drop policy if exists "Admins can manage email logs" on public.email_logs;
create policy "Admins can manage email logs"
  on public.email_logs
  for all
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
-- Idempotent PostgREST schema cache reload.
-- Run after adding columns/tables so the REST API exposes them immediately.
DO $$
BEGIN
  PERFORM pg_notify('pgrst', 'reload schema');
END
$$;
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
-- Invoice customer type hardening + orders.user_id safety.
-- 1) Individual orders must carry a valid TCKN (11111111111 is the e-ArÅŸiv code).
-- 2) Corporate orders accept a 10-digit VKN or an 11-digit TCKN (sole proprietor).
-- 3) orders.user_id is resolved through profiles, so a missing profile row
--    stores NULL instead of violating orders_user_id_fkey.

CREATE OR REPLACE FUNCTION public.is_valid_tckn(_value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $fn$
DECLARE
  v text := regexp_replace(coalesce(_value, ''), '[^0-9]', '', 'g');
  d int[];
  odd_sum int;
  even_sum int;
  tenth int;
  eleventh int;
BEGIN
  IF v !~ '^[1-9][0-9]{10}$' THEN RETURN false; END IF;
  d := string_to_array(v, NULL)::int[];
  odd_sum := d[1] + d[3] + d[5] + d[7] + d[9];
  even_sum := d[2] + d[4] + d[6] + d[8];
  tenth := ((odd_sum * 7 - even_sum) % 10 + 10) % 10;
  IF tenth <> d[10] THEN RETURN false; END IF;
  eleventh := (d[1] + d[2] + d[3] + d[4] + d[5] + d[6] + d[7] + d[8] + d[9] + d[10]) % 10;
  RETURN eleventh = d[11];
END;
$fn$;

CREATE OR REPLACE FUNCTION public.is_valid_vkn(_value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $fn$
DECLARE
  v text := regexp_replace(coalesce(_value, ''), '[^0-9]', '', 'g');
  d int[];
  i int;
  tmp int;
  res int;
  total int := 0;
  check_digit int;
BEGIN
  IF v !~ '^[0-9]{10}$' THEN RETURN false; END IF;
  d := string_to_array(v, NULL)::int[];
  FOR i IN 0..8 LOOP
    tmp := (d[i + 1] + (9 - i)) % 10;
    CONTINUE WHEN tmp = 0;
    res := ((tmp * (2 ^ (9 - i)))::int % 9);
    IF res = 0 THEN res := 9; END IF;
    total := total + res;
  END LOOP;
  check_digit := (10 - (total % 10)) % 10;
  RETURN check_digit = d[10];
END;
$fn$;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  cp record; it jsonb; v record; q int; s record; g record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
  v_invoice_type text := coalesce(_customer->>'invoice_type', 'individual');
  v_company text := left(trim(coalesce(_customer->>'company_name', '')), 160);
  v_tax_office text := left(trim(coalesce(_customer->>'tax_office', '')), 120);
  v_tax_number text := nullif(regexp_replace(coalesce(_customer->>'tax_number', ''), '[^0-9]', '', 'g'), '');
  v_session text := nullif(trim(coalesce(_customer->>'cart_session_id', '')), '');
  v_totals jsonb;
  v_campaign_discount numeric(12,2);
  v_coupon_discount numeric(12,2);
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ã–n Bilgilendirme Formu ve Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi onaylanmalÄ±dÄ±r';
  END IF;
  IF v_invoice_type NOT IN ('individual', 'corporate') THEN RAISE EXCEPTION 'GeÃ§ersiz fatura tipi'; END IF;
  IF v_invoice_type = 'corporate' THEN
    IF v_company = '' OR length(v_tax_office) < 2 THEN
      RAISE EXCEPTION 'Kurumsal fatura iÃ§in firma unvanÄ± ve vergi dairesi zorunludur';
    END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10,11}$' THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF v_tax_number = repeat(left(v_tax_number, 1), length(v_tax_number)) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 10 AND NOT public.is_valid_vkn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 11 AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{11}$' THEN
      RAISE EXCEPTION 'GeÃ§erli bir 11 haneli T.C. Kimlik NumarasÄ± giriniz (veya 11111111111 kullanÄ±nÄ±z).';
    END IF;
    IF v_tax_number <> '11111111111' AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'GeÃ§erli bir 11 haneli T.C. Kimlik NumarasÄ± giriniz (veya 11111111111 kullanÄ±nÄ±z).';
    END IF;
  END IF;
  IF v_session IS NOT NULL AND v_session !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'GeÃ§ersiz sepet oturumu'; END IF;

  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip, invoice_type, company_name, tax_office, tax_number)
  VALUES ((SELECT id FROM public.profiles WHERE id = auth.uid()), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  -- Hediye urunler: kosul sepette saglanirken 0 TL kalem olarak eklenir; stoktan bir adet duser.
  FOR g IN SELECT * FROM public.campaign_gifts_internal(_items) LOOP
    PERFORM 1 FROM public.products WHERE id = g.product_id FOR UPDATE;
    UPDATE public.products SET stock_quantity = stock_quantity - 1 WHERE id = g.product_id AND stock_quantity >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Hediye Ã¼rÃ¼n stoÄŸu tÃ¼kendi'; END IF;
    INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
    VALUES (v_order_id, g.product_id, NULL, g.title, 'Hediye', g.image_url, 0, 1);
  END LOOP;

  v_totals := public.calculate_cart_discounts_internal(_items, nullif(trim(coalesce(_customer->>'coupon_code', '')), ''), true, v_payment);
  v_campaign_discount := coalesce((v_totals->>'campaign_discount')::numeric, 0);
  v_coupon_discount := coalesce((v_totals->>'coupon_discount')::numeric, 0);
  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping,
    discount_amount = v_coupon_discount, coupon_code = v_totals->>'coupon_code',
    campaign_discount = v_campaign_discount, campaign_name = v_totals->>'campaign_name',
    total_amount = v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping
  WHERE id = v_order_id;

  IF v_session IS NOT NULL THEN
    UPDATE public.abandoned_carts SET status = 'converted', updated_at = now()
     WHERE session_id = v_session AND status <> 'converted';
  END IF;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
    'total', v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping,
    'campaign_discount', v_campaign_discount, 'coupon_discount', v_coupon_discount);
END $function$;

REVOKE EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_valid_tckn(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_valid_vkn(text) TO anon, authenticated, service_role;
-- B2B minimum order quantity (MOQ) and quantity based tiered pricing.
-- Product metadata lives in products.specifications as _meta_moq / _meta_price_tiers.

-- ---------------------------------------------------------------------------
-- 1) Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_b2b_moq(p_specs jsonb)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_raw text;
  v_moq integer;
BEGIN
  IF jsonb_typeof(p_specs) <> 'array' THEN RETURN 1; END IF;

  SELECT s->>'value'
    INTO v_raw
    FROM jsonb_array_elements(p_specs) s
   WHERE lower(trim(coalesce(s->>'key', ''))) = '_meta_moq'
   LIMIT 1;

  IF v_raw IS NULL OR trim(v_raw) = '' THEN RETURN 1; END IF;

  BEGIN
    v_moq := floor(v_raw::numeric)::integer;
  EXCEPTION WHEN others THEN
    RETURN 1;
  END;

  IF v_moq IS NULL THEN RETURN 1; END IF;
  RETURN least(100000, greatest(1, v_moq));
END $fn$;

CREATE OR REPLACE FUNCTION public.resolve_b2b_unit_price(p_base_price numeric, p_specs jsonb, p_qty integer)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_result numeric := round(coalesce(p_base_price, 0), 2);
  v_raw jsonb;
  v_tiers jsonb;
  v_tier jsonb;
  v_min integer;
  v_unit numeric;
  v_pct numeric;
  v_best_min integer;
  v_best_unit numeric;
  v_best_pct numeric := 0;
BEGIN
  IF jsonb_typeof(p_specs) <> 'array' THEN RETURN v_result; END IF;

  SELECT s->'value'
    INTO v_raw
    FROM jsonb_array_elements(p_specs) s
   WHERE lower(trim(coalesce(s->>'key', ''))) = '_meta_price_tiers'
   LIMIT 1;

  IF v_raw IS NULL OR jsonb_typeof(v_raw) = 'null' THEN RETURN v_result; END IF;

  IF jsonb_typeof(v_raw) = 'string' THEN
    BEGIN
      v_tiers := (v_raw #>> '{}')::jsonb;
    EXCEPTION WHEN others THEN
      RETURN v_result;
    END;
  ELSIF jsonb_typeof(v_raw) = 'array' THEN
    v_tiers := v_raw;
  ELSE
    RETURN v_result;
  END IF;

  IF v_tiers IS NULL OR jsonb_typeof(v_tiers) <> 'array' THEN RETURN v_result; END IF;

  FOR v_tier IN SELECT * FROM jsonb_array_elements(v_tiers) LOOP
    CONTINUE WHEN jsonb_typeof(v_tier) <> 'object';

    v_min := NULL;
    BEGIN
      v_min := floor((v_tier->>'minQty')::numeric)::integer;
    EXCEPTION WHEN others THEN
      v_min := NULL;
    END;
    CONTINUE WHEN v_min IS NULL OR v_min < 2 OR v_min > coalesce(p_qty, 0);
    CONTINUE WHEN v_best_min IS NOT NULL AND v_min <= v_best_min;

    v_unit := NULL;
    v_pct := 0;
    BEGIN
      IF jsonb_typeof(v_tier->'unitPrice') = 'number' THEN
        v_unit := (v_tier->>'unitPrice')::numeric;
      END IF;
    EXCEPTION WHEN others THEN
      v_unit := NULL;
    END;
    BEGIN
      IF jsonb_typeof(v_tier->'discountPercent') = 'number' THEN
        v_pct := (v_tier->>'discountPercent')::numeric;
      END IF;
    EXCEPTION WHEN others THEN
      v_pct := 0;
    END;

    IF v_unit IS NOT NULL AND v_unit <= 0 THEN v_unit := NULL; END IF;
    v_pct := least(100, greatest(0, coalesce(v_pct, 0)));
    CONTINUE WHEN v_unit IS NULL AND v_pct <= 0;

    v_best_min := v_min;
    v_best_unit := v_unit;
    v_best_pct := v_pct;
  END LOOP;

  IF v_best_min IS NULL THEN RETURN v_result; END IF;
  IF v_best_unit IS NOT NULL AND v_best_unit > 0 THEN RETURN round(v_best_unit, 2); END IF;
  RETURN round(coalesce(p_base_price, 0) * (1 - v_best_pct / 100), 2);
END $fn$;

REVOKE EXECUTE ON FUNCTION public.resolve_b2b_moq(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_b2b_unit_price(numeric, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_b2b_moq(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_b2b_unit_price(numeric, jsonb, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 2) Cart normalisation: MOQ guard + tier price for every line
--    (return shape kept identical to the previous version)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.normalized_cart_items(jsonb);
CREATE OR REPLACE FUNCTION public.normalized_cart_items(_items jsonb)
RETURNS TABLE(product_id uuid, variant_id uuid, category_id uuid, brand text, title text, unit_price numeric, quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  it jsonb;
  q integer;
  v record;
  v_moq integer;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'GeÃ§ersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 10000 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.category_id, p.brand, p.title,
             coalesce(pv.price_override, p.base_price) AS base_price, p.specifications
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.category_id, p.brand, p.title,
             p.base_price AS base_price, p.specifications
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir Ã¼rÃ¼n artÄ±k satÄ±ÅŸta deÄŸil'; END IF;

    v_moq := public.resolve_b2b_moq(v.specifications);
    IF q < v_moq THEN RAISE EXCEPTION '% iÃ§in minimum sipariÅŸ adedi % adettir', v.title, v_moq; END IF;

    product_id := v.product_id; variant_id := v.variant_id; category_id := v.category_id;
    brand := v.brand; title := v.title;
    unit_price := public.resolve_b2b_unit_price(v.base_price, v.specifications, q);
    quantity := v.quantity;
    RETURN NEXT;
  END LOOP;
END $function$;
REVOKE EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- 3) Coupon + campaign combination (same rules as before; unit prices already
--    include the B2B tier through normalized_cart_items)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_cart_discounts_internal(_items jsonb, _code text, _lock_coupon boolean, _payment_method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_subtotal numeric(12,2) := 0;
  v_code text := nullif(trim(coalesce(_code, '')), '');
  cp public.coupons%ROWTYPE;
  c public.campaigns%ROWTYPE;
  v_candidates jsonb := '[]'::jsonb;
  candidate jsonb;
  v_discount numeric(12,2);
  v_group_discount numeric(12,2) := 0;
  v_group_name text := '';
  v_group_ids jsonb := '[]'::jsonb;
  v_group_coupon_mode text := 'best';
  v_base numeric(12,2);
  v_candidate_coupon numeric(12,2);
  v_candidate_total numeric(12,2);
  v_best numeric(12,2) := 0;
  v_best_campaign numeric(12,2) := 0;
  v_best_coupon numeric(12,2) := 0;
  v_best_campaign_name text;
  v_best_campaign_ids jsonb := '[]'::jsonb;
  v_best_code text;
  v_message text;
BEGIN
  SELECT coalesce(sum(unit_price * quantity), 0) INTO v_subtotal FROM public.normalized_cart_items(_items);

  IF v_code IS NOT NULL THEN
    IF _lock_coupon THEN
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code) FOR UPDATE;
    ELSE
      SELECT * INTO cp FROM public.coupons WHERE upper(code) = upper(v_code);
    END IF;
    IF NOT FOUND OR NOT cp.is_active THEN RAISE EXCEPTION 'Kupon kodu geÃ§ersiz'; END IF;
    IF cp.expires_at IS NOT NULL AND cp.expires_at < now() THEN RAISE EXCEPTION 'Kuponun sÃ¼resi dolmuÅŸ'; END IF;
    IF cp.usage_limit IS NOT NULL AND cp.used_count >= cp.usage_limit THEN RAISE EXCEPTION 'Kupon kullanÄ±m limiti dolmuÅŸ'; END IF;
    IF v_subtotal < cp.min_order_amount THEN RAISE EXCEPTION 'Bu kupon iÃ§in minimum sepet tutarÄ± % TL', cp.min_order_amount; END IF;
    v_best_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_subtotal * least(cp.discount_value, 100) / 100, 2)
                          ELSE least(cp.discount_value, v_subtotal) END;
    v_best := v_best_coupon;
    v_best_code := cp.code;
  END IF;

  FOR c IN SELECT * FROM public.campaigns
    WHERE is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
      AND campaign_type <> 'gift_product'
    ORDER BY created_at, id LOOP
    v_discount := public.campaign_discount_for(c.id, _items, _payment_method);
    IF v_discount <= 0 THEN CONTINUE; END IF;
    IF c.campaign_combination = 'best' THEN
      v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
        'ids', jsonb_build_array(c.id), 'name', c.name, 'discount', v_discount,
        'coupon_combination', c.coupon_combination
      ));
    ELSE
      v_group_discount := v_group_discount + v_discount;
      v_group_name := nullif(concat_ws(' + ', nullif(v_group_name, ''), c.name), '');
      v_group_ids := v_group_ids || jsonb_build_array(c.id);
      v_group_coupon_mode := c.coupon_combination;
    END IF;
  END LOOP;

  IF v_group_discount > 0 THEN
    v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
      'ids', v_group_ids, 'name', v_group_name, 'discount', least(v_group_discount, v_subtotal),
      'coupon_combination', v_group_coupon_mode
    ));
  END IF;

  FOR candidate IN SELECT * FROM jsonb_array_elements(v_candidates) LOOP
    v_discount := least((candidate->>'discount')::numeric, v_subtotal);
    v_base := v_subtotal - v_discount;
    v_candidate_coupon := 0;
    IF candidate->>'coupon_combination' = 'stack' AND cp.id IS NOT NULL AND v_base >= cp.min_order_amount THEN
      v_candidate_coupon := CASE WHEN cp.discount_type = 'percentage' THEN round(v_base * least(cp.discount_value, 100) / 100, 2)
                                 ELSE least(cp.discount_value, v_base) END;
    END IF;
    v_candidate_total := least(v_subtotal, v_discount + v_candidate_coupon);
    IF v_candidate_total > v_best THEN
      v_best := v_candidate_total;
      v_best_campaign := v_discount;
      v_best_coupon := v_candidate_total - v_discount;
      v_best_campaign_name := candidate->>'name';
      v_best_campaign_ids := candidate->'ids';
      v_best_code := CASE WHEN v_best_coupon > 0 THEN cp.code ELSE NULL END;
    END IF;
  END LOOP;

  IF v_best = 0 THEN v_best_coupon := 0; v_best_code := NULL; END IF;
  IF _lock_coupon AND v_best_code IS NOT NULL THEN
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.id;
  END IF;
  IF v_code IS NOT NULL AND v_best_code IS NULL AND v_best_campaign_name IS NOT NULL THEN
    v_message := 'Otomatik kampanya kupondan daha avantajlÄ± olduÄŸu veya kupon minimumu kalan tutarda karÅŸÄ±lanmadÄ±ÄŸÄ± iÃ§in kupon uygulanmadÄ±.';
  END IF;

  RETURN jsonb_build_object(
    'subtotal', v_subtotal,
    'campaign_id', CASE WHEN jsonb_array_length(v_best_campaign_ids) = 1 THEN v_best_campaign_ids->>0 ELSE NULL END,
    'campaign_ids', v_best_campaign_ids,
    'campaign_name', v_best_campaign_name,
    'campaign_discount', v_best_campaign,
    'coupon_code', v_best_code,
    'coupon_discount', v_best_coupon,
    'total_discount', v_best,
    'coupon_message', v_message
  );
END $function$;
REVOKE EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean, text) TO service_role;

-- ---------------------------------------------------------------------------
-- 4) Order placement: quantity limit, MOQ guard and tier unit price
--    (invoice validation and profile FK resolution preserved)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  cp record; it jsonb; v record; q int; s record; g record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
  v_invoice_type text := coalesce(_customer->>'invoice_type', 'individual');
  v_company text := left(trim(coalesce(_customer->>'company_name', '')), 160);
  v_tax_office text := left(trim(coalesce(_customer->>'tax_office', '')), 120);
  v_tax_number text := nullif(regexp_replace(coalesce(_customer->>'tax_number', ''), '[^0-9]', '', 'g'), '');
  v_session text := nullif(trim(coalesce(_customer->>'cart_session_id', '')), '');
  v_totals jsonb;
  v_campaign_discount numeric(12,2);
  v_coupon_discount numeric(12,2);
  v_moq integer;
  v_unit numeric(12,2);
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boÅŸ'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Ã‡ok fazla Ã¼rÃ¼n'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ã–n Bilgilendirme Formu ve Mesafeli SatÄ±ÅŸ SÃ¶zleÅŸmesi onaylanmalÄ±dÄ±r';
  END IF;
  IF v_invoice_type NOT IN ('individual', 'corporate') THEN RAISE EXCEPTION 'GeÃ§ersiz fatura tipi'; END IF;
  IF v_invoice_type = 'corporate' THEN
    IF v_company = '' OR length(v_tax_office) < 2 THEN
      RAISE EXCEPTION 'Kurumsal fatura iÃ§in firma unvanÄ± ve vergi dairesi zorunludur';
    END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10,11}$' THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF v_tax_number = repeat(left(v_tax_number, 1), length(v_tax_number)) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 10 AND NOT public.is_valid_vkn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 11 AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal sipariÅŸlerde geÃ§erli bir Vergi NumarasÄ± (10 hane) veya ÅahÄ±s Åirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{11}$' THEN
      RAISE EXCEPTION 'GeÃ§erli bir 11 haneli T.C. Kimlik NumarasÄ± giriniz (veya 11111111111 kullanÄ±nÄ±z).';
    END IF;
    IF v_tax_number <> '11111111111' AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'GeÃ§erli bir 11 haneli T.C. Kimlik NumarasÄ± giriniz (veya 11111111111 kullanÄ±nÄ±z).';
    END IF;
  END IF;
  IF v_session IS NOT NULL AND v_session !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'GeÃ§ersiz sepet oturumu'; END IF;

  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla Ã¶deme iÃ§in e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR Ã¶deme linki iÃ§in e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'GeÃ§ersiz Ã¶deme yÃ¶ntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip, invoice_type, company_name, tax_office, tax_number)
  VALUES ((SELECT id FROM public.profiles WHERE id = auth.uid()), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 10000 THEN RAISE EXCEPTION 'GeÃ§ersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active, p.specifications,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      v_moq := public.resolve_b2b_moq(v.specifications);
      IF q < v_moq THEN RAISE EXCEPTION '% iÃ§in minimum sipariÅŸ adedi % adettir', v.title, v_moq; END IF;
      v_unit := public.resolve_b2b_unit_price(v.price, v.specifications, q);
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v_unit, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants, p.specifications,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'SipariÅŸ Ã¼rÃ¼nÃ¼ artÄ±k satÄ±ÅŸta deÄŸil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% iÃ§in seÃ§enek seÃ§ilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% iÃ§in yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      v_moq := public.resolve_b2b_moq(v.specifications);
      IF q < v_moq THEN RAISE EXCEPTION '% iÃ§in minimum sipariÅŸ adedi % adettir', v.title, v_moq; END IF;
      v_unit := public.resolve_b2b_unit_price(v.price, v.specifications, q);
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v_unit, q);
    END IF;
    v_subtotal := v_subtotal + v_unit * q;
  END LOOP;

  -- Hediye urunler: kosul sepette saglanirken 0 TL kalem olarak eklenir; stoktan bir adet duser.
  FOR g IN SELECT * FROM public.campaign_gifts_internal(_items) LOOP
    PERFORM 1 FROM public.products WHERE id = g.product_id FOR UPDATE;
    UPDATE public.products SET stock_quantity = stock_quantity - 1 WHERE id = g.product_id AND stock_quantity >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Hediye Ã¼rÃ¼n stoÄŸu tÃ¼kendi'; END IF;
    INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
    VALUES (v_order_id, g.product_id, NULL, g.title, 'Hediye', g.image_url, 0, 1);
  END LOOP;

  v_totals := public.calculate_cart_discounts_internal(_items, nullif(trim(coalesce(_customer->>'coupon_code', '')), ''), true, v_payment);
  v_campaign_discount := coalesce((v_totals->>'campaign_discount')::numeric, 0);
  v_coupon_discount := coalesce((v_totals->>'coupon_discount')::numeric, 0);
  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping,
    discount_amount = v_coupon_discount, coupon_code = v_totals->>'coupon_code',
    campaign_discount = v_campaign_discount, campaign_name = v_totals->>'campaign_name',
    total_amount = v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping
  WHERE id = v_order_id;

  IF v_session IS NOT NULL THEN
    UPDATE public.abandoned_carts SET status = 'converted', updated_at = now()
     WHERE session_id = v_session AND status <> 'converted';
  END IF;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
    'total', v_subtotal - v_campaign_discount - v_coupon_discount + v_shipping,
    'campaign_discount', v_campaign_discount, 'coupon_discount', v_coupon_discount);
END $function$;

REVOKE EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated, service_role;
