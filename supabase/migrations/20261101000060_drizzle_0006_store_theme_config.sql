ALTER TABLE public.store_settings ADD COLUMN theme_config jsonb NOT NULL DEFAULT '{
  "preset_name": "hongo-minimal",
  "colors": {"primary": "#1A1A1A", "accent": "#D9383A", "background": "#FFFFFF", "surface": "#F7F6F2", "text": "#1A1A1A"},
  "typography": {"headingFont": "Plus Jakarta Sans", "bodyFont": "Inter"},
  "layout": {"borderRadius": "0px", "productAspectRatio": "3/4", "gridColumns": 5, "headerStyle": "centered-logo", "heroHeight": "full"},
  "sections_visibility": {"showTrustBadges": true, "showCategories": true, "showEditorialBanner": true, "showDealOfTheDay": true, "showBlog": true}
}'::jsonb;
ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_theme_object CHECK (jsonb_typeof(theme_config) = 'object');