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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Geçersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 10000 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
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
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir ürün artık satışta değil'; END IF;

    v_moq := public.resolve_b2b_moq(v.specifications);
    IF q < v_moq THEN RAISE EXCEPTION '% için minimum sipariş adedi % adettir', v.title, v_moq; END IF;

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
    IF v_company = '' OR length(v_tax_office) < 2 THEN
      RAISE EXCEPTION 'Kurumsal fatura için firma unvanı ve vergi dairesi zorunludur';
    END IF;
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{10,11}$' THEN
      RAISE EXCEPTION 'Kurumsal siparişlerde geçerli bir Vergi Numarası (10 hane) veya Şahıs Şirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF v_tax_number = repeat(left(v_tax_number, 1), length(v_tax_number)) THEN
      RAISE EXCEPTION 'Kurumsal siparişlerde geçerli bir Vergi Numarası (10 hane) veya Şahıs Şirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 10 AND NOT public.is_valid_vkn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal siparişlerde geçerli bir Vergi Numarası (10 hane) veya Şahıs Şirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
    IF length(v_tax_number) = 11 AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'Kurumsal siparişlerde geçerli bir Vergi Numarası (10 hane) veya Şahıs Şirketi TCKN (11 hane) girilmelidir; 11111111111 kabul edilmez.';
    END IF;
  ELSE
    v_company := ''; v_tax_office := '';
    IF v_tax_number IS NULL OR v_tax_number !~ '^[0-9]{11}$' THEN
      RAISE EXCEPTION 'Geçerli bir 11 haneli T.C. Kimlik Numarası giriniz (veya 11111111111 kullanınız).';
    END IF;
    IF v_tax_number <> '11111111111' AND NOT public.is_valid_tckn(v_tax_number) THEN
      RAISE EXCEPTION 'Geçerli bir 11 haneli T.C. Kimlik Numarası giriniz (veya 11111111111 kullanınız).';
    END IF;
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
  VALUES ((SELECT id FROM public.profiles WHERE id = auth.uid()), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64),
          v_invoice_type, nullif(v_company, ''), nullif(v_tax_office, ''), v_tax_number)
  RETURNING id, order_number INTO v_order_id, v_number;

  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::int;
    IF q IS NULL OR q < 1 OR q > 10000 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active, p.specifications,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Sipariş ürünü artık satışta değil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      v_moq := public.resolve_b2b_moq(v.specifications);
      IF q < v_moq THEN RAISE EXCEPTION '% için minimum sipariş adedi % adettir', v.title, v_moq; END IF;
      v_unit := public.resolve_b2b_unit_price(v.price, v.specifications, q);
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v_unit, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants, p.specifications,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Sipariş ürünü artık satışta değil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% için seçenek seçilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      v_moq := public.resolve_b2b_moq(v.specifications);
      IF q < v_moq THEN RAISE EXCEPTION '% için minimum sipariş adedi % adettir', v.title, v_moq; END IF;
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
    IF NOT FOUND THEN RAISE EXCEPTION 'Hediye ürün stoğu tükendi'; END IF;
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
