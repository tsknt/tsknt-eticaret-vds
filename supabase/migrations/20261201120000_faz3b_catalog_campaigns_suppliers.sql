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
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Geçersiz sepet'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    q := (it->>'quantity')::integer;
    IF q IS NULL OR q < 1 OR q > 99 THEN RAISE EXCEPTION 'Geçersiz adet'; END IF;
    IF nullif(it->>'variant_id', '') IS NOT NULL THEN
      SELECT p.id AS product_id, pv.id AS variant_id, p.category_id, p.brand, p.title, coalesce(pv.price_override, p.base_price) AS unit_price, q AS quantity
        INTO v FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
       WHERE pv.id = (it->>'variant_id')::uuid AND p.is_active;
    ELSE
      SELECT p.id AS product_id, NULL::uuid AS variant_id, p.category_id, p.brand, p.title, p.base_price AS unit_price, q AS quantity
        INTO v FROM public.products p
       WHERE p.id = (it->>'product_id')::uuid AND p.is_active AND NOT p.has_variants;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sepetteki bir ürün artık satışta değil'; END IF;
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
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated;
