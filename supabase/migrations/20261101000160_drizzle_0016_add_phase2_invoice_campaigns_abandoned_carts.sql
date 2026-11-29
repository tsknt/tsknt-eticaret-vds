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
  IF _session_id IS NULL OR _session_id !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'Geçersiz sepet oturumu'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'E-posta veya telefon gereklidir'; END IF;
  IF v_email IS NOT NULL AND v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Geçerli bir e-posta girin'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Geçersiz sepet'; END IF;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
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
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir ürün artık satışta değil'; END IF;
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