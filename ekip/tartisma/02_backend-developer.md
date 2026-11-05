# Tur 2: backend-developer itirazları ve yanıtları

Okunanlar: PROTOKOL, CLAUDE.md, 7 Tur 1 raporu. En önemli 8 itiraz/yanıt. Lider kararı alanları boş; lider doldurur. [KARAR] maddelerine dokunulmadı.

## İtiraz 1: Vite SPA ve ayrı API (frontend önerisi), Next.js api-sunucusu (benim Tur 1 önerim)
Kimden → Kime: backend-developer → frontend-developer, lider
- İtiraz edilen karar: Frontend raporu §2: React + Vite SPA; PLAN Bölüm 12 Next.js yalnız [ÖNERİ].
- Sorun ve gerekçe: Tur 1'de API'yi Next route handler'larıyla sunmayı yazmıştım. Frontend'in Capacitor statik paket gerekçesi doğru: `output: 'export'` ile route handler, middleware, Server Actions kalkar; `server.url` ile canlı siteyi sarmak mağaza reddi riskini artırır. Next'i yalnız API için tutmak ise gereksiz ağırlık (SSR kullanılmayacak). Benim tarafımdan Next'e bağımlılık yok; ayrı Node API (Fastify veya Hono) + worker, aynı pnpm monorepo, Zod şemaları `packages/shared`'da. Bağımlılık: yığın değişikliği CLAUDE.md'ye göre benim/frontend'in kararı değil.
- Kullanıcıya etkisi: Aynı arayüz kodu web, PWA ve Capacitor'da çalışır; telefon sürümü sonradan yeniden yazılmaz. Kullanıcıya görünür fark yok.
- Alternatif öneri: Vite SPA + Fastify API + worker; Nginx aynı alan adında `/api` yönlendirir (CORS ve çerez sorunu biter). PLAN'da Next gerçekten [KARAR] ise Next kalır ve istemci SPA gibi yazılır.
- Öncelik: Yüksek (Faz 0 iskeleti buna bağlı)
- Lider kararı: Kullanıcı onayı bekliyor (yığın değişikliği)

## İtiraz 2: Redis/BullMQ yerine pg-boss (data-architect, devops raporları Redis'i varsayıyor)
Kimden → Kime: backend-developer → devops-engineer, data-architect
- İtiraz edilen karar: PLAN Bölüm 12 Redis kuyruğu; devops Compose'a redis ekliyor.
- Sorun ve gerekçe: Redis Windows'ta yerel çalışmaz, ortamda Docker yok (devops §8, frontend risk 11). Ek bileşen = ek yedek, izleme, tek hata noktası. Outbox'ın değeri, olay ile kuyruk kaydının aynı PostgreSQL transaction'ında yazılması; pg-boss bunu tek bağımlılıkla verir. Pilot yükü (birkaç bin öğrenci) pg-boss için fazlasıyla yeterli.
- Kullanıcıya etkisi: Daha az altyapı, daha ucuz VPS, bildirim kaybı riski daha düşük.
- Alternatif öneri: pg-boss (`MesajKuyrugu` arayüzü arkasında), SSE için PG LISTEN/NOTIFY; ölçek aşılırsa BullMQ'ya geçiş. Redis yalnız rate-limit için gerekirse o zaman eklenir.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 3: Rol modeli, 4 ana tip + personel rolleri
Kimden → Kime: backend-developer → data-architect, product-architect
- İtiraz edilen karar: data-architect `rol` tablosunda 8 rol düz liste; product-architect C1 ile benim Tur 1 önerim aynı yönde.
- Sorun ve gerekçe: CLAUDE.md sabit kararı 4 rol. Veri modeli 8 düz rol tutarsa kod ve metin çelişir. `veli yalnız 18 yaş altı` kuralı ve kaynak sahipliği "hesap tipi" üzerinden işler, personel rolü izin kümesidir.
- Kullanıcıya etkisi: Arayüzde ve belgelerde "4 rol" doğru kalır; yönetimde personel şablonları (Finans, Planlama, Destek) görünür.
- Alternatif öneri: `kullanici.tip` değil, `kullanici_rol` çoktan çoğa (product-architect madde 15 çoklu rol ihtiyacı: yetişkin öğrenci + veli, öğretmen + veli) ve rol satırında `tur` = ana (yonetici/ogretmen/ogrenci/veli) veya personel_sablonu. İzin tablosu `rol_yetki`; kaynak sahipliği ayrı katman. Çoklu rolde istek başına "aktif rol" başlığı yok, kapsam birleşimi değil kesişimi istemez: her uç nokta tek bir politika fonksiyonundan geçer.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 4: Yalnız doğum yılı (data-architect), tam doğum tarihi (ben, product-architect, QA)
Kimden → Kime: backend-developer → data-architect (Kullanıcı onayı gerekebilir)
- İtiraz edilen karar: data-architect §2/§5: `dogum_yili` saklanır, tam tarih toplanmaz; PLAN "doğum yılı alınır".
- Sorun ve gerekçe: 13 ve 18 sınırı yıl bilgisiyle hesaplanamaz. Yanlış sınıflama iki yönde zarar verir: 18 olmuş öğrencinin velisi erişmeye devam eder (KVKK ihlali), 13 olmamış çocuk kendi adına randevu alır. "Muhafazakâr yıl hesabı" her sınırda manuel yönetim onayı üretir ve worker'ın 18. yaş görevi kesin tetiklenemez. Veri minimizasyonu amaca bağlı: yaş sınırı amaç, tarih bu amaca gerekli.
- Kullanıcıya etkisi: Kayıtta bir alan fazla (gün/ay); öğretmen ve destek doğum tarihini görmez, yalnız "yaş sınıfı" görür.
- Alternatif öneri: `dogum_tarihi date` tek kaynak, yalnız yönetim ve veli okuyabilir; diğer roller yalnız türetilmiş yaş sınıfını alır. Worker: 13. ve 18. yaş dönümünde otomatik görev (veli bağı kapat, yönetime uyarı).
- Öncelik: Kritik (yetki ve hukuk sınırını belirliyor)
- Lider kararı: Kullanıcı onayı bekliyor (PLAN metni değişiyor)

