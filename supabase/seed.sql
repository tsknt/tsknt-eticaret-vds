-- Local development only (supabase db reset / first start).
-- The product-images bucket was created in the Lovable console and has no migration, so it is created here.
-- Private bucket, matching the storage policies in the migrations; images are read through signed URLs.
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', false)
ON CONFLICT (id) DO NOTHING;
