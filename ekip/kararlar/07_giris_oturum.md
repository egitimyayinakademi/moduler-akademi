# Giriş ve oturum

Tarih: 2026-11-05. Sahip: backend-developer + data-architect. Dayanak: PLAN 3, 5, 13, 15; karar 03/A-7; kullanıcı onayı 04/2.
Kod: `apps/api/src/oturum/`, `apps/api/src/depo/pg-oturum.ts`. Şema: `db/migrations/0007_oturum`, `0008_oturum_sertlestirme`. Sertleştirme: QA raporu 05 (B-02..B-06, B-08..B-17).

## API sözleşmesi
Tüm hatalar `{kod, parametreler}`. Gövdesiz POST'ta `Content-Type: application/json` göndermeyin (Fastify boş JSON'u 400 ile reddeder).

| Uç | İstek | Başarı | Hata |
|---|---|---|---|
| `POST /oturum/giris` | `{eposta, parola}` | 200 `{durum:"kod_gerekli", girisBileti}` | 400 `DOGRULAMA_HATASI` (biçimsiz e-posta dahil), 401 `GIRIS_BASARISIZ`, 429 (kod kilidinde `retryAfter` 24 saate kadar) |
| `POST /oturum/kod` | `{girisBileti, kod}` | 200 `{kullanici}` + çerez; `X-Istemci: mobil` ise çerez yerine `{kullanici, belirtec}` | 401 `KOD_GECERSIZ`, 403 `KOKEN_REDDEDILDI` (izinsiz kökenden mobil), 429 |
| `GET /oturum/ben` | | 200 `{kullanici}` | 401 `OTURUM_YOK` |
| `POST /oturum/cikis` | | 204, oturum iptal, çerez silinir | 401 `OTURUM_YOK` |
| `POST /oturum/yeniden-dogrula` | `{parola}` | 204 (5 dk geçerli, yalnız bu oturum) | 401 `GIRIS_BASARISIZ`, 401 `OTURUM_YOK`, 429 |

- `kullanici = {id, adSoyad, hesapTuru, roller[], izinler[]}`. Şemalar: `packages/shared/src/oturum.ts`.
- Eksik/aşırı uzun alan ve geçersiz e-posta biçimi (NUL/kontrol karakteri, iç boşluk, tek `@` ve noktalı alan adı yok): 400 `DOGRULAMA_HATASI`. Kenar boşluğu kırpılır, Türkçe harf serbest. Biçim hesaba bağlı olmadığı için numaralandırma vermez; sayaç artmaz.
- 429 `COK_FAZLA_DENEME`: `parametreler.retryAfter` (saniye) ve `Retry-After` başlığı.
- Çerezli durum değiştiren istekte `X-Istemci` zorunlu (değer serbest; web `web` gönderir): yoksa 403 `ISTEMCI_BASLIGI_GEREKLI`. `Origin` geldiyse `WEB_ORIGIN` listesinde olmalı: değilse 403 `KOKEN_REDDEDILDI`. Bearer istek muaf.
- `X-Istemci: mobil` ile `/oturum/kod`: `Origin` yoksa (yerel istemci) ya da `MOBIL_ORIGIN` listesindeyse geçer; `WEB_ORIGIN` listesindeki ve bilinmeyen köken 403 `KOKEN_REDDEDILDI` (kod denemesi harcamaz).
- Hassas rota: `config.yenidenDogrulama: true`; süresi geçmişse 403 `YENIDEN_DOGRULAMA_GEREKLI`.
- Rota yetki ayarları: `acik`, `oturumGerekli` (izin aramaz, 401 `OTURUM_YOK`), `izin` (401 `KIMLIK_GEREKLI` / 403 `YETKISIZ`); hiçbiri yoksa ret.