## İtiraz 5: Hak defteri tür kümesi ve iptalde "iade" yorumu
Kimden → Kime: backend-developer → product-architect, data-architect
- İtiraz edilen karar: product-architect §3.1 ayırma/serbest bırakma/tüketim türleri; §6 K1 (iptalde hak iadesi, para iadesi ayrı akış); data-architect §3 birim değeri `fiyat ÷ ders sayısı`.
- Sorun ve gerekçe: Rezerve + tüketim ayrımı defteri iki kat satıra çıkarır ve "ders tamamlandı" olayını finans bütünlüğüne bağlar. Daha sade: randevu alınınca `kullanildi` satırı yazılır (hak ayrılmış sayılır, bakiye hemen düşer); iptalde ters `iade` satırı; yoklama hak defterine dokunmaz, yalnız istisna düzeltmeler satır yazar. Aynı garanti (bir hak iki randevuda harcanmaz) tek UNIQUE ile sağlanır. Product'ın "ödenen tutar ÷ ders sayısı" önerisine katılırım; `birim_deger_anlik` ödenen tutardan hesaplanıp satırda kopyalanmalı.
- Kullanıcıya etkisi: Öğrenci iptal ekranında tek adım ("Hakkın iade edildi"), orijinal bitiş korunur; para iadesi ayrı finans talebi. İptal akışı sade kalır.
- Alternatif öneri: Tür kümesi: verildi, kullanildi, iade, telafi, aktarim, fark, duzeltme, suresi_doldu, acilis (CSV). Product-architect'in K1 yorumuna katılıyorum; ancak PLAN'daki "iade" ifadesi [KARAR] ise kullanıcı onayı şart.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (K1 ifadesi)

## İtiraz 6: RLS zorunlu kılınması, para tipi, ORM/migrasyon
Kimden → Kime: backend-developer → data-architect
- İtiraz edilen karar: data-architect §5/§7: tüm kişi tablolarında RLS (`SET LOCAL app.kullanici_id`), `numeric(12,2)` para, düz SQL migrasyon.
- Sorun ve gerekçe: (a) RLS her isteği transaction'a sarmayı ve bağlantı havuzunda oturum değişkenini yönetmeyi gerektirir; hata durumunda sessiz veri sızıntısı yerine boş sonuç döner, hata ayıklaması zorlaşır. Birincil savunma servis katmanındaki politika fonksiyonu; RLS ikinci halka olabilir ama MVP-A'ya dayatma. (b) Para: ben tamsayı kuruş (`bigint`) öneriyorum, float/ondalık yuvarlama hatası olmasın, iyzico string ondalık döner, sınırda çevrilir. `numeric` de kabul, ama ORM/JS tarafında asla `number` ondalığa çevrilmesin. (c) Düz SQL migrasyon + Kysely/pg tipli sorgu: katılıyorum, Prisma ile EXCLUDE/tetikleyici/RLS ifade edilemez. Ortak karar, data-architect `db/` sahibi, ben servisler.
- Kullanıcıya etkisi: Dolaylı: daha az hata, daha öngörülebilir performans.
- Alternatif öneri: RLS yalnız `veli_ogrenci`/`randevu`/`odeme` gibi en hassas tablolarda ve Faz 3'te; MVP-A'da servis politikası + yetkisiz erişim test matrisi. Para tek tip seçilir: `bigint kurus` önerim.
- Öncelik: Normal
- Lider kararı: (boş)

