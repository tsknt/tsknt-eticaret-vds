GRANT EXECUTE ON FUNCTION public.normalized_cart_items(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.campaign_discount_for(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts_internal(jsonb, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.calculate_cart_discounts(jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.track_abandoned_cart(text, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO service_role;