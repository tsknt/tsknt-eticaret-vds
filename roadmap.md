# Faz 3: Yayın hazırlığı

- [ ] SKU görünürlüğünü ürün kartı/detayına ve varsayılanı açık mağaza ayarına bağla.
- [ ] Yalnız paid siparişlerden 30 günlük ciro/net kâr grafiği ve ilk 5 ürün tablosu ekle; maliyetleri müşterilerden gizle.
- [ ] GA4 ve Meta Pixel ID ayarlarını doğrulanmış takip kodlarıyla vitrine bağla.
- [ ] Admin, sipariş yöneticisi ve katalog editörü rollerini menü, rota ve veritabanı izinlerinde uygula.
- [ ] Sipariş yöneticisi yalnız sipariş durumu ve kargo bilgilerini güncelleyebilsin; ödeme/finans/ayar yetkisi olmasın.
- [ ] Kritik kuralları test et, derlemeyi ve gerçek kullanıcı akışlarını doğrula.

# Faz 2: Kurumsal fatura, kampanyalar ve terk edilmiş sepetler

- [x] Bireysel/kurumsal fatura alanlarını checkout, kayıtlı adresler, sipariş RPC'si ve admin sipariş detayına ekle.
- [x] Kampanya kurallarını veritabanında doğrula; sepet ve checkout indirimlerini aynı kuralla hesapla.
- [x] Her kampanyada kuponla "birlikte" veya "en avantajlı" kullanım tercihi sun; varsayılan "en avantajlı" olsun.
- [x] Her kampanyada diğer kampanyalarla "en avantajlı" veya "sırayla uygula" tercihi sun; sıralı grup oluşturulma sırasıyla birleşsin.
- [x] /admin/kampanyalar CRUD ekranını ekle.
- [x] Terk edilmiş sepetleri güvenli oturum anahtarıyla kaydet ve siparişte dönüştür.
- [x] /admin/terk-edilen-sepetler liste ve WhatsApp hatırlatma akışını ekle.
- [x] Kurallar için testleri, build'i ve gerçek kullanıcı akışlarını doğrula.
