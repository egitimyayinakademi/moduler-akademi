# Tur 1: DevOps Mühendisi bağımsız analizi

Kaynaklar: CLAUDE.md, PROTOKOL.md, PLAN.md v4 (Bölüm 12, 13, 15, 16), MOBIL_PLAN.md (Bölüm 8, 9). Hiçbir kurulum veya değişiklik yapılmadı. Fiyat ve sürüm bilgileri başvuru sırasında doğrulanacak [DOĞRULA]. Sır değeri yazılmadı.

## 1. Türkiye içi VPS seçim ölçütleri
Gerekçe: KVKK ve sabit karar "Türkiye içi VPS". Ölçek ve bütçe [AÇIK]; aşağıdaki başlangıç boyutu varsayımdır.
| Ölçüt | Beklenti |
|---|---|
| Veri merkezi konumu | Türkiye'de, sözleşmede açıkça yazılı (İstanbul/Ankara). Yedek konumu da yurt içi tercih edilir (KVKK yurt dışı aktarım yükümlülüğünü doğurmasın) [DOĞRULA: hukuk] |
| Kaynak | Başlangıç: 4 vCPU, 8 GB RAM, 80-160 GB NVMe. Uygulama + worker + Redis + PostgreSQL tek makinede olabilir. Pilot için 2 vCPU/4 GB sınırda; 8 GB önerilir |
| Disk | NVMe/SSD, anlık görüntü (snapshot) desteği, diski büyütebilme |
| Ağ | Sabit IPv4, yeterli bant genişliği, DDoS koruması (en az temel) |
| Erişim | Tam root/SSH, özel ISO gerekmemeli, KVM konsol (kilitlenince kurtarma) |
| Süreklilik | Yazılı SLA (örn. %99,9), Türkçe 7/24 destek, faturalama TL ve e-fatura |
| Yedek | Sağlayıcı snapshot'ı ek güvence; asıl yedek bizim pg_dump/WAL yedeğimiz |
| Maliyet | TL fatura, aylık ödeme ile başla, yıllık indirimi pilottan sonra al |
| Çıkış kolaylığı | Sözleşme bağlayıcılığı düşük, geçiş için disk imajı/dışa aktarma imkânı |
| Marka | Köklü yerli sağlayıcıları (ör. Turhost, Natro, Hosting.com.tr, Turkcell/Türk Telekom bulut, DigitalOcean-benzeri yerli yeni oyuncular) karşılaştır; seçim kullanıcı onayıyla |

Öneri: 2 sağlayıcıdan teklif al, aynı gün kıyas tablosu çıkar, kullanıcıya sun. İkinci ayrı sağlayıcıda (yurt içi) yedek depolama (S3 uyumlu veya SFTP) kullan: tek sağlayıcı çökerse yedek de gitmesin.

## 2. Ortamlar
| Ortam | Amaç | Nerede | Veri |
|---|---|---|---|
| local | Geliştirme | Windows bilgisayar, PostgreSQL yerel | Sahte/seed veri |
| test (staging) | Entegrasyon denemesi, kabul testi, mobil test | VPS (küçük) veya aynı VPS'te ayrı Compose projesi + ayrı DB | Anonim/sahte veri; iyzico sandbox, WhatsApp test numarası |
| prod | Canlı | VPS | Gerçek veri |

Kurallar: prod verisi test'e anonimleştirilmeden kopyalanmaz (KVKK). Her ortamın kendi .env dosyası, kendi DB kullanıcısı, kendi iyzico/WhatsApp anahtarı olur. Pilot döneminde tek VPS + iki Compose projesi yeterli; öğrenci sayısı artınca test ayrı makineye taşınır.

