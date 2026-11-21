# Faz 2 QA kapı taslağı (kod öncesi; testler kırmızı başlar)

Dayanak: `ekip/faz2/01_gereksinim_tasarim.md`, `kararlar/04` madde 34-41. Kalıp: `faz1_qa-security-engineer.md`. Bu belge dilim 1 başında yazıldı; dilimler ilerledikçe numaralar sabit kalır, yalnız durum eklenir. Para, yetki, RLS, migrasyon, kişisel veri ve denetim testleri her dilimde, tam derinlikte, erken koşar.

## 1. Kabul testleri (para ve hak)
| # | Kural | Geçme ölçütü | Dilim |
|---|---|---|---|
| P1 | Aynı ödeme iki kez hak vermez (çift onay, çift tıklama, aynı anahtar, farklı anahtar) | 1 `verildi`, ikinci istek tanımlı hata, 500 yok | 1-2 |
| P2 | `akademi_app` doğrudan `verildi/acilis/duzeltme/fark/aktarim_giris/para_iade` yazamaz | 23514 `hak_defteri_tur_kilitli`; yalnız DEFINER işlev yazar | 1 |
| P3 | DEFINER işlev kendi yetkisini içeriden doğrular: onay satırı yok / durum uygun değil / talep eden = onaylayan | Her biri reddedilir, defterde satır yok | 1, 4 |
| P4 | Satışı kaydeden aynı ödemeyi onaylayamaz (ayar açıkken); ayar kapatma denetime yazılır | 403, denetimde kapatma satırı | 2 |
| P5 | Net tutar = liste - indirim; indirim tavanı, yetki (yalnız Süper/Yönetici), gerekçe | Finans indirim veremez; tavan aşımı 400 | 1 |
| P6 | Paket başlangıcı = ödeme onayı anı (`clock_timestamp`), bitiş = + geçerlilik günü, TR saati sınırları | Sınır ± 1 sn, Mart/Ekim | 2 |
| P7 | İade tutarı `iadeHesapla` ile tam eşit; tüm dersler iade edilince toplam = ödenen; yuvarlama son iadede | Özellik tabanlı test, 1000 rastgele paket | 4 |
| P8 | İade/düzeltme: talep eden ≠ onaylayan hem serviste hem DB CHECK'inde; NFC/boşluk/büyük harf kaçışı | İkisi de reddeder | 4 |
| P9 | İade önizlemesi istisna işaretli hakları ve veren kişiyi gösterir (karar 21) | Önizleme yanıtında alan var | 4 |
| P10 | İade onaylanıp banka referansı girilince `para_iade` satırı; bakiye negatif olmaz; ödeme durumu Kısmi/Tam iade | Defter, ödeme, ekran aynı sayı | 4 |
| P11 | Telafi ve açılış hakları iade tabanına girmez | Test: açılış + telafi içeren paket | 4, 6 |
| P12 | Yer tutma: kontenjan tutar; 24 saat sonra iptal, kontenjan serbest, **iade satırı yok**, net hak 0 | Süre sınırı ± 1 sn | 3 |
| P13 | Yer tutma: öğrenci başına 3. açık yer tutma reddedilir; dekont yüklenince süre donar | Yarış testi dahil | 3 |
| P14 | Ödeme onayı yer tutan randevuyu tek transaction'da `onaylandi` + `kullanildi` yapar; hak yoksa dönen hata randevuyu bozmaz | Kısmi durum 0 | 3 |
| P15 | Hak düzeltme yalnız adet, ters satır, gerekçe zorunlu; defter satırı hiç değişmez | UPDATE/DELETE reddi | 4 |
| P16 | İçe aktarım: aynı dosya ikinci kez çift kayıt üretmez; `acilis` para değeri taşımaz; toplu iptal ters satır | Özet eşleşmesi | 6 |
| P17 | Süre sonu işi: süresi dolan paketten randevu alınmaz; `sure_sonu` satırı tek kez yazılır | Yeniden çalıştırma güvenli | 3 |
| P18 | Defter değişmezi: her senaryo sonunda sorgu = API = ekran (web ve mobil) hak sayısı | Karşılaştırma testi | her dilim |

## 2. Yarışlar (gerçek PG, `akademi_test_qa`; PGlite sayılmaz)
| # | Senaryo | Geçme ölçütü |
|---|---|---|
| Y14 | Aynı dekont 20 paralel onay | 1 hak, 19 tanımlı ret, `40P01` kullanıcıya sızmaz |
| Y15 | Onay ile eşzamanlı ret / iptal | Tek son durum |
| Y16 | Aynı pakette iki iade talebi paralel onay | Toplam iade ≤ ödenen, yuvarlama doğru |
| Y17 | İade onayı ile eşzamanlı randevu alma (kalan hak tek) | Ya hak kullanılır ya iade; ikisi birden değil, bakiye eksiye düşmez |
| Y18 | Yer tutma süre sonu işi ile eşzamanlı ödeme onayı | Randevu ya onaylı ya iptal, tutarlı defter |
| Y19 | Son kontenjana yer tutma + hak sahibi öğrenci randevusu | Y1 kuralı aynen, tek kazanan |
Üç koşum üst üste geçer; kilit testleri deterministik (`pg_locks`), olasılık testi yerine sayılmaz.

