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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Geçersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.category_id, p.title, coalesce(pv.price_override, p.base_price) AS unit_price, q AS quantity
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.category_id, p.title, p.base_price AS unit_price, q AS quantity
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir ürün artık satışta değil'; END IF;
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
    IF NOT FOUND OR NOT cp.is_active THEN RAISE EXCEPTION 'Kupon kodu geçersiz'; END IF;
    IF cp.expires_at IS NOT NULL AND cp.expires_at < now() THEN RAISE EXCEPTION 'Kuponun süresi dolmuş'; END IF;
    IF cp.usage_limit IS NOT NULL AND cp.used_count >= cp.usage_limit THEN RAISE EXCEPTION 'Kupon kullanım limiti dolmuş'; END IF;
    IF v_subtotal < cp.min_order_amount THEN RAISE EXCEPTION 'Bu kupon için minimum sepet tutarı % TL', cp.min_order_amount; END IF;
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
    v_message := 'Otomatik kampanya kupondan daha avantajlı olduğu veya kupon minimumu kalan tutarda karşılanmadığı için kupon uygulanmadı.';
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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boş'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Çok fazla ürün'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi onaylanmalıdır';
  END IF;
  IF v_invoice_type NOT IN ('individual', 'corporate') THEN RAISE EXCEPTION 'Geçersiz fatura tipi'; END IF;
  IF v_invoice_type = 'corporate' THEN
    IF v_company = '' OR v_tax_office = '' THEN RAISE EXCEPTION 'Kurumsal fatura için firma unvanı ve vergi dairesi zorunludur'; END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10}$' THEN RAISE EXCEPTION 'Kurumsal fatura için 10 haneli VKN zorunludur'; END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NOT NULL AND v_tax_number !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'Bireysel fatura için 11 haneli TCKN girin veya alanı boş bırakın'; END IF;
  END IF;
  IF v_session IS NOT NULL AND v_session !~ '^[A-Za-z0-9-]{32,80}$' THEN RAISE EXCEPTION 'Geçersiz sepet oturumu'; END IF;

  SELECT * INTO s FROM public.store_settings LIMIT 1;
  IF v_payment = 'cod' AND coalesce(s.cod_enabled, true) THEN v_provider := 'cod';
  ELSIF v_payment = 'transfer' AND coalesce(s.transfer_enabled, true) THEN v_provider := 'bank_transfer';
  ELSIF v_payment = 'card' AND coalesce(s.payment_provider,'off') <> 'off' THEN
    v_provider := s.payment_provider;
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'Kartla ödeme için e-posta zorunludur'; END IF;
  ELSIF v_payment = 'paytr_link' AND coalesce(s.paytr_link_enabled, false) THEN
    v_provider := 'paytr_link';
    IF coalesce(trim(_customer->>'email'),'') = '' THEN RAISE EXCEPTION 'PayTR ödeme linki için e-posta zorunludur'; END IF;
  ELSE RAISE EXCEPTION 'Geçersiz ödeme yöntemi'; END IF;

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip, invoice_type, company_name, tax_office, tax_number)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% için seçenek seçilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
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