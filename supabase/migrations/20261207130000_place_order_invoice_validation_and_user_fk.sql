-- Invoice customer type hardening + orders.user_id safety.
-- 1) Individual orders must carry a valid TCKN (11111111111 is the e-Arşiv code).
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
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    IF it->>'variant_id' IS NOT NULL THEN
      SELECT pv.id, pv.stock_quantity, pv.color_name, pv.size, coalesce(pv.price_override, p.base_price) AS price,
             p.id AS product_id, p.title, p.is_active,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = (it->>'variant_id')::uuid FOR UPDATE OF pv;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Sipariş ürünü artık satışta değil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Sipariş ürünü artık satışta değil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% için seçenek seçilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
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
GRANT EXECUTE ON FUNCTION public.is_valid_tckn(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_valid_vkn(text) TO anon, authenticated, service_role;
