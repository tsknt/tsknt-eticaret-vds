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
    RAISE EXCEPTION 'Finans raporları için tam yönetici yetkisi gerekir';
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