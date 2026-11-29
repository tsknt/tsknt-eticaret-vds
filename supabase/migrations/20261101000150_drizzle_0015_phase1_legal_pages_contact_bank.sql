CREATE TABLE public.pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pages TO authenticated;
GRANT ALL ON public.pages TO service_role;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published pages are public" ON public.pages FOR SELECT TO anon, authenticated USING (is_published OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins insert pages" ON public.pages FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update pages" ON public.pages FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete pages" ON public.pages FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER pages_set_updated_at BEFORE UPDATE ON public.pages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 200 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 40),
  subject text CHECK (subject IS NULL OR char_length(subject) <= 200),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 3000),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.contact_messages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_messages TO authenticated;
GRANT ALL ON public.contact_messages TO service_role;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can send a message" ON public.contact_messages FOR INSERT TO anon, authenticated WITH CHECK (is_read = false);
CREATE POLICY "Admins read messages" ON public.contact_messages FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update messages" ON public.contact_messages FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete messages" ON public.contact_messages FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.orders ADD COLUMN legal_consent_at timestamptz, ADD COLUMN legal_consent_ip text;
ALTER TABLE public.store_settings ADD COLUMN bank_accounts jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.blog_posts ADD COLUMN content text NOT NULL DEFAULT '';

INSERT INTO public.pages (slug, title, content) VALUES
('hakkimizda', 'Hakkımızda', $t$## Biz Kimiz?
[Mağaza Adı], kaliteli ürünleri uygun fiyatlarla müşterilerine ulaştırmak amacıyla kurulmuş bir e-ticaret markasıdır.

## Misyonumuz
Güvenli alışveriş, hızlı teslimat ve memnuniyet odaklı müşteri hizmetiyle her siparişte güven vermek.

## İletişim Bilgilerimiz
- Unvan: [Şirket Unvanı]
- Adres: [Açık Adres]
- Telefon: [Telefon]
- E-posta: [E-posta]
- Vergi Dairesi / No: [Vergi Dairesi] / [Vergi No]
- MERSİS No: [MERSİS No]$t$),
('mesafeli-satis-sozlesmesi', 'Mesafeli Satış Sözleşmesi', $t$## 1. Taraflar
SATICI: [Şirket Unvanı], [Açık Adres], Tel: [Telefon], E-posta: [E-posta], MERSİS: [MERSİS No]
ALICI: Sipariş formunda adı, adresi ve iletişim bilgileri yer alan kişi.

## 2. Konu
Bu sözleşme, ALICI'nın SATICI'ya ait internet sitesi üzerinden elektronik ortamda sipariş verdiği ürünlerin satışı ve teslimi ile ilgili olarak 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümleri gereğince tarafların hak ve yükümlülüklerini düzenler.

## 3. Sözleşme Konusu Ürün ve Bedel
Ürünlerin türü, miktarı, satış bedeli, kargo ücreti ve ödeme şekli sipariş özetinde belirtildiği gibidir. Fiyatlara KDV dahildir.

## 4. Teslimat
Ürün, ALICI'nın belirttiği adrese en geç 30 gün içinde kargo ile teslim edilir. Teslimat masrafları sipariş özetinde belirtilir.

## 5. Cayma Hakkı
ALICI, ürünü teslim aldığı tarihten itibaren 14 gün içinde hiçbir gerekçe göstermeden ve cezai şart ödemeden cayma hakkını kullanabilir. Cayma bildirimi [E-posta] adresine yazılı olarak yapılır. SATICI, bildirimin ulaşmasından itibaren 14 gün içinde ödenen bedeli iade eder.

## 6. Cayma Hakkının Kullanılamayacağı Durumlar
- Tüketicinin istekleri doğrultusunda kişiselleştirilen ürünler
- Ambalajı açılmış, sağlık ve hijyen açısından iadesi uygun olmayan ürünler
- Mevzuatta sayılan diğer istisnalar

## 7. Uyuşmazlıkların Çözümü
Uyuşmazlıklarda, Ticaret Bakanlığınca ilan edilen parasal sınırlar dahilinde ALICI'nın yerleşim yerindeki Tüketici Hakem Heyetleri ve Tüketici Mahkemeleri yetkilidir.

## 8. Yürürlük
ALICI, siparişi onaylamakla bu sözleşmenin tüm koşullarını kabul etmiş sayılır.$t$),
('on-bilgilendirme-formu', 'Ön Bilgilendirme Formu', $t$## 1. Satıcı Bilgileri
- Unvan: [Şirket Unvanı]
- Adres: [Açık Adres]
- Telefon: [Telefon]
- E-posta: [E-posta]
- MERSİS No: [MERSİS No]

## 2. Ürün ve Ödeme Bilgileri
Sözleşme konusu ürünlerin temel nitelikleri, KDV dahil toplam fiyatı, kargo ücreti ve ödeme yöntemi sipariş özeti sayfasında gösterilmektedir.

## 3. Teslimat
Ürünler, sipariş onayından itibaren yasal 30 günlük süreyi aşmamak kaydıyla ALICI'nın bildirdiği adrese teslim edilir.

## 4. Cayma Hakkı
ALICI, teslim tarihinden itibaren 14 gün içinde cayma hakkına sahiptir. Cayma hakkının kullanımı, istisnaları ve iade süreci Mesafeli Satış Sözleşmesi'nde ve İade ve Değişim Koşulları sayfasında açıklanmıştır.

## 5. Şikâyet ve İtirazlar
Şikâyetlerinizi [E-posta] adresine iletebilir; yasal sınırlar dahilinde Tüketici Hakem Heyetine veya Tüketici Mahkemesine başvurabilirsiniz.$t$),
('kvkk-aydinlatma-metni', 'KVKK ve Gizlilik Politikası', $t$## Veri Sorumlusu
6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) uyarınca kişisel verileriniz veri sorumlusu sıfatıyla [Şirket Unvanı] tarafından işlenmektedir.

