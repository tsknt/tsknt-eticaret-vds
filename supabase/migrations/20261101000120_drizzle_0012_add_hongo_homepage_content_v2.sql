ALTER TABLE public.banners DROP CONSTRAINT IF EXISTS banners_section_check;
ALTER TABLE public.banners ADD CONSTRAINT banners_section_check CHECK (section = ANY (ARRAY['hero_slider','promo_grid','editorial','collection_grid','editorial_banner','brand_strip','deal_of_day','instagram_gallery']));
ALTER TABLE public.banners
  ADD COLUMN IF NOT EXISTS mobile_image_url text,
  ADD COLUMN IF NOT EXISTS content jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS homepage_config jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  excerpt text NOT NULL DEFAULT '',
  tag text NOT NULL DEFAULT 'Moda',
  author text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  published_at date NOT NULL DEFAULT CURRENT_DATE,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.blog_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blog_posts TO authenticated;
GRANT ALL ON public.blog_posts TO service_role;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can read active blog posts" ON public.blog_posts FOR SELECT TO anon, authenticated USING (is_active = true);
CREATE POLICY "Admins manage blog posts" ON public.blog_posts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

UPDATE public.banners SET subtitle='Bu ay 299 TL’den başlayanlar', title='Yaz
Kabanı', button_text='Koleksiyonu keşfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-01.jpg?v=1660279624&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-01.jpg?v=1685515621&width=1000', is_active=true WHERE id='b5de06c5-8029-40a4-9739-fae0fb16757a';
UPDATE public.banners SET subtitle='Bu ay 299 TL’den başlayanlar', title='Hırka
Sezonu', button_text='Koleksiyonu keşfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-02.jpg?v=1679040707&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-02.jpg?v=1685515621&width=1000', is_active=true WHERE id='e46f5f47-27c1-4350-acee-362c10b889b0';
UPDATE public.banners SET subtitle='Bu ay 299 TL’den başlayanlar', title='Yeni Sezon
Triko', button_text='Koleksiyonu keşfet', link_url='/shop', image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-03.jpg?v=1679041258&width=2400', mobile_image_url='https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-slider-mobile-03.jpg?v=1685515621&width=1000', is_active=true WHERE id='a890523f-a46d-4e2c-ae06-192e926415f5';

