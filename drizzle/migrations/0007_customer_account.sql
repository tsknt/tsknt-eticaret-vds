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