## İşlenen Kişisel Veriler
- Kimlik ve iletişim bilgileri (ad soyad, telefon, e-posta, adres)
- Sipariş ve işlem bilgileri
- İşlem güvenliği bilgileri (IP adresi, sözleşme onay zamanı)

## İşleme Amaçları
Siparişlerin alınması ve teslimi, ödeme süreçlerinin yürütülmesi, yasal yükümlülüklerin yerine getirilmesi ve müşteri taleplerinin yanıtlanması.

## Hukuki Sebep
KVKK m.5/2 kapsamında sözleşmenin kurulması ve ifası, hukuki yükümlülüğün yerine getirilmesi ve meşru menfaat.

## Aktarım
Verileriniz yalnızca kargo, ödeme ve muhasebe hizmeti alınan iş ortaklarına ve yetkili kamu kurumlarına, amaçla sınırlı olarak aktarılır. Kart bilgileriniz mağazamızda saklanmaz.

## Haklarınız
KVKK m.11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini veya silinmesini isteme ve itiraz etme haklarına sahipsiniz. Başvurularınızı [E-posta] adresine iletebilirsiniz.$t$),
('iade-ve-iptal-kosullari', 'İade ve Değişim Koşulları', $t$## İade Süresi
Ürünü teslim aldığınız tarihten itibaren 14 gün içinde iade edebilirsiniz.

## İade Şartları
- Ürün kullanılmamış, etiketi sökülmemiş ve orijinal ambalajında olmalıdır.
- Faturanın aslı ürünle birlikte gönderilmelidir.
- Kişiye özel üretilen ve hijyen gereği iadesi uygun olmayan ürünler iade alınmaz.

## İade Süreci
1. [E-posta] adresine sipariş numaranızla iade talebinizi iletin.
2. Size bildirilen anlaşmalı kargo ile ürünü gönderin.
3. Ürün incelendikten sonra ücret iadesi 14 gün içinde ödeme yaptığınız yönteme yapılır.

## Değişim
Beden veya renk değişimi stok durumuna göre yapılır. Değişim talebinizi iade süresi içinde iletmeniz yeterlidir.

## Sipariş İptali
Kargoya verilmemiş siparişlerinizi bizimle iletişime geçerek ücretsiz iptal edebilirsiniz.$t$)
ON CONFLICT (slug) DO NOTHING;

