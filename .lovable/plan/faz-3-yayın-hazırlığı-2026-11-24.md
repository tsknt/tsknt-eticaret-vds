# Faz 3 — Yayın hazırlığı

## Kapsam
- **SKU:** Ürün kartı, hızlı bakış ve ürün detayında küçük SKU etiketi; mağaza ayarlarından varsayılanı açık anahtar.
- **Finans:** Yalnız `payment_status = paid` siparişlerden son 30 günlük günlük ciro ve net kâr grafiği, en çok satan 5 ürün. Maliyet ayrı ve yalnız yetkili rollerin eriştiği alanda tutulacak; ürün formundan girilecek.
- **Pazarlama:** Ayarlarda GA4 ve Meta Pixel ID alanları; biçimi doğrulanan ID'ler için vitrinde takip kodu ve sayfa görüntüleme olayları.
- **RBAC:** `admin`, `order_manager`, `catalog_editor`. Menü ve her admin rotası role göre korunacak; veritabanı politikaları da aynı sınırları uygulayacak. Sipariş yöneticisi yalnız sipariş durumu/kargo güncelleyecek, ödeme ve finans işlemleri yapamayacak. Katalog editörü ürün, kategori, içe aktarım, vitrin, CMS ve blog yönetecek.

## Teknik yaklaşım
- Mağaza ayarlarına SKU ve piksel alanları eklenecek; güvenli ID doğrulama yardımcıları test edilecek.
- Maliyetler ayrı `product_costs` tablosunda tutulacak; finans verileri admin-only RPC ile hesaplanacak.
- Rol güncelleme ve sipariş güncelleme SECURITY DEFINER fonksiyonları kendi yetkisini koruma ve alan bazlı yetki kontrolleriyle genişletilecek.
- Mevcut ödeme, stok, kampanya ve sipariş oluşturma akışları değiştirilmeyecek.

## Doğrulama
- Rol/izin ve piksel doğrulama testleri, mevcut test paketi ve build.
- Gerçek admin oturumuyla SKU ayarı, grafik, piksel alanları ve rol yönetimi; personel hesabıyla menü/rota kısıtları ve sipariş-kargo güncelleme.
