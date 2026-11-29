ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_buy_fields_present CHECK (campaign_type <> 'buy_x_get_y' OR (min_quantity IS NOT NULL AND pay_quantity IS NOT NULL)),
  ADD CONSTRAINT campaigns_threshold_fields_present CHECK (campaign_type <> 'cart_threshold_discount' OR (min_cart_amount IS NOT NULL AND discount_percent IS NOT NULL));