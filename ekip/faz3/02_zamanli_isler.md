# Faz 3 dilim 2: Zamanlı işler (pg-boss worker)

Tarih: 2026-11-27. Onay: kullanıcı (2026-11-27): pg-boss işi, 24 sa / 1 sa hatırlatma, min katılımcı otomatik iptali, hak bitiş uyarısı; bildirim yalnız uygulama içi ve herkese. Üst belge: `01_bildirim_cekirdegi.md`.

## Ne yapıldı
- **Worker süreci** `apps/api/src/worker.ts` (`pnpm worker`), kuyruk `pgboss` şeması. Şema ve kuyruklar migrasyon rolüyle bir kez kurulur: `pnpm kuyruk:kur` (`scripts/kuyruk-kur.mjs`); worker uygulama rolüyle bağlanır ve DDL yapmaz (gerçek PG'de sınandı).
- **Hatırlatma** (`bildirim.ders_hatirlatmalari_uret`, 0027): ayar `hatirlatma.saat` ([24,1]). Her eşik için pencere `[başlangıç-h, başlangıç-sonraki eşik)`; pencere dışında kalan bayat hatırlatma gitmez, randevusu eşikten SONRA alınana o eşik gitmez, boş derste öğretmene gitmez. Anahtar başlangıç zamanını içerir: ders saati değişirse yeni zamana yeni hatırlatma.
- **Hak bitiş uyarısı** (`bildirim.hak_bitis_uyarilari_uret`): ayar `hak.bitis_bildirim_gun` ([7,1]); yalnız kullanılabilir (aktif, bakiyesi > 0) paketler; aynı pencere mantığı.
- **Min katılımcı otomatik iptali** (`OtomatikIsServisi.minKatilimciKontrol`, TS): aday = yayındaki GRUP dersi, başlamamış, `min_katilimci.kontrol_saat` penceresinde, **o saatte zaten yayında olan** (geç yayınlanan elle karara kalır: öğrencilere yer tutma şansı verilmiş olmalı), yer tutan sayısı < min. Her ders ayrı işlemde, satır kilidi altında koşullar yeniden doğrulanır; iptal kaynağı `min_katilimci`; hak etkisi MEVCUT tek telafi yolundan (`randevulariTelafiyeAl`): ödenmiş randevuya +1 telafi hakkı, yer tutma (ödenmemiş) randevuda hak doğmaz ve yer tutma kapanır; ödeme kaydına dokunulmaz. Tur başına en çok 50 ders. Aktör: **sistem hesabı** (0027, pasif, girişsiz, planlama rolü; denetimde "Sistem").
- **Varsayılan AÇIK (kullanıcı kararı 2026-11-27, ilk kararı "kapalı" idi):** pilotta min katılımcı işi baştan çalışır; `OTOMATIK_MIN_IPTAL=0` kapatır. Hatırlatma ve hak bitiş uyarısı her zaman açık.
- **İptal bildirimleri** (tetikleyici, her iptal yolunu kapsar): akademi/öğretmen/min katılımcı nedeniyle iptalde öğrenciye; öğretmene (kendi iptali hariç); min katılımcı iptalinde ayrıca `takvim.duzenle` izinli aktif personele.

## Güvenlik ve tekrar çalışma
- Tüm bildirimler `UNIQUE(alici, olay, tekrar_anahtari)`; işlevler idempotent, argümansız; EXECUTE yalnız iki zamanlayıcı işleve verilir, `bildirim.gonder` uygulama rolüne kapalı.
- Çift worker: iki eşzamanlı tur yalnız bir iptal yazar (test), telafi ve iptal olayı randevu başına tek (DB UNIQUE).
- Hata bir dersi atlar, diğerleri sürer; iptal işlemi atomik (hata olursa hiçbir şey yazılmaz).

## Test
`pnpm db:test` 70/70 (0027 işlev ve tetikleyici davranışı); gerçek PostgreSQL `apps/api/test/otomatik-is-pg.test.ts` 6/6 (min iptal + telafi + denetim + bildirim, eşzamanlı tur, iptal edilmeyenler, yer tutma, pg-boss worker). Bağımsız gözden geçirme (para/hak/yetki) kapıda yapılacak.

## Açık / sonra
Veli bildirimi (veli alanı kararı bekliyor), gerçek kanallar (e-posta/SMS/WhatsApp), süre sonu `sure_sonu` defter işi (karar 40) ve kontrol saati ayarının iş listesiyle birlikte gözden geçirilmesi.