## Tasarım kararları
| Konu | Karar | Gerekçe |
|---|---|---|
| Belirteç | 256 bit opak; DB'de yalnız SHA-256 | Veri sızıntısı oturum vermez; anında iptal ve hesap pasifleştirme. JWT yok, `SESSION_SECRET` gerekmiyor |
| Parola | `node:crypto` scrypt N=2^16, r=8, p=2; biçim `scrypt$N$r$p$tuz$ozet`; NFKC; `timingSafeEqual` | Yerel bağımlılık yok; parametre özetle saklandığı için sonradan yükseltilebilir |
| Numaralandırma | Bilinmeyen e-posta, yanlış parola, pasif, parolasız ve rolsüz hesap aynı 401; hepsinde scrypt çalışır (sahte özet) | Neden yalnız denetim kaydında (`sonra.neden`) |
| Doğrulama kodu | 6 hane, 5 dk, tek kullanım, 5 deneme; yeni giriş önceki kodu geçersizler; deneme sayacı atomik UPDATE | Paralel deneme sınırı aşamaz |
| Kod özeti | HMAC-SHA256 (anahtar: düz bilet, ileti: kod) | Düz SHA-256 olsa 6 hane anında kırılırdı; bilet DB'de yok |
| Oturum süresi | Web 14 gün, mobil 30 gün; yönetim hesapları web 3, mobil 7 gün (kararlar/23); hareketsizlik süresi yok | Süreler `VARSAYILAN_OTURUM_AYARLARI` içinde |
| Sınırlar (15 dk sabit pencere) | Giriş hesap+IP 10, tam hesap 100, giriş IP 100, kod IP 100, yeniden doğrulama hesap 10. Sıra: IP, hesap+IP, tam hesap | Sayaç işlemden ÖNCE atomik artar; bilinmeyen e-posta da aynı sayılır. Hesap+IP'ye takılan deneme tam hesap sayacını artırmaz |
| Kod hatası sınırı (kayan 24 saat) | Hesap başına 20 yanlış kod. Sayım `dogrulama_kodu`dan (ayrı sayaç yok, hata kodun oluşma anına yazılır). Dolunca: açık biletin doğru kodu bile reddedilir; doğru parola 429, yanlış parola yine 401 | Parolayı bilen için üst sınır: pencere başına 20 deneme (önce günde 4800). Kilit yalnız parola doğruysa görünür: numaralandırma yok, parolayı bilmeyen kilit tetikleyemez. Başarılı giriş sayımı sıfırlamaz. Açık oturumlar düşmez; süre dolunca kendiliğinden açılır |
| Sayaç sıfırlama | Yalnız TAM girişte (kod sonrası), oturumla aynı işlemde: hesap ve bu hesap+IP sıfırlanır, `giris_ip` ve `kod_ip` bir azalır | Parolayı bilen kod üreterek sınırı sıfırlayamaz; okul NAT'ı başarılı girişlerle tükenmez, `kod_ip` net olarak yalnız başarısız denemeleri sayar |
| Oturum iptali | Tetikleyici (0008): durum `aktif` dışına geçince veya `silindi_at` dolunca; son geçerli rol bitince/silinince; rolsüz hesaba rol verilirken (süresi kendiliğinden dolan rol olaysızdır) tüm oturumlara `iptal_at` | Hesap ya da rol geri gelince çalınmış belirteç dirilmez. **Başka geçerli rolü kalan hesapta oturum sürer**: izinler zaten her istekte taze. Kod adımı hesap satırını kilitleyip durum/rolü kilit altında okur: yarışta iptali kaçıran oturum doğmaz |
| Tek geçerli kod | Kullanıcı başına `pg_advisory_xact_lock` | Paralel girişler sıraya girer, yarışı kaybeden 500 almaz (sonraki kazanır, önceki bilet ölür). Kısmi tekil indeks seçilmedi: geçersizleştirme `bitis_at` ile yapıldığı için indeks koşuluna süre yazılamaz |
| Tek işlem | Tam giriş, çıkış (iptal + denetim), yeniden doğrulama (işaret + sayaç + denetim) | Denetim yazılamazsa işlem geri alınır: 500, hak açılmaz, oturum kapanmaz |
| Silme yetkisi | `akademi_app`: `kimlik.kullanici` ve `kullanici_rol` üzerinde DELETE yok (grants) | Yumuşak silme `silindi_at`, rol kaldırma `bitis_at` |
| Yetki kaynağı | Gerçek oturumda izinler `kimlik.rol_izin`'den (`Kimlik.izinler`), rol süresi (`bitis_at`) dahil, her istekte taze | Matris ayarlanabilir (PLAN 3); `yetki.ts` matrisi tohumun kaynağı, test ikisini birebir karşılaştırır |
| `hesapTuru` | Çok rollü hesapta öncelik yönetici > öğretmen > veli > öğrenci; yalnız açılış paneli için | Yetki yine izinlerden |
| CSRF | SameSite=Lax + özel başlık + CORS izin listesi (`WEB_ORIGIN`) + sunucuda `Origin` karşılaştırması; Authorization varsa çerez yok sayılır | Ek bağımlılık ve belirteç deposu gerekmez; tarayıcının ön kontrolüne tek başına güvenilmez. Vekilli kurulumda tarayıcının gördüğü köken `WEB_ORIGIN`de olmalı (geliştirme varsayılanı 5173 ve 5175) |
| Mobil belirteç | `MOBIL_ORIGIN` ayrı liste; CORS alır ama kimlik bilgili CORS almaz, çerezli yazma yetkisi vermez | Giriş anındaki XSS web kökeninden 30 günlük okunabilir belirteç alamaz |
| Gerçek IP | Vekil listesi yoksa `X-Forwarded-For` yok sayılır. Üretimde boş `TRUST_PROXY` açılışı durdurur; bilinçli doğrudan yayın `TRUST_PROXY=yok` | Başlık sahteleyerek sınır atlatılamaz; unutulan ayar tüm kullanıcıları tek IP yapamaz |
| Ortam | Geliştirme davranışı (günlüğe kod, `.env.local`, Secure'siz çerez, HSTS'siz, localhost CORS) yalnız TAM `NODE_ENV=development` veya `test`. Tanımsız, `prod`, `staging`, büyük harf: üretim sayılır | Güvenli varsayılan. `.env.local` bu kararı veremez (karar dosya okunmadan verilir): `pnpm dev:api` ve `.claude/launch.json` `apps/api/scripts/gelistir.mjs` üzerinden açık verir; ortamda başka değer varsa ezmez. `pnpm start` değer vermez: güvenli tarafa düşer, sağlayıcı olmadan açılmaz |
| Geliştirme betiği | `gelistirme-kullanicilari.mjs`: hedef yalnız yerel sunucu; ad yalnız `akademi_dev`; `GELISTIRME_IZINLI_DB` yalnız gerçek ortamdan ve yalnız `_test`/`_test_qa` soneki; NODE_ENV tanımlıysa development/test | Doğrudan çalıştırıldığı için boş NODE_ENV kabul edilir; koruma sunucu ve ad denetimidir |
| Kod gönderimi | `KodGonderici` arayüzü; geliştirme uygulaması günlüğe yazar; development/test dışında hem oluşturucu hem `buildApp` reddeder | Gerçek SMS/WhatsApp MVP-B |
| Günlük maskesi | Sorgu ve başlık adlarında `belirtec`, `bilet`, `eposta` da gizlenir | Türkçe adlar İngilizce desene takılmıyordu |