## 3. Yetki, RLS, kişisel veri, dekont
- Sahiplik matrisi: yeni uçların %100'ü; öğrenci başkasının satış/ödeme/dekont/iadesini göremez (RLS ikinci kilit, API'den bağımsız SQL testi); öğretmen paket ve ödeme görmez; veli uçları Faz 3 olduğundan yok.
- Rol matrisi PLAN 3 ile birebir (Finans: onay tam, hak düzeltme yok; Planlama: ödeme yok; Destek: görüntüle).
- Dekont: path traversal, çift uzantı, tür sahteciliği (içerik imzası ≠ uzantı), 5 MB + 1 bayt, boş dosya, SVG/HTML/PDF içi betik, aynı SHA-256 uyarısı, yabancı dekont indirme 404, indirme ve görüntüleme denetime yazılır (değer değil kimlik), web köküne düşmediği (HTTP ile elle adres) kanıtı, dosya adı günlükte yok.
- Günlük, denetim, hata gövdesinde IBAN, eşleştirme kodu, dekont adı, tutar-kişi eşleşmesi, telefon yok (arama desenli test).
- Saklı XSS: paket adı, indirim gerekçesi, iade/düzeltme gerekçesi, banka referansı. Girdi kaçakları: negatif kuruş, 2^63, float, indirim > liste, bilinmeyen alan, 1 MiB.
- Yeniden doğrulama: iade onayı, hak düzeltme onayı, indirim ve dört göz ayarının kapatılması.

## 4. Ekran testleri (ayrı web ve mobil)
Web (Edge 1280 ve 1024, açık/koyu): satış sihirbazı uçtan uca, Finans Bekleyenler klavye (onay/ret/eksik), dekont önizleme, iade önizleme + ikinci kişi, hata sonrası form korunur, yetkisiz adres erişim ekranı, mavi/turkuaz taraması 0, CSP ihlalsiz.
Mobil (375, 320, yatay 844×390): ayrı e2e; 3 adımlı sihirbaz ve taslağın yenilemede kalması, dekont yükleme (dosya seçici; kamera "emülasyonda geçti"), alt sayfa onayları, kazara dokunuşta onay/iade tetiklenmez, çevrimdışı yazma düğmeleri kapalı, çıkışta dekont ve form temiz. Gerçek cihaz sınanmadıkça "emülasyonda geçti" yazılır.
Eşitlik: web'de açılan satış/onay mobilde, mobilde yüklenen dekont web'de yenilemede aynı.

## 5. Faz 2 "bitti" kapısı (biri eksikse onay yok)
1. Tek commit üzerinde sırayla: `pnpm typecheck`, `pnpm test`, `pnpm db:test`, `pnpm e2e` (önce `node scripts/test-db-sifirla.mjs akademi_test`), `tests/pg`, `tests/guvenlik` (`--test-concurrency=1`). Başarısız 0, sayılar rapora.
2. P1-P18 ve Y14-Y19 yeşil; Y üst üste 3 koşum.
3. `todo` 0; Faz 1'den devreden yalnız B-25 (karar 33) ve B-9/B-10 gerekçeli kalır.
4. Sahiplik ve rol matrisi %100; RLS SQL testleri yeşil.
5. Para-hak üçlü eşitliği: ödeme toplamı = satış net toplamı = defter `verildi` karşılığı; iade toplamı ≤ ödenen; `hak_bakiye` = API = ekran.
6. DEFINER işlev denetimi: yalnız dört izinli işlev; her biri sabit `search_path`; `akademi_app` doğrudan yazma reddi (QA-B7 güncel); metin taramasında `apps/api/src` içinde `verildi/acilis/duzeltme/para_iade` doğrudan INSERT 0.
7. Gizlilik taraması (bölüm 3) 0; dekont dizini dışarıdan erişilemez.
8. Performans: 5000 satış/ödeme tohumunda Finans Bekleyenler, öğrenci hesabı, Paketlerim p95 < 300 ms; yazma p95 < 500 ms; EXPLAIN indeks kullanımı.
9. Migrasyon 0021-0025 up ve down üç veritabanında + `db/grants/akademi_app.sql`; yedek al + `dogrula`; canlıda defter satırı varsa down yasak notu.
10. Bağımsız gözden geçirme turu (ayrı tur, para/yetki/güvenlik odaklı); Kritik/Yüksek 0, Orta sahipli ve tarihli. DEFINER işlevleri ve hak yazma yolu bu turun zorunlu kapsamı.
11. Web e2e ve mobil e2e ayrı dosya, ayrı rapor, açık ve koyu tema.
12. PLAN durum satırı ve kararlar güncel (lider onayıyla); `ekip/OZET.md` devir notu.
13. Denenmeyenler yazılı: gerçek cihaz, gerçek banka/dekont, gerçek SMS, Nginx/TLS, iyzico, veli uçları, hukuk/fatura. "Bitti" Faz 2 kapsamı içindir, pilot onayı değildir; gerçek öğrenci/para verisi sunucu yedeği, TLS ve hukuk/KVKK kapanmadan girilmez.