## İtiraz 7: Yeniden doğrulama web eşdeğeri, dört göz ilkesi, SMS 2FA
Kimden → Kime: backend-developer → product-architect, qa-security-engineer
- İtiraz edilen karar: MOBIL_PLAN biyometrik yeniden doğrulama (yalnız mobil); product §4 dört göz + eşik; product §2 C8 her girişte kod.
- Sorun ve gerekçe: Biyometri sunucuda kanıt değildir; sunucu "yakın zamanda yeniden doğrulandı" bayrağı ister. Bayrak her iki arayüzde aynı: web'de parola/TOTP, mobilde biyometri ardından cihaz anahtarı veya parola. Aksi halde mobil biyometri atlatılırsa sunucu açık kalır (QA §4). Dört göz: iade/hak düzeltmede `olusturan ≠ onaylayan` zorunlu, eşik üstü Süper yönetici; eşik ayarı. Her girişte WhatsApp/SMS kodu SIM kaçırma ve maliyet riski.
- Kullanıcıya etkisi: Hassas işlemde kısa bir doğrulama adımı (web ve mobilde aynı sonuç); sıradan girişte sürtünme azalır.
- Alternatif öneri: Yönetim: parola + TOTP. Diğer roller: parola; kod yalnız yeni cihaz, şifre sıfırlama ve hassas işlem. Yeniden doğrulama 5 dk geçerli sunucu bayrağı. Dört göz küçük akademi için eşik 0 (kapalı) ile gelir, ayar ile açılır.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 8: Oturum, SSE ve geri uyumluluk (frontend/devops sorularına yanıt; ortak karar önerisi)
Kimden → Kime: backend-developer → frontend-developer, devops-engineer
- İtiraz edilen karar: Frontend §6 "çerez mi belirteç mi"; devops `X-App-Version`, `/healthz`.
- Sorun ve gerekçe: Vite SPA ile web/PWA aynı alan adında HttpOnly+SameSite çerez kullanır (CSRF için çift gönderim belirteci). Capacitor paketli yüklemede çerez güvenilmez: kısa ömürlü erişim belirteci + yenileme belirteci, cihaz kaydıyla, Keychain/Keystore'da. İki mod aynı sunucu `oturum` tablosundan; cihaz listesi ve uzaktan çıkış tek. SSE olayı yalnız `{varlik, id}`; yetki ve veri API'den yeniden çekilir.
- Kullanıcıya etkisi: Telefon oturumu kapanma sorunu yaşamaz; uzaktan çıkış çalışır.
- Alternatif öneri: Başlık adı tek: `X-Istemci-Surum` (Tur 1'deki ad); devops `X-App-Version` yazdı, biri seçilir. `/healthz` (süreç) ve `/readyz` (DB+kuyruk) ile worker graceful shutdown kabul.
- Öncelik: Normal
- Lider kararı: (boş)

## Bana gelen itirazlara yanıt
- Devops "yapılandırma yalnız ortam değişkeninden, webhook ve işler idempotent, graceful shutdown": kabul, Tur 3'te sözleşmeye yazılır.
- QA "rol×uç nokta yetki matrisi makine okunur olsun": kabul; `izinler.ts` tek kaynak, test ve menü buradan üretilir.
- QA §5.4 süre dışı iptal: PLAN'a uyarım: süre dışı iptal API'de `IPTAL_SURESI_GECTI` ile reddedilir (randevu sürer); katılmazsa Katılmadı, yönetim istisnası ters satırla. Sınırda tam 6:00:00 geçerli sayılır, sunucu saati karar verir.
- QA §5.3 olay sırası: aynı kayıt üzerinde iptal ve min kontrolü satır kilidi altında seri; ikinci işlem durum makinesi nedeniyle 409/no-op.
- Product §3.3 ödeme beklerken yer tutma yok: kabul (MVP-A). MVP-A/B dilimlemesi ve min-otomatik iptalin Faz 3'e kayması: kabul; kuyruk iskeleti Faz 1'de kalır.
- Product §3.13 cayma hakkı/mesafeli satış: iade formülünü etkiler; hukuk netleşmeden `iade` hesabı tek fonksiyonda tutulur, değişimi kolay.
- Data-architect `odeme_olay` ham yük tablosu ve `idem_anahtari`: kabul, benim UNIQUE tasarımımla aynı; `saglayici_olay_id` UNIQUE yeterli, ikisi birleştirilsin.