## Denetim eylemleri
`oturum.giris_basarili`, `giris_basarisiz`, `kod_gonderildi`, `kod_hatasi` (`sonra.neden`: `kod_yarisi` paralel doğru kodu kaybeden, `hesap_durumu`), `kod_kilitlendi` (hesap kod hatası sınırına ulaştı), `cikis`, `yeniden_dogrulama_basarili`, `yeniden_dogrulama_basarisiz`, `sinir_asildi` (limit başına ilk aşımda; `sonra.kapsam`, hesap kapsamında `sonra.epostaOzet` ya da aktör; kod kilidinde `kapsam: kod_hata_hesap`). Parola, kod, bilet, belirteç yazılmaz; bilinmeyen e-posta yalnız özetle.

## Bilinen sınırlar ve açık işler
1. **Hesap kilitleme (azaltıldı, kapanmadı):** Yöntem: sayaç hesap+IP'ye ayrıldı (10), tam hesap kilidi 100'e çıktı. Tek IP artık kurbanı kilitleyemez. Kalan risk: (a) en az 10 farklı IP'si olan saldırgan 100 denemeyle hesabı 15 dakika kilitleyebilir ve tekrarlayabilir; (b) aynı NAT'ı paylaşan saldırgan ve kurban aynı hesap+IP sayacını paylaşır; (c) dağıtık parola denemesi üst sınırı hesap başına 15 dakikada 10'dan 100'e çıktı (günde 9600): parola politikası (PLAN 13, açık iş 6) henüz yok ve kod adımı ikinci engeldir. `oturum.sinir_asildi` hedef hesabı gösterir ama okuyan rol ve uyarı yok (açık iş 7). Pilotta izlenmeli.
2. **Telefonsuz hesap:** Kod gönderilecek telefon zorunlu kılınmadı (geliştirme göndericisi kullanmıyor). Gerçek sağlayıcıyla birlikte karar: telefonsuz hesap giriş yapamaz.
3. **Üretim açılışı:** Gerçek sağlayıcı olmadan API development/test dışında bilerek açılmaz (MVP-A pilotu öncesi çözülmeli). Bu nedenle üretim dalının `TRUST_PROXY` zorunluluğu şimdilik yalnız birim testle (`guvenilirVekilCoz`) ve statik olarak doğrulanır; gönderici denetimi önce çalışır.
4. **Mobil yeniden doğrulama:** Biyometri (03/A-7) henüz yok; mobil de parola kullanır.
5. **Temizlik işi:** Süresi geçmiş `oturum`, `dogrulama_kodu`, `giris_siniri` satırları birikir; `akademi_app` silemez, yönetim işi gerekir. IP/cihaz saklama süresi [DOĞRULA] (KVKK).
6. **Oturum listesi / uzaktan çıkış (PLAN 13):** Tablo hazır, uç yok. Parola değişimi/sıfırlama akışı da henüz yok.
7. **Katalogda bağsız izinler:** `veli.baglanti`, `denetim.oku` PLAN 3 matrisinde olmadığı için kimseye bağlı değil; ürün kararı gerekir.
8. **İki kaynak:** Rol matrisi değişirse `yetki.ts` ve yeni bir migrasyon birlikte güncellenir (test uyuşmazlığı yakalar).
9. **Kod kilidi bildirimi yok:** Bildirim sistemi olmadığı için hesap kilitlenince yönetime ve kullanıcıya bildirim GİTMEZ; yalnız denetim kaydı yazılır (`oturum.kod_kilitlendi`, `oturum.sinir_asildi`). Yönetimden erken açma ucu da yok: meşru kullanıcı en çok 24 saat bekler (açık oturumları düşmez). Parolası çalınmış hesapta bu kilit parola sahibini de dışarıda bırakır. Bildirim sistemi gelince eklenecek. Sayım `dogrulama_kodu`na dayandığı için temizlik işi (açık iş 5) bu tablodan 24 saatten yeni satır silmemeli.
10. **Kısmi rol kaldırmada oturum sürer:** Başka geçerli rolü olan hesapta oturum iptal edilmez; kaldırılan rolün izni bir sonraki istekte düşer. O rol sonra geri verilirse aynı oturum izni yeniden görür. Yönetici rolü kaldırılıp başka rol bırakılan hesaplar için oturum listesi/uzaktan çıkış (açık iş 6) gelince gözden geçirilmeli.
11. **IP ve e-posta özeti HMAC değil (KVKK görüşü bekliyor):** `giris_siniri` ve denetimdeki `epostaOzet` tuzsuz SHA-256; IPv4 uzayı ve bilinen e-posta listeleri denenebilir, anonimleştirme sayılmamalı. Anahtarlı HMAC önerisi [DOĞRULA: KVKK] görüşü gelene kadar uygulanmadı.
12. **Grants:** B-14 `db/grants/akademi_app.sql` içindedir, migrasyonda değil: 0008'den sonra grants her veritabanında yeniden çalıştırılmalı.