INSERT INTO public.banners (id,section,sort_order,title,subtitle,button_text,link_url,image_url,is_active,content) VALUES
('10000000-0000-4000-8000-000000000001','collection_grid',0,'Yaz
Koleksiyonu','SON TASARIMLAR','Şimdi keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-01.jpg?v=1679034110&width=1200',true,'{"layout":"wide"}'),
('10000000-0000-4000-8000-000000000002','collection_grid',1,'Kadın
Koleksiyonu','%20''YE VARAN İNDİRİM','Şimdi keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-02.jpg?v=1679034111&width=1200',true,'{"layout":"tall"}'),
('10000000-0000-4000-8000-000000000003','collection_grid',2,'Erkek
Sweatshirt','SEZONUN FAVORİSİ','Şimdi keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-03.jpg?v=1672923495&width=800',true,'{"layout":"small"}'),
('10000000-0000-4000-8000-000000000004','collection_grid',3,'','','Şimdi keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-04.jpg?v=1660279624&width=800',true,'{"layout":"small","image_only":true}'),
('10000000-0000-4000-8000-000000000011','editorial_banner',0,'Yeni sezon
kış koleksiyonu','TASARIMCI KIŞ KOLEKSİYONU','Koleksiyonu keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-05.jpg?v=1660279624&width=1200',true,'{"description":"Yeni sezonun zamansız parçalarını keşfedin. Özenli dokular, modern kesimler ve her gün birlikte giyebileceğiniz tasarımlar."}'),
('10000000-0000-4000-8000-000000000021','brand_strip',0,'Hatson Handmade','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-01.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000022','brand_strip',1,'Nomad Creative Agency','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-02.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000023','brand_strip',2,'White Ink','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-03.png?v=1660279623',true,'{}'),
('10000000-0000-4000-8000-000000000024','brand_strip',3,'Nomad Studio London','','','/shop','https://hongotheme.myshopify.com/cdn/shop/files/clients-04.png?v=1660279624',true,'{}'),
('10000000-0000-4000-8000-000000000031','deal_of_day',0,'Günün Fırsatı!','SİPARİŞİNİZDE %30 İNDİRİM','Koleksiyonu keşfet','/shop','https://hongotheme.myshopify.com/cdn/shop/files/demo-home-fashion-07.jpg?v=1669268267',true,'{"ends_at":"2026-12-31T20:59:59.000Z"}'),
('10000000-0000-4000-8000-000000000041','instagram_gallery',0,'Instagram görseli 1','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-06_cf366fcc-6d1c-4a8b-b0f7-4baa7a1de494.jpg?v=1660125059&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000042','instagram_gallery',1,'Instagram görseli 2','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-05.jpg?v=1669798338&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000043','instagram_gallery',2,'Instagram görseli 3','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-15.jpg?v=1660124983&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000044','instagram_gallery',3,'Instagram görseli 4','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-01.jpg?v=1660125035&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000045','instagram_gallery',4,'Instagram görseli 5','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-04.jpg?v=1660125022&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000046','instagram_gallery',5,'Instagram görseli 6','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-08.jpg?v=1660125015&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000047','instagram_gallery',6,'Instagram görseli 7','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-14.jpg?v=1672220412&width=600',true,'{}'),
('10000000-0000-4000-8000-000000000048','instagram_gallery',7,'Instagram görseli 8','','','https://www.instagram.com/','https://hongotheme.myshopify.com/cdn/shop/products/fashion-recent-products-02-c.jpg?v=1672654525&width=600',true,'{}')
ON CONFLICT (id) DO UPDATE SET section=EXCLUDED.section,sort_order=EXCLUDED.sort_order,title=EXCLUDED.title,subtitle=EXCLUDED.subtitle,button_text=EXCLUDED.button_text,link_url=EXCLUDED.link_url,image_url=EXCLUDED.image_url,is_active=EXCLUDED.is_active,content=EXCLUDED.content;

INSERT INTO public.blog_posts (id,slug,title,excerpt,tag,author,image_url,published_at,sort_order) VALUES
('20000000-0000-4000-8000-000000000001','kadina-guven-veren-tasarimlar','Kadınların kendine güvenmesi için tasarlıyorum.','Kadınların kendini özgür ve güçlü hissetmesini sağlayan tasarım yaklaşımı.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-01.jpg?v=1671784111&width=1000','2022-08-09',0),
('20000000-0000-4000-8000-000000000002','midi-etek-kombin-rehberi','Midi etekler hakkında bildiklerim ve kombin önerileri.','Midi etekleri farklı mevsimlerde ve stillerde kullanmanın yolları.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-02_bf2b8e16-a54f-42c4-b281-3b4c894330d2.jpg?v=1671784194&width=1000','2022-08-09',1),
('20000000-0000-4000-8000-000000000003','tasarim-ve-stil','Bir tasarımcı, tasarımını taşıyan yıldız kadar iyidir.','Tasarım, kişisel stil ve doğru parçaların birlikte yarattığı etki.','Moda','Alexie Rechards','https://hongotheme.myshopify.com/cdn/shop/articles/demo-fashion-blog-img-05_ba78ae86-4e1c-4d32-83e8-c04026932974.jpg?v=1671784263&width=1000','2022-08-09',2)
ON CONFLICT (id) DO UPDATE SET slug=EXCLUDED.slug,title=EXCLUDED.title,excerpt=EXCLUDED.excerpt,tag=EXCLUDED.tag,author=EXCLUDED.author,image_url=EXCLUDED.image_url,published_at=EXCLUDED.published_at,sort_order=EXCLUDED.sort_order,is_active=true;

UPDATE public.store_settings SET
 theme_config='{"preset_name":"hongo-minimal","colors":{"primary":"#262626","accent":"#E7C300","sale":"#00B67A","background":"#FFFFFF","surface":"#F7F7F7","text":"#262626"},"typography":{"headingFont":"Jost","bodyFont":"Jost"},"layout":{"borderRadius":"0px","productAspectRatio":"3/4","gridColumns":5,"headerStyle":"centered-logo","heroHeight":"full"},"sections_visibility":{"showAnnouncement":false,"showTrustBadges":true,"showCategories":true,"showEditorialBanner":true,"showBrands":true,"showDealOfTheDay":true,"showBlog":true,"showNewsletter":true,"showInstagram":true}}'::jsonb,
 homepage_config='{"featuredTitle":"Öne Çıkan Ürünler","featuredSubtitle":"En popüler trendleri takip edin","featuredProductCount":10,"blogTitle":"Moda Blogu","blogSubtitle":"En yeni ve ilham veren yazılar","newsletterTitle":"%30 indirim için abone olun!","instagramHandle":"Mağazam","instagramUrl":"https://www.instagram.com/"}'::jsonb;