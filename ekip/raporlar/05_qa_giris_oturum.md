# QA ve güvenlik raporu: giriş ve oturum

Tarih: 2026-11-05. Dal: `faz-0-temel` (commit edilmemiş değişiklikler). Yazan: qa-security-engineer. Başka ajanların "geçti" iddiaları kullanılmadı; kod okundu, saldırılar çalışan API'ye karşı denendi.

## Karar

**Geliştirme ortamında kullanılabilir; pilot/üretim için "bitti" onayı VERİLMEDİ.** Kritik bulgu yok. Oturum, bilet, kod, CSRF, CORS ve yetki çekirdeği saldırılara dayandı. Pilot öncesi kapatılması gerekenler: B-03 (NODE_ENV güvensiz varsayılanı), B-01 (ürün kararı), B-15 (TRUST_PROXY), B-04, B-06, B-02, B-05.

## Ne çalıştırıldı

- Komut: `node --test --test-reporter=tap "tests/guvenlik/*.test.mjs"`. Node 24.18.1, PostgreSQL 18, Windows 11. Veritabanı yalnız `akademi_test_qa` (`node tests/pg/sifirla.mjs` ile sıfırdan kuruldu). `akademi_dev` ve `akademi_test`e bağlanılmadı.
- API iki biçimde başlatıldı, port 3199, her ikisi de testin kendi süreci ve test sonunda kapatıldı:
  - Gerçek `apps/api/src/server.ts`: 01, 02, 03 (büyük bölüm), 04, 05, 08.
  - `tests/guvenlik/qa-sunucu.ts`: gerçek `buildApp` ve depolar + izinli test rotaları, `TRUST_PROXY`, üretim dalı: 03 (kalan), 06, 07, 08 (Secure/HSTS).
- tsx, `cli.mjs` yerine `dist/loader.mjs` ile yüklendi: ara süreç olmadığı için kill gerçekten API'yi kapatır.
- Mevcut vitest paketleri (`apps/api/test`) ÇALIŞTIRILMADI: `akademi_test`e bağlanırlar, bu görevde yasak.

## Gerçek sonuçlar

Üç tam çalıştırma yapıldı; son durum için Ek A:

| Çalıştırma | Test | Geçen | Başarısız | Todo |
|---|---|---|---|---|
| 1 | 139 | 111 | 0 | 28 (27 başarısız, 1 geçen: B-17) |
| 2 (B-17 todo'dan çıkarılmıştı) | 139 | 111 | **1 (B-17: 2 geçerli kod)** | 27 |
| 3 (B-17 yeniden todo) | 139 | 111 | 0 | 28 (27 başarısız, 1 geçen: B-17) |

Çalıştırma 2'deki başarısızlık yarış durumunun gerçek olduğunu gösterdi; B-17 aralıklı bir bulgudur (ayrı 25 turluk döngü dahil 28 turda 1 kez).

**Numaralandırma zamanlaması** (30 örnek/grup, sıralı, yerel, ortanca ms; bilinmeyen/bilinen-yanlış/pasif/parolasız):

| Çalıştırma | Bilinmeyen | Bilinen, yanlış parola | Pasif | Parolasız | Bilinen-bilinmeyen farkı |
|---|---|---|---|---|---|
| 1 | 424.1 | 423.7 | 419.6 | 401.6 | %0.1 |
| 2 | 425.3 | 429.0 | 412.2 | 418.2 | %0.9 |
| 3 | 423.3 | 427.7 | 414.4 | 422.6 | %1.0 |

Eşik %15. Ayrımcı bir sinyal görülmedi. Parolasız grup 1. çalıştırmada %5 düşük; eşik altında, sonraki çalıştırmalarda tekrarlamadı.

## Bulgular (önem sırasıyla)

Her bulgu testi güvenli davranışı ister ve `todo` işaretlidir: şu an başarısız olur, paketi kırmaz. Düzeltme gelince `todo` kaldırılır.

### Yüksek

**B-03. NODE_ENV güvensiz tarafa düşüyor (fail-open).**
- Yer: `apps/api/src/oturum/kod-gonderici.ts:18-20,37-39`, `apps/api/src/server.ts:8,12,14`, `apps/api/package.json:8` (`start`).
- Yalnız tam `production` eşleşir. Tanımsız, `prod`, `staging`, `productıon` değerlerinde API AÇILIR: kod günlüğe düz yazılır, çerez `Secure` olmaz, HSTS kapalı kalır, `.env.local` okunur, CORS varsayılanı localhost olur. `pnpm start` NODE_ENV vermez. Gerçek sağlayıcı olmadan `production` hiç açılmadığı için (karar 07, açık iş 3), pilotu açmak isteyen birinin değişkeni kaldırması da kolay bir tuzak.
- Yeniden üretme: DATABASE_URL ve PORT verip NODE_ENV'siz `server.ts` başlatın; `/saglik` 200 döner, giriş sonrası kod çıktıda görünür.
- Kanıt: `tests/guvenlik/08_uretim_betik.test.mjs` "BULGU: NODE_ENV tanimsizken…", `NODE_ENV="prod|staging|productıon"`.
- Öneri: Tersine çevirin: geliştirme göndericisi yalnız açık `NODE_ENV=development` (veya `test`) ile çalışsın; diğer her değerde açılmasın. `.env.example` zaten `development` tanımlıyor, `.env.local`e eklenmeli. Etki sınırı: operatör hatası gerektirir, geliştirme ortamında bugün zarar yok; pilot öncesi kapı.

**B-01. Ürün: izin eşlemesi PLAN ile uyumsuz veya kararsız (lider/[KARAR]).** Güvenlik açığı değil (varsayılan ret çalışıyor); MVP-A işlevi tıkanıyor. Ayrıntı: "Ürün gözden geçirmesi".
- `denetim.oku` ve `veli.baglanti` hiçbir role bağlı değil (`db/migrations/0007_oturum.up.sql:9`): Süper yönetici dahil kimse denetim kaydını okuyamaz, veli bağı kuramaz.
- "Personel ve Ayarlar" tek izinle (`apps/web/src/app/navigasyon.ts:46`, `ayar.goruntule`).
- Kanıt: `06_yetki_yeniden_dogrulama.test.mjs` "BULGU: super yonetici…", "BULGU: yonetim veli-ogrenci…"; `10_web_ve_menu.test.mjs` "BULGU: Personel ve Ayarlar…".

### Orta

**B-15. Üretimde boş TRUST_PROXY sessizce kabul ediliyor.**
- Yer: `apps/api/src/server.ts:25`. Nginx arkasında bütün kullanıcılar `127.0.0.1` olur: tek saldırgan 100 denemeyle 15 dakika tüm platformun girişini 429'a düşürür; denetimdeki IP de anlamsızlaşır. `X-Forwarded-For` boşken yok sayılması doğru (sahtecilik testleri geçti), sorun zorunlu kılınmaması.
- Kanıt: `03_sinirlar.test.mjs` "BULGU: uretim acilisi TRUST_PROXY…" (statik). Paylaşılan sayaç davranışı "XFF sahteciligi IP sinirini atlatamaz" testinde gerçek olarak görüldü. Gerçek nginx ile denenmedi.
- Öneri: Üretimde boşsa açılışta hata verin; bilinçli doğrudan yayın için açık bir değer isteyin (`TRUST_PROXY=yok`).

**B-04. Başarılı girişler kod_ip bütçesini tüketiyor (okul NAT'ı).**
- Yer: `apps/api/src/oturum/servis.ts:123,152`. Karar 07 "okul NAT'ı başarılı girişlerle tükenmez" diyor; bu yalnız `giris_ip` için doğru, `kod_ip` hiç azalmaz. 15 dakikada 100 kod denemesinden (başarılılar dahil) sonra aynı IP'deki herkes kod adımında 429 alır. Sınıfça aynı anda giriş tipik senaryo.
- Yeniden üretme: bir tam giriş yapın, `giris_siniri` kod_ip sayacı 1 kalır (giris_ip 0).
- Kanıt: `03_sinirlar.test.mjs` iki B-04 testi. İkincisi sayacı 100'e doğrudan kurar (100 gerçek giriş pahalı); artıp azalmadığını birincisi gerçek akışla kanıtlar.
- Öneri: Başarıda `kod_ip` de azaltılsın ya da sınır yalnız başarısız kod denemesini saysın.

**B-06. Hesap kilitleme kötüye kullanımı (karar 07, bilinen sınır 1).**
- Yer: `apps/api/src/oturum/servis.ts:95`. E-postayı bilen, başka IP'den 10 yanlış parola ile gerçek kullanıcıyı 15 dakika dışarıda bırakır, pencere bitince tekrarlar. Tek IP bütçesi 100/10 = 15 dakikada 10 hesap (test edildi); çok IP ile sınırsız. Açık oturumlar düşmez (test edildi). Önem, sınırın bilinçli olması nedeniyle Orta.
- Kanıt: `03_sinirlar.test.mjs` "BULGU: baska IPdeki saldirgan…".
- Öneri: Hesap sayacını hesap+IP'ye ayırın, tam hesap kilidini daha yüksek eşiğe koyun; sinyal için B-12.

**B-02. Pasiften dönen hesabın ve rolsüz kalan hesabın eski oturumları diriliyor.**
- Yer: `apps/api/src/depo/pg-oturum.ts:62-63`, `apps/api/src/oturum/servis.ts:163`. Pasif/kilitli/silinmiş ve rolsüz kullanıcının oturumu anında düşer (test edildi) ama `iptal_at` yazılmaz. `durum` yeniden `aktif` olunca veya rol geri verilince çalınmış belirteç 14/30 güne kadar yeniden geçerli olur. Yönetim akışı henüz yok; akış yazılırken kapatılmazsa kalıcı olur.
- Kanıt: `06_yetki_yeniden_dogrulama.test.mjs` iki B-02 testi.
- Öneri: Pasifleştirme/rol kaldırma akışı aynı işlemde oturumları iptal etsin; ek kilit olarak `kimlik.kullanici` üzerinde durum geçişi tetikleyicisi.

**B-05. Parolayı bilen için kümülatif kod sınırı yok.**
- Yer: `apps/api/src/oturum/servis.ts:33-34,124`. 5 deneme ve 10 giriş sınırları doğru çalışıyor ve "yeni kod isteyerek sıfırlama" hilesini engelliyor (test edildi). Ancak pencere bitince sayaç sıfırdan: 15 dakikada 50 deneme, günde 4800, 30 günde yaklaşık %13 ele geçirme (`1-(1-1e-6)^144000`, hesap). Her giriş kurbana SMS demektir: hesap başına günde 960 ileti maliyeti, ama kurban için de görünür bir işaret.
- Kanıt: `02_bilet_kod.test.mjs` "BULGU: parolayi bilen saldirgan…".
- Öneri: Hesap başına kayan kod hatası sayacı (örn. 24 saatte 20 hata: geçici kilit + yönetime bildirim).

**B-07. Web, sunucu hata kodlarının bir kısmını tanımıyor.**
- `apps/web/src/shared/api.ts:63` yalnız `OTURUM_YOK`'u dinler; `apps/api/src/yetki.ts:44` izinli rotalarda süresi biten oturuma `KIMLIK_GEREKLI` döner. Gerçek veri uçları `izin` kullanacağı için kullanıcı kabukta kalır, girişe dönmez.
- `apps/web/src/shared/hata.ts:12` şablonu `YETKI_YOK`, sunucu `YETKISIZ` döner (`packages/shared/src/hata.ts:11`). `YETKISIZ`, `KIMLIK_GEREKLI`, `ISTEMCI_BASLIGI_GEREKLI` ekranda "Beklenmeyen bir sorun" olur. Bu üç kodun testi aynı `todo` açıklamasını taşır; asıl uyuşmazlık `YETKISIZ`dedir, diğer ikisinde sorun şablon eksikliğidir.
- Kanıt: `10_web_ve_menu.test.mjs` dört B-07 testi (`api.ts` ve `hata.ts` tsx ile gerçekten çalıştırıldı).
- Öneri: `KIMLIK_GEREKLI` da oturum sonu sayılsın; şablon anahtarları `packages/shared` listesiyle hizalansın, liste karşılaştırma testi eklensin.

### Düşük

| No | Bulgu | Yer | Kanıt testi | Öneri |
|---|---|---|---|---|
| B-08 | İstemci türü beyana dayalı: web kökeninden `X-Istemci: mobil` ile kod adımı JS'in okuyabildiği 30 günlük belirteç döndürür. Giriş anındaki XSS, HttpOnly korumasını aşar. Cookie oturumu belirtece DÖNÜŞTÜRÜLEMEZ (test edildi) | `apps/api/src/oturum/rotalar.ts:21-23` | `01` "BULGU: tarayici koken…" | İzinli web `Origin`'iyle gelen istekte `mobil`i reddedin; Capacitor kökenlerini ayrı listeleyin |
| B-09 | E-postadaki NUL baytı 500 üretir, denetim yazılmaz. Günlük ve gövdede e-posta/parola yok (test edildi). Sayaç yine artar | `packages/shared/src/oturum.ts:6`, `apps/api/src/depo/pg-kullanici.ts:23` | `07` "BULGU: e-postadaki NUL…" | Şemada NUL reddi veya `z.email` benzeri biçim denetimi: 400 |
| B-10 | CSRF koruması tarayıcının ön kontrolüne dayanır; izinsiz `Origin` + `X-Istemci` + çerez sunucuda işlenir. Tarayıcı bu isteği göndermez (ön kontrol izni yok, test edildi); savunma derinliği eksiği | `apps/api/src/oturum/cerez.ts:43-49` | `05` "BULGU: sunucu izinsiz Origin…" | Çerezli yazmada `Origin` varsa izin listesiyle karşılaştırın |
| B-11 | Günlük maskesi Türkçe adları kapsamıyor: `?belirtec=`, `?girisBileti=`, `?eposta=`, `X-Giris-Bileti`, `X-Belirtec` düz yazılır. Bugünkü istemciler bunları göndermiyor; asıl akışta sızıntı yok (test edildi) | `apps/api/src/guvenlik.ts:10-11` | `07` iki B-11 testi | Desene `belirtec`, `bilet`, `eposta` ekleyin |
| B-12 | `oturum.sinir_asildi` kaydında hedef hesap yok (aktör/nesne boş, yalnız kapsam): kilitleme saldırısı izlenemez | `apps/api/src/oturum/servis.ts:87` | `07` "BULGU: sinir_asildi…" | Hesap kapsamında aktör id ya da e-posta özeti yazın |
| B-13 | Geliştirme betiği yalnız NODE_ENV'e güvenmiyor (DB adı da denetleniyor, test edildi), ama `GELISTIRME_IZINLI_DB` (ortam veya `.env.local`) ad korumasını kaldırır, host denetimi yok. Üretim adı ile koruma geçilir (var olmayan DB ile denendi, veriye dokunulmadı) | `scripts/gelistirme-kullanicilari.mjs:42-43` | `08` "BULGU: GELISTIRME_IZINLI_DB…" | Override yalnız `_test`/`_test_qa` soneki kabul etsin; host yalnız localhost; `.env.local`den okunmasın |
| B-14 | Genel `kimlik` GRANT'i `kimlik.kullanici` ve `kullanici_rol` üzerinde DELETE bırakıyor; yumuşak silme politikasıyla gereksiz. Oturum/kod tablolarında gereksiz yetki BULUNMADI | `db/grants/akademi_app.sql:5` | `09` "BULGU: yumusak silme…" | Bu tablolarda DELETE'i geri alın (rol kaldırma `bitis_at` ile olur; B-02 ile birlikte) |
| B-16 | Denetim yazılamazsa yeniden doğrulama 500 döner ama hak açık kalır: hassas işlem denetimsiz yapılabilir. Tam giriş ise atomik (test edildi). Denetim INSERT yetkisi geçici alınarak kanıtlandı | `apps/api/src/oturum/servis.ts:188-190` | `07` "BULGU: denetim yazilamazsa…" | İşaretleme ve denetim tek işlemde |
| B-17 | Paralel girişte iki geçerli kod oluşabilir (28 turda 1 kez, 2 açık kod görüldü). `kodOlustur` UPDATE+INSERT, kısmi tekil indeks yok. "Tek geçerli kod" değişmezini bozar; bütçe yine 10 giriş ile sınırlı | `apps/api/src/depo/pg-oturum.ts:11-19` | `02` "BULGU: esszamanli girislerde…" (ARALIKLI: todo geçebilir) | Kullanıcı başına advisory lock ya da kısmi tekil indeks |

**Kod okumasıyla görülen, testi yazılmayanlar (Düşük):**
- `apps/api/src/oturum/servis.ts:176-177`: çıkışta iptal ve denetim tek işlemde değil.
- `apps/api/src/oturum/servis.ts:139`: paralel doğru kodda `kodTuket`'i kaybeden istek denetim yazmaz (`kod_hatasi` eksik kalabilir).
- `apps/api/src/oturum/servis.ts:85,106`: IP ve e-posta tuzsuz SHA-256 ile tutuluyor. IPv4 uzayı ve bilinen e-posta listeleri kolay denenir; bu yüzden 0007'deki "düz yazılmaz" KVKK açısından anonimleştirme sayılmamalı. Anahtarlı HMAC önerilir [DOĞRULA: KVKK].
- `apps/api/src/oturum/cerez.ts:33-35`: `oturum.istemci` zorlanmıyor; web belirteci Bearer olarak da geçerli (belirteci zaten bilen için ek yetki vermez).
- `apps/api/src/depo/pg-kullanici.ts:6`: NFKC yok; tam genişlik harfli e-posta hesaba ulaşmıyor, sorun değil (test edildi).

## Saldırıya dayananlar (test geçti)

- **Oturum:** Sabitlenen çerez kabul edilmez, geçerli saldırgan çerezi kurbana bağlanmaz; çıkış sonrası çerez ve Bearer 401; `belirtec_ozet` belirteç yerine geçmez; süresi geçen oturum 401.
- **Bilet ve kod:** Başka hesabın kodu, süresi geçen bilet, ikinci kullanım reddedildi; 5 yanlıştan sonra doğru kod reddedildi, 4+doğru geçti; 30 paralel yanlışta sayaç tam 5; 12 paralel doğruda tam 1 oturum; yeni kod eski bileti öldürür; 11. giriş 429.
- **429:** `X-Forwarded-For`, `X-Real-IP`, `True-Client-IP` sahteciliği etkisiz; büyük harf, boşluk, NBSP, Kelvin işareti, NFD varyantları tek sayaç; 30 paralelde tam 10 işlendi; `TRUST_PROXY=loopback` en sağdaki güvenilmeyen IP'yi alır; `TRUST_PROXY=true` açılışı reddeder.
- **Numaralandırma:** Bilinmeyen, yanlış parola, pasif, kilitli, davet bekleyen, parolasız, rolsüz, rol süresi biten, silinmiş hesapta aynı durum, gövde, başlık kümesi; kod üretilmez; 429 da ayırt ettirmez.
- **CSRF ve CORS:** X-Istemci yok/boş/boşluk 403; sahte Bearer çerezi yetkili kılmaz, bozuk Authorization muafiyet vermez; text/plain, form, multipart ile giriş olmaz (login CSRF); GET ile durum değişmez; `null` dahil 9 izinsiz köken yansıtılmaz, ön kontrol izni yok.
- **Yetki:** Öğrenci, veli, öğretmen, planlama finans rotasına 403 ve izin adı sızmaz; öğrenci kendi izinli rotasına 200, öğretmen/veli 403; rol iptali, ekleme, pasif, kilitli, silinmiş anında yansır. `kimlik.rol_izin`, PLAN.md tablosundan bağımsız türetilen beklentiyle birebir aynı.
- **Yeniden doğrulama:** Yalnız o oturum; başka web/mobil oturuma geçmez; 4 dk 50 sn geçerli, 5 dk 1 sn 403; izni atlatmaz; yeni girişe taşınmaz.
- **Sızıntı:** Hata gövdeleri yalnız `{kod, parametreler}`; SQL hatası 500 genel gövde. Tüm akış günlüğünde parola, bilet, belirteç, özet, e-posta yok; kod yalnız `gelistirmeKodu` satırında.
- **Denetim:** 7 eylem doğru sırada, ip/cihaz/istek_id dolu, gizli değer yok; bilinmeyen e-posta yalnız özet; sınır aşımı limit başına bir kez; uygulama rolü güncelleyemez/silemez.
- **Üretim:** `production` (büyük/küçük harf/boşluk) ile açılmaz, `.env.local` okuma çağrısı yok (izleyiciyle kanıtlandı, geliştirmede çağrıldığı da kanıtlandı), çıktıda adres yok; üretim dalında Secure ve HSTS var.
- **DB:** Oturum, kod, sınır tablolarında DELETE/TRUNCATE yok; UPDATE tam beklenen kolonlarda; özet/kullanıcı/bitiş değiştirilemez; katalog yazılamaz; nesne oluşturulamaz.
- **Web (kod okuma + statik test):** Üretim kodunda depolama yalnız tema için, `console.*` yok, `document.cookie` yok; form alanlarında `name`/`action` yok, JS hatasında bile adrese düşmez; bilet `useRef`, parola adım geçince silinir; `?next=` tarzı yönlendirme yok; `.env.local` git'te izlenmiyor.

## Ürün gözden geçirmesi: menü izinleri ve PLAN Bölüm 3

Karar lidere/kullanıcıya aittir ([KARAR]); PLAN değiştirilmedi. Öneriler bağlayıcı değil.

| Konu | Şu an | PLAN | Değerlendirme |
|---|---|---|---|
| Öğretmenler (`navigasyon.ts:44`) | `ogrenci.goruntule`: 5 personel rolü de görür | Bölüm 3'te satır yok; Bölüm 9'da ayrı kalem | Eşleme kanıtsız. Öğretmen bilgisi öğrenci izniyle açılmış. Öneri: `ogretmen.goruntule` ya da açık karar; Planlama işi için gerekli, Finans ve Destek için sorgulanmalı |
| Veliler (`navigasyon.ts:44`) | `ogrenci.goruntule`: 5 rol | Satır yok | Veli iletişim verisi (KVKK). Yakın anlamlı ama kararsız. Satır 73 "destek yalnız yaş sınıfını görür" der: alan düzeyi filtre sunucuda gerekecek |
| Raporlar (`navigasyon.ts:45`) | `finans.goruntule`: Süper, Yönetici, Finans, Destek; Planlama görmez | Satır yok; temel raporlar "günlük ders, tahsilat, bekleyen ödeme" (satır 43) | Günlük ders raporu finans dışı: Planlama'nın görmemesi, Destek'in tahsilatı görmesi yan etki. Öneri: `rapor.*` ya da rapor başına alan izni |
| Personel ve Ayarlar (`navigasyon.ts:46`) | `ayar.goruntule`: Süper, Yönetici | Personel satırında Yönetici **yok**; Bölüm 9 iki ayrı kalem | **Uyumsuz.** Sunucu `personel.*` ile korursa açık olmaz ama menü yanlış. Öneri: iki kalem, Personel `personel.goruntule` |
| `denetim.oku` | Kimseye bağlı değil | MVP-A kapsamında denetim kaydı (satır 30, 35, 162); okuyucu tanımsız | Süper yönetici "tam" ve "sahip" olmasına rağmen okuyamaz. **Karar gerekir.** Öneri: en az Süper yönetici |
| `veli.baglanti` | Kimseye bağlı değil | Satır 116 "ikinci veliyi yönetim ekler"; satır 73 kayıtta veli zorunlu; pilotta yönetim yapar (satır 30) | MVP-A kaydı bu izin olmadan tamamlanamaz. **Karar gerekir.** Öneri: Süper yönetici + Yönetici; Destek'e (öğrenci düzenle) verilip verilmeyeceği sorulsun |

Ayrıca: "Kurslar ve Branşlar" (PLAN satır 133) menüde ve matriste yok. PLAN 13'ün parola politikası, oturum listesi ve uzaktan çıkışı henüz yok (karar 07, açık iş 6); hareketsizlik süresi olmaması yönetim hesapları için pilot öncesi yeniden değerlendirilmeli.

## Doğrulanamayanlar (denenmedi)

- **Gerçek tarayıcı:** CORS ve CSRF başlık düzeyinde sınandı; tarayıcıda çalıştırılmadı. Web çalıştırılmadı (kod okuma; `api.ts`, `hata.ts`, `navigasyon.ts` tsx ile).
- **Gerçek nginx/TLS:** `TRUST_PROXY` soket düzeyinde loopback ile denendi. Secure, HSTS uygulama seçeneğiyle görüldü, TLS arkasında değil.
- **Gerçek SMS/WhatsApp:** Sağlayıcı yok.
- **Kaynak sahipliği:** Veli yalnız kendi çocuğu, öğrenci yalnız kendi kaydı (PLAN 14) sınanamadı: bu yetkileri kullanan gerçek veri ucu henüz yok. İzin kancası sınandı, sahiplik değil.
- **Yük/DoS:** Paralel scrypt bellek tüketimi ölçülmedi (kod okumasına göre libuv havuzu eşzamanlılığı sınırlıyor).
- **Zamanlama:** Yalnız yerel döngü, sıralı, 30 örnek. Ağ üzerinden ve yük altında ölçülmedi.
- **Mobil paket:** Capacitor, belirteç depolaması, biyometri yok.
- **Mevcut vitest paketleri:** Bu görevde çalıştırılmadı (yukarıda).

## Dosyalar

`tests/guvenlik/`: `yardimci.mjs`, `qa-sunucu.ts`, `loadenv-izle.mjs`, `01_oturum_belirtec`, `02_bilet_kod`, `03_sinirlar`, `04_numaralandirma`, `05_csrf_cors`, `06_yetki_yeniden_dogrulama`, `07_sizinti_denetim`, `08_uretim_betik`, `09_veritabani_yetkisi`, `10_web_ve_menu` (`.test.mjs`). Dosyalar advisory lock ile sırayla çalışır; süre yaklaşık 5 dakika. Üretim kodu, migrasyon ve mevcut test değiştirilmedi. Commit yapılmadı.

## Ek A: son tam çalıştırma

Çıkış kodu 0. 139 test: 111 geçti, 0 başarısız, 28 todo. Todo'ların 27'si başarısız; B-17 bu çalıştırmada yarış oluşmadığı için geçti (aralıklı). Süre 288 sn. Zamanlama ortancaları (ms): bilinmeyen 423.3, bilinen-yanlış 427.7, pasif 414.4, parolasız 422.6; bilinen-bilinmeyen farkı %1.0. Bitişte 3199 portunda dinleyen süreç yok; test çıktısında bağlantı adresi yok.

Çıkış kodu 0, "açık bulgu yok" demek değildir: 27 başarısız todo, yukarıdaki açık bulgulardır.
