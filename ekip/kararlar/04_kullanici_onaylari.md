# Kullanıcı onayları

Tarih: 2026-11-05. Onay veren: kullanıcı (sohbette "Üçünü onayla").

| # | Konu | Onaylanan karar |
|---|---|---|
| 1 | Doğum bilgisi | Tam doğum tarihi (`dogum_tarihi date`) tutulur; yaş sınıfı (13/18 sınırı) sunucuda hesaplanır, öğretmen ve destek yalnız yaş sınıfını görür. PLAN'daki "doğum yılı" ifadesi bununla yer değiştirir. |
| 2 | Teknoloji yığını | Vite + React + TypeScript SPA, ayrı Node API (Fastify veya Hono) + worker, pnpm monorepo, PostgreSQL, pg-boss. Web'de çerez, mobilde belirteç + güvenli depolama. PLAN'daki Next.js [ÖNERİ] yerine geçer. |
| 3 | K1 | Öğrenci iptalinde "iade" = hak iadesi (ana eylem "Hakkımı geri ver"); para iadesi ayrı talep akışıdır. |

| 4 | İade formülü | Ödenen net tutar ÷ paket ders sayısı × kullanılmayan ders; yuvarlama farkı son iadeye; telafi ve açılış hakları tabana girmez; formül sürümlü. Cayma/iade hukuku için hukuki görüş ayrıca alınacak [DOĞRULA]. |
| 5 | İptal kuralı | Süre dışı iptal reddedilir; süre içi iptalde hak iade olur; yoklamada gelmeyenin hakkı düşer; yönetici istisna verebilir. |
| 6 | MVP kesimi | MVP-A (Faz 0-2: giriş, roller, program, randevu, yoklama, hak defteri, manuel ödeme, ödeme öncesi yer tutma) → pilot; MVP-B (Faz 3-4: iyzico, WhatsApp, raporlar, veli akışları). |
| 7 | Onay eşiği | Tüm iade ve hak düzeltmelerinde iki farklı kişi onayı (talep eden ≠ onaylayan, tutar fark etmez). |
| 8 | Yedek hedefi | RPO 15 dk / RTO 2 saat: WAL arşivi + günlük yedek, ikinci yurt içi sağlayıcıda şifreli kopya, aylık geri yükleme testi. |
| 9 | Maliyet | Kademeli. Faz 0'da yalnız ücretsiz yerel geliştirme; VPS/alan adı pilot öncesi, Apple/Google/macOS CI mağaza paketi zamanı; her kalem için kullanıcıya liste ve fiyat sunulur, satın alımı kullanıcı yapar. |

## Faz 0 sonu kararları (2026-11-06)

| # | Konu | Onaylanan karar |
|---|---|---|
| 10 | Denetim kaydını okuma (`denetim.oku`) | Süper yönetici ve Yönetici. |
| 11 | Veli bağlama (`veli.baglanti`) | Süper yönetici, Yönetici ve Destek. Her bağlama denetime yazılır, ikinci veli gerekçe ister. |
| 12 | Personel ve Yetkiler ekranı | Faz 0'da yapılır: liste, ekleme, rol verme, pasifleştirme; yalnız Süper yönetici. Özel rol tanımı yok. "Personel" ve "Ayarlar" ayrı menü kalemidir. |
| 13 | Denetimde gerekçe | Denetim okuyana görünür, yalnız kayıt ayrıntısında; listede ve aramada yok. Gerekçe alanında "kişi bilgisi yazmayın" uyarısı olur. |
| 14 | Pilotta giriş kodu | SMS, MVP-A'ya alınır. Yerli sağlayıcı sözleşmesini kullanıcı yapar. Hesapta telefon zorunlu olur. WhatsApp ve diğer bildirimler MVP-B'de kalır. |
| 15 | Para iadesi talebi | Paketlerim ekranından, paket bazında. Randevu ekranından kaldırılır; süresi geçen randevu bunu etkilemez. |
| 16 | Menü izinleri | Öğretmenler: Süper, Yönetici, Planlama, Destek. Veliler: Süper, Yönetici, Destek, Finans. Ders raporu: Süper, Yönetici, Planlama. Finans raporu: Süper, Yönetici, Finans. Her menünün kendi izni olur; veli iletişim bilgisinde alan filtresi sunucuda uygulanır. |
| 17 | Yedek altyapısı (B-52) | Faz 0'da yerel yedek ve geri yükleme denemesi (`scripts/yedek.mjs`). Sunucu tarafı (WAL arşivi, ikinci sağlayıcıda şifreli kopya, aylık otomatik deneme, RPO 15 dk / RTO 2 saat) VPS gelince, pilot öncesi şart olarak yapılır. |

## Hâlâ açık
Pilot tarihi ve ölçek (öğrenci/öğretmen sayısı), cayma/iade hukuki görüşü, muhasebe konuları, SMS sağlayıcısının seçimi.

## Yapılacak
PLAN.md ve MOBIL_PLAN.md'nin bu üç karara göre güncellenmesi (lider işi; kullanıcı onayı yukarıda).
