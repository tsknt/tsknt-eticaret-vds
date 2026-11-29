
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
      INTO v
      FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
    IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
    IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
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