## 3. Dağıtım ve CI/CD
- Docker Compose servisleri: nginx (ters vekil), app (Next.js), worker (kuyruk), redis, postgres (prod için yönetilen kurulum mu konteyner mi: bkz. Tur 2 sorusu; ben prod'da ana makinede ayrı kurulum veya kalıcı volume'lu konteyner + yedek öneriyorum).
- Git: `main` = prod, `develop` = test. Her görev ayrı dal, PR, otomatik test geçmeden birleştirme yok (PROTOKOL: kontrollü commit).
- CI (GitHub Actions veya yerli GitLab, depo kararına bağlı): lint, tip denetimi, birim ve entegrasyon testi (geçici PostgreSQL servisiyle), `npm audit`, bağımlılık ve sır taraması (gitleaks), Docker imajı derleme.
- CD: imaj kayıt defterine (GHCR veya sunucuda yerel) itilir; sunucuda `docker compose pull && up -d`; develop -> test otomatik, main -> prod elle onaylı (lider/kullanıcı onayı).
- Veritabanı göçleri (migration) uygulama başlamadan önce ayrı adımda; yalnızca ileri uyumlu (expand/contract) göç; tehlikeli göç öncesi otomatik pg_dump.
- Geri dönüş: önceki imaj etiketi tutulur (son 5 sürüm), `compose up` ile 2 dakikada geri dön; göç geri alınamıyorsa yedekten dönüş planı yazılı olur. Her canlı dağıtım öncesi yedek şart.
- Sıfıra yakın kesinti: pilotta gerekmiyor; bakım penceresi (gece) yeterli. Sağlık ucu (`/healthz`) ile dağıtım sonrası otomatik kontrol.
- Mobil sürüm uyumu (MOBIL_PLAN Bölüm 5): sunucu `X-App-Version` okur, eski istemciye "güncelle" uyarısı verir; API geriye dönük uyumlu tutulur.