CREATE OR REPLACE FUNCTION public.place_order(_customer jsonb, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid; v_number text;
  v_subtotal numeric(12,2) := 0; v_threshold numeric(12,2); v_fee numeric(12,2); v_shipping numeric(12,2);
  v_discount numeric(12,2) := 0; v_code text := nullif(trim(coalesce(_customer->>'coupon_code','')), '');
  cp record; it jsonb; v record; q int; s record;
  v_payment text := coalesce(_customer->>'payment_method','cod');
  v_provider text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Sepet boş'; END IF;
  IF jsonb_array_length(_items) > 50 THEN RAISE EXCEPTION 'Çok fazla ürün'; END IF;
  IF coalesce(trim(_customer->>'name'),'') = '' OR coalesce(trim(_customer->>'phone'),'') = '' OR coalesce(trim(_customer->>'address'),'') = '' THEN
    RAISE EXCEPTION 'Ad, telefon ve adres zorunludur';
  END IF;
  IF coalesce(_customer->>'legal_consent','') <> 'true' THEN
    RAISE EXCEPTION 'Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi onaylanmalıdır';
  END IF;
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

  INSERT INTO public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address, city, payment_method, payment_provider, note, status, payment_status, legal_consent_at, legal_consent_ip)
  VALUES (auth.uid(), left(trim(_customer->>'name'),120), left(_customer->>'email',200), left(_customer->>'phone',40),
          left(_customer->>'address',500), left(_customer->>'city',80), v_payment, v_provider, left(_customer->>'note',500), 'pending', 'pending', now(),
          left(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 64))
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
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.product_variants SET stock_quantity = stock_quantity - q WHERE id = v.id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, v.id, v.title, nullif(concat_ws(' / ', v.color_name, v.size), ''), v.img, v.price, q);
    ELSE
      SELECT p.id AS product_id, p.stock_quantity, p.base_price AS price, p.title, p.is_active, p.has_variants,
             (SELECT image_url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS img
        INTO v FROM public.products p WHERE p.id = (it->>'product_id')::uuid FOR UPDATE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'Ürün artık satışta değil'; END IF;
      IF v.has_variants THEN RAISE EXCEPTION '% için seçenek seçilmeli', v.title; END IF;
      IF v.stock_quantity < q THEN RAISE EXCEPTION '% için yeterli stok yok (kalan: %)', v.title, v.stock_quantity; END IF;
      UPDATE public.products SET stock_quantity = stock_quantity - q WHERE id = v.product_id;
      INSERT INTO public.order_items (order_id, product_id, variant_id, title, variant_label, image_url, unit_price, quantity)
      VALUES (v_order_id, v.product_id, NULL, v.title, NULL, v.img, v.price, q);
    END IF;
    v_subtotal := v_subtotal + v.price * q;
  END LOOP;

  IF v_code IS NOT NULL THEN
    SELECT * INTO cp FROM public.coupon_discount(v_code, v_subtotal, true);
    v_discount := cp.discount; v_code := cp.code;
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = cp.coupon_id;
  END IF;

  v_threshold := s.free_shipping_threshold; v_fee := s.shipping_fee;
  v_shipping := CASE WHEN v_subtotal >= coalesce(v_threshold, 0) THEN 0 ELSE coalesce(v_fee, 79.90) END;
  UPDATE public.orders SET subtotal = v_subtotal, shipping_amount = v_shipping, discount_amount = v_discount, coupon_code = v_code,
         total_amount = v_subtotal - v_discount + v_shipping WHERE id = v_order_id;
  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_subtotal - v_discount + v_shipping);
END $function$;