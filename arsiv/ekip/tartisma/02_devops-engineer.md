# Tur 2: DevOps Mühendisi itirazları ve yanıtları

Okunanlar: PROTOKOL.md, CLAUDE.md, 7 Tur 1 raporu. Hiçbir kurulum/değişiklik yapılmadı. Sürüm ve fiyatlar [DOĞRULA]. Her maddede "Lider kararı" boş bırakıldı.

## İtiraz 1 (devops -> backend-developer, data-architect): Redis yerine pg-boss
- İtiraz edilen karar: PLAN Bölüm 12 "Redis kuyruğu"; backend raporu 1 (pg-boss önerisi "düşük" öncelikli, Tur 2'ye bırakılmış).
- Sorun ve gerekçe: Backend'in önerisini DESTEKLİYORUM, önceliği yükseltiyorum. (a) Windows geliştirme ortamında Docker yok, Redis'in resmî Windows sürümü yok; yerel kurulum WSL2 ister (PLAN Bölüm 12 ile çelişir). (b) Prod'da Redis = ek servis, ek yedek/izleme/bellek (8 GB makinede pay). (c) Outbox için iş + kuyruk aynı transaction'da: pg-boss bunu doğal verir, hak/ödeme doğruluğuna katkısı Redis'ten büyük. (d) Tek bağımlılık = tek yedek, "PostgreSQL yedeği her şeyi kapsar". Dikkat noktaları: worker ayrı süreç/konteyner; pg-boss şeması yedeğe dahil; LISTEN/NOTIFY (SSE) havuzlanmış bağlantıda çalışmaz, SSE için ayrı doğrudan bağlantı; oran sınırlama Redis'siz: nginx `limit_req` + gerekirse PG tablosu.
- Kullanıcıya etkisi: Daha az sunucu maliyeti ve arıza yüzeyi, yerel kurulum basit; pilot ölçeğinde (birkaç yüz öğrenci) performans farkı yok.
- Alternatif öneri: MVP'de pg-boss, `KuyrukSaglayici` soyutlaması arkasında; ölçek [AÇIK] büyürse BullMQ+Redis'e geçiş. Redis'i compose'a şimdi ekleme. Değişiklik "teknoloji yığını" sayıldığı için lider onayı gerekir.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 2 (devops -> frontend-developer, backend-developer): Vite SPA / Next.js ve dağıtım biçimi
- İtiraz edilen karar: Frontend raporu §2 (React + Vite SPA, Next `output: export` yalnız alternatif); PLAN "Next.js + TS" [ÖNERİ].
- Sorun ve gerekçe: Vite SPA seçilirse backend'in "Next route handler = API" varsayımı düşer; ayrı bir API süreci gerekir. Dağıtım açısından bu SORUN DEĞİL, aksine temiz: nginx statik SPA'yı sunar (`/` ve `/.well-known/` AASA/assetlinks doğru MIME ile), API ve worker ayrı konteyner, Capacitor aynı statik paketi kullanır. Ama karar iki uzmanın ortak kararı olmalı; yarım kalırsa CI/Dockerfile yazılamaz. Ek risk: Capacitor paketli yüklemede kaynak `capacitor://localhost`/`https://localhost`; çerez SameSite sorunu ve CORS. Web için aynı site altında (`app.` + `api.` ortak üst alan adı) HttpOnly çerez, mobil için belirteç + Keychain/Keystore (QA §4 ile uyumlu) en az sürtünmeli çözüm.
- Kullanıcıya etkisi: Yanlış ya da geç karar = mağaza yolunda yeniden iş, derin bağlantı ve oturum hataları; web+mobil tek kod hedefi risk altında.
- Alternatif öneri: Faz 0 başında kilit: "Vite SPA (statik) + Node API (tek TS repo, paylaşılan Zod şemaları) + worker". DevOps çıktıları: tek Dockerfile çok aşamalı (api/worker aynı imaj, farklı komut), nginx statik sunum, `/healthz`+`/readyz`, `X-Istemci-Surum` başlığı denetimi nginx/API'de. Next kalırsa `output: 'standalone'` Node konteyneri; o durumda Capacitor'da `server.url` yok, statik export kısıtları kabul edilmeli.
- Öncelik: Kritik (Faz 0 kapısı)
- Lider kararı: (boş; yığın değişikliği olduğundan Kullanıcı onayı bekliyor olabilir)

## İtiraz 3 (devops -> data-architect): RLS, düz SQL göç, UUID v7, yedek takvimi
- İtiraz edilen karar: Data-architect §5-6 (RLS + `SET LOCAL app.kullanici_id`, düz SQL migrasyon, uuid v7, `pg_basebackup`+WAL günlük).
- Sorun ve gerekçe: (a) Düz SQL göç ve ayrı göç rolü işletme açısından olumlu, KATILIYORUM. (b) RLS her istekte transaction içinde `SET LOCAL` ister; bağlantı havuzu (PgBouncer transaction modu) kullanılacaksa uyumlu ama oturum düzeyi `SET` bozar. Pilotta havuzlayıcı eklemeyeceğim; ORM/pg havuzu tek süreçte. RLS ve worker (arka plan, kullanıcısız) için ayrı rol/bypass kuralı yazılmalı, yoksa kuyruk işleri sessizce 0 satır görür. (c) uuid v7: PostgreSQL 18 yerel destekler; 17'de uzantı/uygulama üretimi. Windows yerel ve prod AYNI ana sürüm olmalı. (d) Günlük `pg_basebackup`+WAL pilotta fazla; benim planım Katman 1 `pg_dump -Fc` (pilot), canlıda pgBackRest/WAL-G (PITR). Silme talebi için "yeniden yükleme sonrası uygula" listesi: bunu bir betik ve runbook adımı olarak yazmak benim görevim, data-architect liste biçimini versin.
- Kullanıcıya etkisi: Yanlış RLS/rol kurgusu ya "işler çalışmıyor" ya da "veri sızıyor" demek; sürüm farkı canlıda sürpriz göç hatası.
- Alternatif öneri: Tek PG ana sürüm kararı (öneri: 18 ise `uuidv7()`, değilse 17 + uygulamada üretim) hem yerel hem CI hem prod. RLS ikinci halka olarak kalsın, rol listesi (uygulama, göç, worker, raporlama, yedek) DevOps+data birlikte yazsın. Yedek takvimi benim bölüm 4 (RPO<=15 dk hedefi kullanıcı onayı bekler).
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 4 (devops -> qa-security-engineer): Test altyapısı, CI süresi ve maliyeti
- İtiraz edilen karar: QA §1 (gerçek PG ile entegrasyon, 100 paralel istek yarış testi, Playwright web+mobil emülasyon, "gerçek cihaz turu", k6 yükü pilot x3, dal kapsamı >=%90, her birleştirmede entegrasyon).
- Sorun ve gerekçe: Gerçek PG ile test DOĞRU ve destekliyorum; CI'da `postgres` servis konteyneri, test DB şablonu (`CREATE DATABASE ... TEMPLATE`) ile paralel işçi başına izole DB, sahte saat. Ancak: (a) her PR'da tam Playwright iki profil + yarış testi CI süresini şişirir; (b) k6 yük testi test VPS'inde (küçük) koşar, prod'da asla; sonuçlar prod kaynağını temsil etmez, boyut eşdeğeri gerekir; (c) iyzico sandbox webhook'u için test ortamının herkese açık HTTPS adresi ve alan adı lazım (alan adı kararı bu yüzden erken); (d) iOS emülasyonu Windows'ta yok, macOS koşucusu ücretli dakika; (e) "geçerli dal kapsamı %90" hız yavaşlatıcı, ödeme/hak modülleriyle sınırlı kalmalı.
- Kullanıcıya etkisi: CI dakikası ve altyapı maliyeti, sürüm döngü hızı. Test atlanmaz ama kademelendirilir.
- Alternatif öneri: Üç kademe. PR: lint, tip, birim, entegrasyon (gerçek PG), yetki matrisi testi, gitleaks, `npm audit`, tek hızlı Playwright smoke (web+mobil). `develop` gece: tam e2e iki profil, yarış testleri, axe, kontrast. Sürüm öncesi (elle): k6, yedek geri yükleme tatbikatı, gerçek cihaz turu. QA'dan istek: Linux CI ana kapı; test verisi seed betiği tek ve sürümlü; CI'a yetkisiz erişim matrisini bağlama kararına KATILIYORUM. Sandbox/Meta test numarası sırları CI sır deposunda ortam başına ayrı.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 5 (devops -> backend-developer): Dekont depolama, imzalı URL, antivirüs, uç sözleşmesi
- İtiraz edilen karar: Backend §3 ve §6 (özel depoda dekont, imzalı kısa ömürlü URL, virüs taraması opsiyonu); QA §3/9.
- Sorun ve gerekçe: "Özel depo" nerede? S3 uyumlu depo (MinIO) bir servis daha demektir. İmzalı URL, doğrudan statik servis anlamına gelir ve nginx'te yol/süre doğrulaması ister; API'nin yetki kontrolü yapıp akış (stream) olarak dosyayı döndürmesi daha basit ve denetlenebilir. Antivirüs (ClamAV) ~1-2 GB RAM ister; 8 GB makinede ağır, yararı sınırlı (yalnız PDF/JPG/PNG tür ve boyut doğrulaması, içerik yeniden kodlama yeterli olabilir).
- Kullanıcıya etkisi: Daha basit işletim, daha az maliyet; dekont gizliliği (çocuk/finans verisi) aynı seviyede korunur.
- Alternatif öneri: Dekontlar sunucuda web kökü dışındaki volume'da, rastgele adla; indirme yalnız API'den (oturum+yetki+erişim kaydı); restic ile PG yedeğiyle aynı takvimde şifreli yedek. MinIO/ClamAV pilotta yok, canlıda yük/ihtiyaç doğarsa eklenir. Backend'den istek: `/healthz` (süreç), `/readyz` (DB+kuyruk), graceful shutdown, tüm yapılandırma ortam değişkeninden, yapılandırılmış JSON log, webhook idempotent.
- Öncelik: Normal
- Lider kararı: (boş)

## İtiraz 6 (devops -> product-architect): "MVP-A pilot" altyapı asgarisi olmadan başlamaz
- İtiraz edilen karar: Product-architect §5 (MVP-A: Faz 0-2 pilot; yedek, izleme, güvenlik/yük MVP-B Faz 3-4'te).
- Sorun ve gerekçe: Pilot gerçek öğrenci, 18 yaş altı verisi ve gerçek ödeme demektir. Yedek (geri yükleme testli), TLS, sır yönetimi, izleme/uyarı, güvenlik duvarı ve KVKK maskeleme Faz 3-4'e bırakılamaz; bunlar MVP-A'nın kabul koşulu. Pilot için "bakımda" kabulü yalnız yüksek erişilebilirlik (HA, snapshot dışı) ve yük testi için geçerli.
- Kullanıcıya etkisi: Pilotta hak/ödeme verisi kaybı ya da sızıntı itibar ve hukuk riski; kullanıcı pilot tarihini bu asgariye göre görmeli (kurulum 2-3 gün + tatbikat).
- Alternatif öneri: MVP-A "altyapı asgarisi" listesi: VPS + sertleştirme, nginx+TLS, günlük şifreli dışarıya `pg_dump`+ilk geri yükleme testi, dış çalışma süresi izleme (`/healthz`), disk/yedek uyarısı, sır disiplini + gitleaks, hata izleme (hafif), `test` ortamı. MVP-B'ye kalanlar: PITR (WAL), Loki/Grafana, yük testi, üç aylık felaket tatbikatı. Hukuk görüşü (cayma/iade, saklama süreleri) bu liste dışında ayrı bir iştir.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 7 (devops -> lider, product-architect, qa-security-engineer): Maliyet ve ücretli işlemler
- İtiraz edilen karar: Raporlarda dağınık ücret kalemleri (SMS/WhatsApp 2FA, hatırlatmalar, Apple/Google, VPS, SaaS izleme) ve QA/ürün önerilerindeki OTP + 24 sa/1 sa hatırlatma hacmi.
- Sorun ve gerekçe: Hiçbir ücretli işlem yapılmadı; aşağıdakiler kullanıcı onayı olmadan yapılmayacak: VPS sözleşmesi, alan adı, yedek depolama, Apple Developer (yıllık, D-U-N-S süresi), Google Play (tek sefer), iOS bulut derleme (macOS dakikası), SMS/WhatsApp ticari hesap, Sentry vb. SaaS. Değişken maliyet riski: her girişte SMS/WhatsApp kodu ve her ders için iki hatırlatma = mesaj başına ücret, QA §4'teki pompalama saldırısı doğrudan faturaya yansır. Ölçek [AÇIK] olduğundan kesin rakam veremem [DOĞRULA].
- Kullanıcıya etkisi: Beklenmedik fatura, hesap kapanması (mesaj kotası) veya sürpriz yıllık kalem.
- Alternatif öneri: Lider "maliyet tablosu"nu onaylasın (tek seferlik / aylık / değişken). Yönetimde TOTP (ücretsiz), öğrenci/veli yeni cihaz ve hassas işlemde kod (product-architect önerisine KATILIYORUM); hatırlatma yalnız WhatsApp utility, SMS yalnız yedek; telefon/gün/ay kotası + günlük harcama alarmı (mesaj sağlayıcıda üst limit). Self-host izleme (Netdata/GlitchTip) tercih. Hesap açma işlerini (Apple, Meta, iyzico, alan adı) önceden başlatmak ücretsizdir; satın alma son adımda onayla.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (ücretli kalemler)

## İtiraz 8: Kendi raporuma gelen/beklenen itirazlara yanıt (revizyon)
- İtiraz edilen karar: Devops Tur 1 §3-5 (Prometheus+Grafana+Loki, Sentry self-host, prod PG konteyner mi doğrudan mı).
- Sorun ve gerekçe: Diğer raporlar doğrudan itiraz yazmadı; ilgili beklentilere yanıtım. (a) Backend/QA: SSH sertleştirme, yedek şifreleme, gitleaks, dekont erişimi, yetki testi CI'ı KABUL; hepsi Faz 0 kontrol listesine girer. (b) Data-architect: yedekte silinmiş kişi verisi için "yeniden yükleme sonrası uygula" listesi KABUL (runbook adımı). (c) Frontend: statik sunum, `/.well-known/` AASA/assetlinks, sürüm başlığı KABUL (İtiraz 2). (d) KENDİ DÜZELTMEM: 8 GB VPS'te Prometheus+Grafana+Loki+self-host Sentry aşırı; Sentry self-host tam sürümü çok bellek ister. Pilotta Netdata veya hafif Prometheus, hata izleme için GlitchTip (Sentry uyumlu, hafif) veya veri temizlemeli SaaS (onaylı), log dönüşümlü Docker JSON log; Loki/Grafana MVP-B. (e) PG prod: kalıcı volume'lu konteyner yerine ana makinede doğrudan kurulum öneriyorum (WAL/pgBackRest kolaylığı, yerel ve CI ile aynı ana sürüm). Backend/data "konteyner" derse sürüm sabitleme ve volume yedeği şartıyla kabul.
- Kullanıcıya etkisi: Aynı güvenlik, daha az RAM/bakım; pilot maliyeti düşer.
- Alternatif öneri: Tur 3'te revize edilmiş izleme/dağıtım bölümü ile devops çıktısı güncellenir.
- Öncelik: Normal
- Lider kararı: (boş)

## Not
UI/UX raporuna önemli itirazım yok (yalnız not: "eşitleme saniyeler içinde" için SSE nginx'te `proxy_buffering off`, zaman aşımı ayarı DevOps'ta; ölçülebilir hedef QA ile p95 < 5 sn).
