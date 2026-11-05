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

## Hâlâ açık
Pilot tarihi ve ölçek (öğrenci/öğretmen sayısı), cayma/iade hukuki görüşü, muhasebe konuları.

## Yapılacak
PLAN.md ve MOBIL_PLAN.md'nin bu üç karara göre güncellenmesi (lider işi; kullanıcı onayı yukarıda).
