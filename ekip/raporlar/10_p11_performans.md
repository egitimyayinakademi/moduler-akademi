# Kapı 10: performans ölçümü (Faz 1)

Tarih: 2026-11-21. Eşik (geçici, ölçek açık [ÖNERİ]): 500 ders + 5000 randevu tohumunda hafta takvimi, Ders Bul, öğretmen Bugün p95 < 300 ms; randevu yazma p95 < 500 ms; tek API süreci.
Ölçüm: `PERF=1 npx vitest run test/performans-pg.test.ts --maxWorkers=1` (`apps/api`), yalnız `akademi_test_qa`, önce `node tests/pg/sifirla.mjs`. Gerçek PostgreSQL, uygulama rolü, RLS açık, `app.inject` (HTTP ağı yok). Ham sonuç ve EXPLAIN: `10_p11_performans_sonuc.json`.
Tohum: 10 öğretmen, 20 kurs, 500 yayında ders (50 slot x 10 öğretmen, ~29 gün), 5000 randevu (100 öğrenci x 50 ders), 200 yazma öğrencisi.

## Bulgu: iki sorgu eşiği aşıyordu (RLS'li ölçümle görüldü)
| Uç | Önce p95 | Sonra p95 | Neden |
|---|---|---|---|
| Hafta takvimi (personel, ~250 ders) | 933 ms | 40 ms | `randevu_sayisi` ham `ders.randevu` sayımıydı; RLS işlevi (`rls_randevu_oku`) her randevu satırında çağrılıyordu (~1250 çağrı, 29 bin sayfa okuma). `ders.yer_tutan_sayisi` (0019, DEFINER, yalnız sayı) kullanıldı. |
| Ders Bul (50 randevulu öğrenci) | 1872 ms | 97 ms (42 gün: 57 ms) | `benim` ve `cakisiyor` EXISTS alt sorguları her aday derste öğrencinin tüm randevularını RLS işleviyle yeniden süzüyordu (50 x 200 = 10.000 çağrı). Öğrencinin randevuları bir kez `MATERIALIZED` CTE ile okunuyor. |

Değişiklik: `apps/api/src/depo/pg-ders-oturumu.ts` (SECIM), `apps/api/src/depo/pg-randevu.ts` (`dersBul`). Anlam aynı: aynı yer tutan durumlar, RLS hâlâ uygulanıyor (CTE'de bir kez). Tek davranış farkı: oturum listesi/ayrıntıdaki `randevuSayisi` artık RLS'siz doluluk sayısıdır (randevu görme izni olmayan ama dersi görebilen personel eskiden 0 görürdü; Ders Bul `kalanYer` zaten bu sayıdan geliyor, kişi verisi yok).

## Sonuç (düzeltme sonrası)
| Uç | n | ort | p95 | en büyük | Eşik |
|---|---|---|---|---|---|
| Hafta takvimi | 60 | 29 ms | 40 ms | 71 ms | < 300 geçti |
| Ders Bul 14 gün (200 satır, 98 KB) | 60 | 63 ms | 97 ms | 136 ms | < 300 geçti |
| Ders Bul 42 gün | 60 | 45 ms | 57 ms | 74 ms | < 300 geçti |
| Öğretmen Bugün | 60 | 11 ms | 13 ms | 21 ms | < 300 geçti |
| Öğretmen hafta | 60 | 19 ms | 26 ms | 39 ms | < 300 geçti |
| Randevu yazma (ardışık) | 150 | 16 ms | 24 ms | 80 ms | < 500 geçti |
| Randevu yazma, 10 eşzamanlı | 10 | - | - | 530 ms | tek ölçüm, p95 değil; aşağıya bak |

EXPLAIN (ANALYZE): takvim `ders_oturumu_baslangic_idx` + `randevu_oturum_yer_tutan_idx`; öğretmen programı `ders_oturumu_baslangic_idx` (öğretmen süzgeci indeks içinde değil, haftada 120 satırdan 12'ye süzüyor; 500 ders için önemsiz, ölçek büyürse `(ogretmen_id, baslangic_at)` indeksi düşünülür); Ders Bul `ders_oturumu_yayinda_baslangic_idx` + `randevu_ogrenci_cakisma` (gist). Küçük arama tablolarında (kurs, öğretmen, kullanıcı) Seq Scan meşru.

## Sınırlar (dürüst not)
- Ölçüm süreç içi (`app.inject`), gerçek HTTP, TLS, ters vekil ve ağ gecikmesi yok; makine 6 GB, Postgres aynı makinede. Canlı VPS'te ağ eklenir, sorgu süreleri benzer beklenir.
- 10 eşzamanlı yazmanın en yavaşı 530 ms: havuz yeni bağlantı açıyor ve tetikleyiciler oturum satırını kilitliyor (farklı oturumlar, çakışma yok). Eşik ardışık p95 içindir; eşzamanlı yük için pilot ölçeği ve ayrı ölçüm gerekir [açık: pilot ölçeği].
- Tohum 500/5000; ölçek büyürse eşik yenilenir (kapı metni).
- Önceki ölçüm testleri (`randevu-qa-pg` performans eşiği) dalgalı olarak biliniyordu; bu ölçüm ayrı ve `PERF=1` ile elle çalışır, `pnpm test` içinde atlanır.