## 4. PostgreSQL yedekleme ve geri yükleme
- Hak defteri ve ödeme verisi kritik; hedefler önerisi: RPO <= 15 dk (WAL arşivi), RTO <= 2 saat. Kullanıcı onayı gerekir [AÇIK].
- Katman 1: günlük `pg_dump -Fc` (gece 03:00), 14 gün günlük + 8 hafta haftalık + 6 ay aylık saklama.
- Katman 2: sürekli WAL arşivi (pgBackRest veya WAL-G) ile belirli ana dönüş (PITR). Pilotta Katman 1 ile başla, canlıya geçişte Katman 2'yi aç.
- Şifreleme: yedekler `age`/GPG ile şifrelenir; anahtar sunucuda değil, ayrı güvenli yerde (kullanıcıda + ikinci kişi).
- Konum: sunucu dışı, başka sağlayıcıda yurt içi depolama; sunucudan yalnızca ekleme yetkisi (silme yok) verilir ki fidye yazılımı yedeği silemesin.
- Dekont dosyaları: ayrı yedek (rsync/restic), veritabanı yedeğiyle aynı takvimde.
- Geri yükleme testi: Aylık otomatik betik (yedeği geçici DB'ye yükle, tablo sayısı + hak defteri bakiye tutarlılık sorgusu + son kayıt zamanı kontrolü, sonuç rapora). Üç ayda bir tam felaket tatbikatı: boş VPS'te sıfırdan kurulum, süre ölçülür. Test geçmeden "yedek var" sayılmaz (PLAN.md Bölüm 12).
- Uyarı: yedek başarısızsa yöneticiye bildirim; yedek boyutu aniden %50 sapma uyarısı.
- Geri dönüş planı (canlı veriye dokunan işlemler): göç, toplu CSV içe aktarım, hak düzeltme betiği öncesi etiketli anlık yedek; işlem transaction içinde; denetim kaydı.

## 5. İzleme ve log
- Çalışma süresi: UptimeRobot/Better Stack benzeri dış kontrol (yurt dışı hizmet ise yalnızca herkese açık `/healthz`'e bakar, kişisel veri geçmez) + sağlayıcıdan bağımsız ikinci nokta.
- Sunucu: Prometheus + node_exporter + Grafana veya hafif alternatif (Netdata); CPU/RAM/disk/bağlantı, PostgreSQL (bağlantı sayısı, yavaş sorgu, replikasyon yoksa WAL boyutu), Redis kuyruk uzunluğu, worker gecikmesi.
- Uygulama hataları: Sentry (self-hosted tercih edilir; SaaS ise kişisel veri temizleme ve KVKK kontrolü) veya Glitchtip.
- Log: yapılandırılmış JSON, Docker log sürücüsü ile döndürme (rotate), merkezi toplama Loki. Loglara parola, token, kart, TC kimlik, dekont içeriği yazılmaz; telefon/e-posta maskelenir.
- Kritik uyarılar (WhatsApp/e-posta ile DevOps+yönetici): site kapalı, disk %80, yedek hatası, webhook (iyzico) hata oranı, kuyrukta birikim, SSL bitimine 14 gün, art arda başarısız giriş artışı.
- Denetim kaydı (uygulama içi) ile altyapı logu ayrı tutulur; denetim kaydı değiştirilemez (yalnız ekleme) tasarlanmalı (data-architect ile).

## 6. Sır yönetimi
- iyzico API anahtarı/gizli anahtar, WhatsApp token, SMS kimlik bilgisi, DB parolası, JWT/oturum sırrı, şifreleme anahtarı, SMTP: koda, depoya, rapora, loga yazılmaz.
- Yerel: `.env.local` (git'e girmez, `.gitignore` zorunlu), repoda yalnızca `.env.example` (sahte değerli).
- Sunucu: dosya izni 600, root'a ait `/opt/akademi/.env`; Docker secrets veya Compose `env_file`. Daha ileri: SOPS + age ile şifreli sırların depoda tutulması (anahtar sunucuda), ilk aşamada yeterli ve ek hizmet gerektirmez.
- CI sırları: yalnızca CI sır deposunda; ortam başına ayrı (test/prod ayrı iyzico anahtarı).
- Dönüşüm: yılda bir ve ekipten ayrılma/sızıntı şüphesinde rotasyon; rotasyon prosedürü yazılı.
- Sızıntı kontrolü: pre-commit + CI'da gitleaks; sızarsa anahtar derhal iptal ve yenile.
- Erişim: sunucuya yalnızca SSH anahtarı (parola kapalı, root girişi kapalı), 2FA'lı sağlayıcı paneli, en az yetki; DB'ye yalnızca uygulama kullanıcısı (DDL yetkisi ayrı göç kullanıcısında), pgAdmin/psql dışarıya açık değil (SSH tüneli).

## 7. SSL ve alan adı
- Alan adı: .com.tr için TÜBİTAK/ICANN akreditli yerli kayıtçı gerekir (belge/ticari bilgi istenebilir) [DOĞRULA]; .com daha hızlı. Marka [AÇIK] olduğu için alan adı kararı markaya bağlı; geçici alt alan adı ile test başlayabilir.
- DNS: Cloudflare gibi dış DNS kullanılacaksa trafik vekili (proxy) KVKK açısından değerlendirilmeli; yalnızca DNS (gri bulut) güvenlidir. Düşük TTL ile geçiş planı.
- Alt alan adları: `app.` (web/PWA), `api.` (gerekirse), `test.` (staging, kimlik doğrulamalı/IP kısıtlı), `www` yönlendirme.
- SSL: Let's Encrypt (certbot veya Caddy otomasyonu), otomatik yenileme + bitiş uyarısı, HSTS, TLS 1.2+, HTTP -> HTTPS yönlendirme.
- Güvenlik başlıkları: CSP, X-Content-Type-Options, Referrer-Policy; nginx'te hız sınırı (giriş, webhook, kod gönderimi), fail2ban.
- Mobil için: Universal Links/App Links dosyaları (`apple-app-site-association`, `assetlinks.json`) alan adında `/.well-known/` altında doğru MIME ile sunulmalı; alan adı bir kez seçilince değişmesi derin bağlantı ve push'u bozar. İyzico webhook adresi kalıcı HTTPS olmalı.
- Güvenlik duvarı: yalnızca 22 (kısıtlı IP veya VPN), 80, 443 açık; 5432 ve 6379 dışa kapalı.

## 8. Windows geliştirme ortamında PostgreSQL kurulum adımları (öneri; ben kurmadım)
Docker yok (PLAN.md Bölüm 12). Kurulum kullanıcı onayıyla, kullanıcı veya lider tarafından yapılır.
1. Sürüm: Güncel kararlı ana sürüm (17 veya 18, prod ile aynı ana sürüm seçilir) [DOĞRULA]. Resmî kaynak: postgresql.org indirmeleri (EDB yükleyicisi) veya `winget install PostgreSQL.PostgreSQL.17`. Yalnızca resmî kaynaktan indir, sağlama toplamı doğrula.
2. Yükleyicide bileşenler: PostgreSQL Server, Command Line Tools, pgAdmin 4; Stack Builder gerekmez. Veri klasörü varsayılan, port 5432 (çakışırsa 5433).
3. `postgres` süper kullanıcı parolası güçlü seçilir ve parola yöneticisine kaydedilir; sohbete/rapora yazılmaz.
4. Servis otomatik başlasın; yalnızca localhost dinlesin (`listen_addresses = 'localhost'`, varsayılan).
5. PATH'e `C:\Program Files\PostgreSQL\<sürüm>\bin` eklenir; `psql --version` ile doğrula.
6. Uygulama rolü ve veritabanı (süper kullanıcıyla değil): `CREATE ROLE akademi_app LOGIN PASSWORD '...'; CREATE DATABASE akademi_dev OWNER akademi_app;` + ayrı `akademi_test` veritabanı (otomatik testler için, her çalıştırmada sıfırlanır).
7. Saat dilimi ve dil: `timezone = 'Europe/Istanbul'` ama zamanlar UTC saklanır (`timestamptz`); karşılaştırma için `tr_TR` collation ihtiyacı data-architect ile netleşir (sıralama, büyük/küçük harf: I/İ sorunu).
8. Uzantılar: `pg_trgm`, `citext` veya `unaccent` (Türkçe arama için) gerekebilir; kurulum paketinde contrib hazır gelir.
9. `.env.local`: `DATABASE_URL=postgresql://akademi_app:<PAROLA>@localhost:5432/akademi_dev` (parola yer tutucu).
10. Doğrulama: `psql -U akademi_app -d akademi_dev -c "select version();"`; sonra göç aracı (Prisma/Drizzle) ile ilk şema; seed betiği sahte veri.
11. Windows güvenlik duvarı: 5432 için dış kuralı AÇMA. Yedek denemesi: `pg_dump -Fc` + `pg_restore` ile yerelde bir kez dene.
12. Riskler: Windows yol/satır sonu (CRLF) farkları; prod Linux olduğu için büyük/küçük harf duyarlı dosya adları ve `bash` betikleri CI'da Linux üzerinde de test edilmeli. Gerekirse WSL2 sonraki seçenek, şimdilik gerekmiyor.

## 9. Capacitor mağaza paketi için gerekenler (Sürüm 1.1; hesaplar şimdiden başlatılmalı)
- Hesaplar: Apple Developer Program (yıllık ücret; kurumsal hesap D-U-N-S numarası ve doğrulama gerektirir, haftalar sürebilir), Google Play Console (tek seferlik ücret; yeni kişisel hesaplarda kapalı test koşulu olabilir, kurumsal hesap tercih) [DOĞRULA güncel kurallar]. Hesap sahibi akademi tüzel kişiliği olmalı; kişisel hesaba bağlı kalmasın.
- Derleme: iOS derlemesi macOS + Xcode ister; Windows'ta yapılamaz. Çözüm: bulut derleme (macOS CI koşucusu, Ionic Appflow, Codemagic, GitHub Actions macOS) veya kiralık Mac. Android derlemesi Windows'ta Android Studio ile veya CI'da yapılabilir.
- İmzalama: Android keystore (kaybolursa güncelleme yayınlanamaz; Play App Signing kullan, yükleme anahtarını güvenli yedekle), iOS sertifika ve provisioning profili; hepsi sır deposunda.
- Servisler: Push için FCM (Android) ve APNs anahtarı (iOS); veri Google/Apple üzerinden geçtiği için KVKK aydınlatmasına yazılmalı [DOĞRULA]. Mesajda kişisel veri taşıma, "yeni bildirim var" + derin bağlantı yeterli.
- Derin bağlantı: kalıcı alan adı, AASA ve assetlinks dosyaları, `capacitor.config` içinde sabit `appId` (ör. reverse-domain; alan adı belli olunca).
- Mağaza metinleri: gizlilik politikası URL'si, hesap silme yolu (iki mağaza da şart koşar), destek URL'si, ekran görüntüleri, veri güvenliği formu, yaş derecelendirme, demo hesap (inceleme için ayrı, sahte veri), 13 yaş altı politikası.
- Mağaza reddi riski: yalnız web sarmalayıcı sayılmaması için gerçek eklentiler (push, biyometrik, kamera, takvim) ve çevrimdışı önbellek. Canlı ders ücreti iyzico ile alındığı için uygulama içi satın alma kuralı dışı; ancak ilk incelemede açıklama notu eklenir [DOĞRULA].
- Sürümleme: web ve mobil sürüm numarası ayrı, API en az iki mobil sürümü geriye uyumlu destekler; mağaza onay süresi (günler) nedeniyle kritik sunucu değişiklikleri mobil güncelleme beklemez.
- OTA: Capacitor web paketini mağaza dışı güncelleme (Live Update) kuralları mağaza politikalarına uygun kullanılmalı; ilk aşamada kullanma.

## 10. Riskler ve azaltma
| Risk | Etki | Azaltma |
|---|---|---|
| Tek VPS = tek hata noktası | Ders günü kesinti | Dış izleme, snapshot, belgeli kurtarma (RTO hedefi), pilotta kabul edilen risk olarak yaz |
| Yedek var ama geri yüklenemiyor | Veri kaybı, para/hak kaybı | Aylık otomatik geri yükleme testi, üç aylık tatbikat |
| Sır sızıntısı (iyzico/WhatsApp) | Mali ve itibar | .env disiplini, gitleaks, rotasyon, sandbox/prod ayrımı |
| Yurt dışı hizmetlerin KVKK etkisi (Sentry SaaS, CDN, push, DNS vekili) | Hukuki | Self-host tercih, veri minimizasyonu, hukuk görüşü [DOĞRULA] |
| Alan adı ve marka belirsizliği | Derin bağlantı/push yeniden yapılır | Alan adını mağaza işine başlamadan sabitle |
| iOS derleme ortamı yok | 1.1 gecikir | Bulut Mac CI'ı şimdiden planla |
| Dış onay süreleri (iyzico, Meta, Apple/Google D-U-N-S) | Kodlamayı bekletir | PLAN Bölüm 16 işlerini şimdi başlat; sunucu onayı bekletmesin |
| Webhook'un VPS çökerken kaybolması | Ödeme yapıldı, hak yok | iyzico yeniden dener + uzlaştırma (reconciliation) işi; idempotent işleme (backend ile) |
| Windows ve Linux farkı | "Bende çalışıyordu" | CI Linux'ta, aynı Node ve PostgreSQL ana sürümü sabitlenir |
| Tek geliştirme ortağı | Süreklilik | README, runbook, kurulum betiği, sıfırdan kurulum tatbikatı |
| Ölçek ve bütçe [AÇIK] | Yanlış boyutlama | Küçük başla, ölçerek büyüt; RPO/RTO bütçeyle birlikte onayla |

## 11. Diğer rollerden beklentiler ve Tur 2 soruları
- backend-developer: webhook ve kuyruk görevleri idempotent; `/healthz` ve `/readyz`; yapılandırma yalnızca ortam değişkeninden; worker graceful shutdown.
- data-architect: `timestamptz`/UTC, collation kararı, hak defteri yalnızca ekleme (yedek ve denetim kolaylığı), saklama/silme süreleri (yedeklerde silinen kişinin verisi için yedek saklama süresi KVKK ile uyumlu olmalı).
- qa-security-engineer: ortak gözden geçirme maddeleri: SSH/ağ sertleştirme, yedek şifreleme, sır taraması, dekont dosyası erişim denetimi (imzalı, süreli bağlantı, web kökü dışında), yetkisiz erişim testlerinin CI'a bağlanması.
- Lider/kullanıcıdan onay gereken (ben yapmadan önce): VPS sağlayıcı ve plan seçimi (ücretli), alan adı alımı, Apple/Google hesapları, Sentry/izleme SaaS kullanımı, yedek depolama sözleşmesi.
- Açık sorular: beklenen eşzamanlı kullanıcı sayısı? Hedef pilot tarihi? Kaynak kod deposu nerede (GitHub, yerli)? PostgreSQL prod'da konteyner mi doğrudan kurulum mu (ekip tercihi)? RPO/RTO kabulü?
