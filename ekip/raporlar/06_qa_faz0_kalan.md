# QA ve güvenlik raporu: Faz 0 kalan işler (ayarlar, denetim, idempotency, CSV, PWA)

Tarih: 2026-11-06. Dal: `faz-0-temel` (commit edilmemiş değişiklikler). Yazan: qa-security-engineer. Başka ajanların "geçti" iddiaları kullanılmadı.

## Karar

**"Bitti" onayı VERİLMEDİ.** Kritik bulgu yok. Yetki, yeniden doğrulama, sürüm yarışı, [KARAR] kuralı, SQL enjeksiyonu, kullanıcılar arası idempotency yalıtımı ve service worker saldırılara dayandı.

Onayın önündeki iki engel:
1. **B-18 (Yüksek, backend):** Tek CSV isteği tüm API'yi dakikalarca durdurabilir. Düzeltilip doğrulanmalı.
2. **B-01 (önceki rapordan, kullanıcı kararı):** `denetim.oku` hiçbir role bağlı değil. Faz 0 teslimi olan denetim ekranını üretimde kimse açamıyor.

Pilot öncesi kapatılacaklar: B-34, B-19, B-33. Faz 2 ödeme ve randevu rotalarından önce: B-20, B-21. Ürün kararları: B-36, B-40, B-41.

## Ne çalıştırıldı

Veritabanı yalnız `akademi_test_qa`; son koşumdan önce `node tests/pg/sifirla.mjs` ile sıfırlandı. `akademi_dev` ve `akademi_test`e bağlanılmadı. Node 24.18.1, PostgreSQL 18, Windows 11, kurulu Edge (başsız). Dosyalar tek tek ve sırayla koşuldu. Komut: `node --test --test-reporter=tap tests/guvenlik/11_<ad>.test.mjs`.

**Son tam koşum (hepsi çıkış kodu 0):**

| Dosya | Test | Geçen | Başarısız | Todo |
|---|---|---|---|---|
| `11_ayarlar` | 16 | 14 | 0 | 2 |
| `11_denetim` | 13 | 11 | 0 | 2 |
| `11_idempotency` | 19 | 13 | 0 | 6 |
| `11_csv` | 21 | 13 | 0 | 8 |
| `11_sozlesme_urun` | 14 | 8 | 0 | 6 |
| `11_web_pwa` | 10 | 8 | 0 | 2 |
| `11_tarayici_gercek` (gerçek Edge + vite + API, sahte uç yok) | 12 | 10 | 0 | 2 |
| `11_sw_gercek` (üretim derlemesi + vite preview + gerçek SW) | 2 | 2 | 0 | 0 |
| **Toplam** | **107** | **79** | **0** | **28** |

**Çıkış kodu 0, "açık bulgu yok" demek değildir.** 28 todo testinin 28'i de gerçekten başarısız oluyor; hepsi aşağıdaki açık bulgulardır. Düzeltme gelince `todo` kaldırılır.

Koşum sırasında kendi test hatalarımı da düzelttim (yanlış beklentiler, örneğin 404 yerine varsayılan ret 403, QA veritabanında biriken satır sayısı). Bunların hiçbiri ürün bulgusunu değiştirmedi. Bitişte 3199, 5298, 5299 portlarında dinleyen süreç yoktu.

**ÇALIŞTIRMADIM:** mevcut güvenlik paketi (`01`-`10`), `pnpm e2e`, `apps/api/test` vitest paketleri. Bunları lider çalıştırdı; sonuçlarını doğrulamadım.

Test ve kabul ölçütleri koşumdan önce yazıldı, ama üretim kodu zaten yazılmıştı. Web ve mobil kabul ölçütleri `11_tarayici_gercek.test.mjs` başındadır.

## Bulgular (önem sırasıyla)

### Yüksek

**B-18. CSV ön izlemesi tek istekle API'yi kilitliyor (ReDoS ve karesel döngü). Sahip: backend.**
- **Yer:**
  - `packages/shared/src/oturum.ts:6` (`EPOSTA_BICIMI`), çağrı `apps/api/src/servis/ogrenci-csv.ts:134`. Hücre 200 karakter sınırı `:121`de yalnız hata ekler, regex'i durdurmaz.
  - `ogrenci-csv.ts:107-108`: `indexOf` her satırda alan başına çalışıyor, sütun sayısı sınırsız.
- **Yeniden üretme:** `ogrenci.duzenle` yetkili hesapla (Destek dahil) `veli_eposta` hücresi `a@` + 64.000 nokta + `@` olan dosya gönderin. İkinci yol: 60.000 sütunlu başlık + 5000 satır.
- **Ölçüm:**
  - Doğrulayıcı doğrudan çağrıldığında: 16 bin karakter 212 ms, 32 bin 1024 ms (karesel).
  - Çalışan API'de `/saglik` gecikmesi: 65 KB hücre 3691 ve 4029 ms; 419 KB geniş başlık 12127 ve 7756 ms (iki koşum).
  - 1 MiB'lik hücre için karesel büyümeden tahmin: yaklaşık 15-20 dakika. **Tahmindir, çalıştırılmadı.**
- **Etki:** Tek iş parçacığı kilitlenir; bu sürede giriş dahil bütün kullanıcılar etkilenir. Ele geçirilmiş tek bir Destek hesabı platformu sürekli düşürebilir. Giriş ucunda e-posta 320 karakterle sınırlı olduğu için bu yol açık değil.
- **Kanıt:** `11_csv` iki "BULGU B-18" testi.
- **Öneri:** Uzunluğu regex'ten önce denetleyin (200 aşılırsa içerik denetimi yapılmasın). Sütun sayısına üst sınır koyun (dosya hatası). Sütun sırasını döngü dışında bir kez hesaplayın. `EPOSTA_BICIMI`nin alan adı kısmını belirsiz olmayacak biçimde yazın. B-33 ile birlikte ele alın.

**B-01 (açık, önceki rapordan). `denetim.oku` hiçbir role bağlı değil. Karar: kullanıcı.** Test: 8 PLAN rolünün tamamı 403 alıyor, Süper yönetici dahil. Güvenli tarafta, ama denetim ekranı üretimde kimseye açılmıyor. Öneri: en az Süper yönetici.

### Orta

**B-34. Üretim ters vekili yapılandırması yok. Sahip: devops.**
- `apps/web/pwa/vekil.ts:9` Accept ayrımının Nginx'te de gerektiğini not ediyor, depoda karşılığı yok. Yapılmazsa `/ayarlar` ve `/denetim` sayfa yenilemesi üretimde ham JSON/401 gösterir veya API'ye hiç ulaşılamaz.
- Ekran ve API aynı yolu paylaşıyor. Bütün e2e'ler bu ayrımı yalnız Vite vekiliyle sınıyor.
- **Kanıt:** `11_web_pwa` "BULGU B-34" (depoda `proxy_pass` tanımı arar).
- **Öneri:** API'yi `/api` önekine almak bu sorun sınıfını kaldırır (lider kararı). Accept ayrımı kalırsa `Vary: Accept` ve dağıtım testi eklenmeli.

**B-19. Idempotency tablosu yanıt gövdesini düz metin ve süresiz saklıyor. Sahip: backend/veri, KVKK [DOĞRULA].**
- **Yer:** `apps/api/src/idempotency.ts:122-127`, `apps/api/src/depo/pg-idempotency.ts:44`.
- **Yeniden üretme:** Kişisel veri dönen idempotent rota çağrılır, `sistem.idempotency_kaydi.govde` içinde telefon düz metin görülür.
- Temizlik işi yok ve uygulama rolü silemez: satır 24 saatlik süreden sonra da kalır (karar 08 açık iş 3). Bugün bu depoyu kullanan üretim rotası yok, risk gizil.
- **Kanıt:** `11_idempotency` iki "BULGU B-19" testi.
- **Öneri:** Rota başına gövde yerine asgari yanıt saklayın ya da şifreleyin. Temizlik işi ilk gerçek idempotent rotadan önce gelsin.

**B-20. Kilit süresi aşılırsa iş iki kez yapılıyor. Sahip: backend.**
- **Yer:** `apps/api/src/idempotency.ts:35`, `pg-idempotency.ts:24`. 60 sn'yi aşan istekte yeniden deneme kilidi kapar; iki işleyici de çalışır (ölçüldü: iş 2 kez).
- Eski sahibin yeni yanıtı ezememesi doğru çalışıyor. Karar 08 açık iş 4'te bilinçli, ama PLAN 14 ödeme ve hak için tekil anahtarı zorunlu kılar.
- **Kanıt:** `11_idempotency` "BULGU B-20" (test sunucusunda kilit 1500 ms; 60 sn ile ayrıca koşulmadı).
- **Öneri:** Ödeme ve hak rotalarında veritabanı tekil anahtarı kabul ölçütü olsun; kilit iş süresince uzatılsın.

**B-33. Ön izlemede hız sınırı yok. Sahip: backend.** `apps/api/src/rota/index.ts:29-33`. 120 ardışık istekte hiç 429 yok; her biri kayıt ve denetim satırı açıyor (karar 08 açık iş 5). B-18 ile birleşince etkisi büyür. Kanıt: `11_csv` "BULGU B-33".

**B-36. PLAN 9'daki "Personel ve Yetkiler" menüde yok. Karar: lider/kullanıcı, ayrıntı aşağıda.** `apps/web/src/app/navigasyon.ts:46`. Kanıt: `11_sozlesme_urun` "BULGU B-36".

**B-40. Denetim filtresindeki UUID alanı pratikte kullanılamıyor. Sahip: tasarım/backend.**
- **Yer:** `apps/web/src/features/denetim/web/DenetimWeb.tsx:42`, `mobile/DenetimMobil.tsx:123`.
- Yanıtta `aktorId` yok (`packages/shared/src/denetim.ts:22-30`), Personel ekranı da yok. Yönetici kimliği ekranın hiçbir yerinden elde edemez.
- **Kanıt:** `11_sozlesme_urun` "BULGU B-40".
- **Öneri:** Kişi seçici gelene kadar alanı iki görünümden de kaldırın, ya da ada göre seçim ekleyin.

**B-41. Denetim okuyan gerekçeyi göremiyor. Karar: kullanıcı.** `apps/api/src/servis/denetim.ts:30`. PLAN 3 gerekçeyi zorunlu kılıyor ve denetime yazdırıyor, ama okuma ucu vermiyor. Karar 08'de bilinçli: serbest metin kişi verisi içerebilir. Sonuçta "neden değişti" sorusu ancak veritabanından yanıtlanıyor. Öneri: yalnız `denetim.oku` sahibine, ayrı alanda açın. Kanıt: `11_sozlesme_urun` "BULGU B-41".

### Düşük

| No | Bulgu | Yer | Yeniden üretme | Kanıt | Öneri (sahip) |
|---|---|---|---|---|---|
| B-21 | Geçici 429 kaydedilip 24 saat yeniden oynatılıyor | `idempotency.ts:120` | Önce 429, sonra aynı anahtar: yine 429, `Idempotency-Replayed: true` | `11_idempotency` B-21 | 429 kaydedilmesin; işe başlamamış 409'lar da gözden geçirilsin (backend) |
| B-22 | Anonim idempotent rotada anahtar alanı ortak (`-`): ikinci anonim istemci ilkinin yanıtını alır. Üretimde böyle rota yok | `idempotency.ts:100` | Aynı anahtarla iki anonim istek | `11_idempotency` B-22 | `acik` + `idempotent` birleşimi kayıtta reddedilsin (backend) |
| B-23 | Dizgi dışı yanıt (Buffer) kaydedilmiyor, iş iki kez yapılıyor | `idempotency.ts:120` | Aynı anahtarla iki istek, sayaç 2 | `11_idempotency` B-23 | Kaydedin ya da böyle rotayı reddedin (backend) |
| B-24 | Aynı değerle PUT sürümü artırıp denetim yazıyor | `servis/ayar.ts:52` | `iptal=6` iken 6 gönderin | `11_ayarlar` B-24 | No-op dönsün (backend) |
| B-25 | [KARAR] kuralı veritabanında yok; uygulama rolü elle SQL ile deler. Karar 08'de bilinçli; uygulama yolu sağlam | `0009` | Uygulama rolüyle `UPDATE` | `11_ayarlar` B-25 | Savunma derinliği için tetikleyici (veri) |
| B-26 | Uç tarih 500 üretiyor: `baslangic=0000-01-01T00:00:00Z` | `packages/shared/src/denetim.ts:16-17`, `servis/denetim.ts:56` | Sorgu | `11_denetim` B-26 | Yıl aralığı ile 400 (backend) |
| B-27 | Web, RFC dışı UUID'yi geçirir, sunucu 400 verir | `features/denetim/hooks.ts:50`, `shared/denetim.ts:15` | `00000000-0000-0000-0000-000000000001` | `11_denetim` B-27 | Aynı doğrulayıcı; B-40 ile çözülür |
| B-29 | C1 kontrol ve biçim karakteriyle gizlenen formül geçerli sayılıyor (`U+0085=cmd()`, `U+200B=cmd()` vb.). Karar 08 "kontrol karakteri atlanır" diyor. Yalnız `U+200B`lik ad zorunlu alanı da geçiyor | `ogrenci-csv.ts:44,49,129` | Testte listeli | `11_csv` iki B-29 | `\p{C}` ile reddedin, sonra trim (backend) |
| B-30 | `ULUSLARARASI_TELEFON` içindeki `\s` satır sonu, sekme, U+2028, U+3000 kabul ediyor | `ogrenci-csv.ts:47,73` | `"+90 555\n123 45 67"` geçerli | `11_csv` B-30 | `\s` yerine yalnız boşluk (backend) |
| B-31 | `+90-555-123-45-67` geçerli; tablo programı bunu aritmetik sayabilir. Excel ile denenmedi | `ogrenci-csv.ts:47` | Hücre | `11_csv` B-31 | Faz 2 normalize ve dışa aktarımda kaçış (backend) |
| B-32 | Ad hücresinde satır sonu kabul ediliyor (`Ali\n=cmd()`): sonradan düz dışa aktarımda ayrı satırda formül olabilir | `ogrenci-csv.ts:49` | Tırnaklı hücre | `11_csv` B-32 | Ad ve soyadda CR/LF reddi (backend) |
| B-35 | Şifre yazılırken `value` özniteliğine yansıyor (React denetimli input). Gerçek Edge'de web ve mobilde, jsdom'da da görüldü. Gönderimde silinir | `apps/web/src/ui/GuvenlikOnayi.tsx:71` | Şifre yazıp `getAttribute('value')` | `11_web_pwa`, `11_tarayici_gercek` (2) B-35 | Denetimsiz input + ref. Giriş formları (`GirisWeb.tsx:48`, `GirisMobil.tsx:49`) aynı kalıpta; onları kod okumayla gördüm, koşmadım (frontend) |
| B-37 | Sahte `oturum.giris_basarili` satırında `nesneId: null`, gerçekte oturum kimliği | `apps/web/e2e/yardimci.ts:110` | Karşılaştırma | `11_sozlesme_urun` B-37 | Taklidi gerçekle hizalayın; ekran bu alanı o satırda kullanmıyor (frontend) |
| B-38 | `GOVDE_COK_BUYUK` karar 08'de var, sunucu döndürüyor, paylaşılan listede yok | `shared/ice-aktarim.ts:26-34`, `hata-isleyici.ts:21` | Karşılaştırma | `11_sozlesme_urun` B-38 | Listeye ekleyin (backend) |
| B-39 | `yonetim-pg` yardımcısı giriş ve kod durumunu denetlemiyor: 429 kafa karıştırıcı bir 401 olarak görünüyor | `apps/api/test/yonetim-pg.test.ts:245` | Aşağıda | `11_sozlesme_urun` B-39 ve kök neden testi | Her adımda durum doğrulansın (backend) |

**Kod okumasıyla görülen, testi yazılmayanlar (Düşük):**
- Web'de birden çok ayar ayrı PUT'larla gidiyor (`features/ayarlar/hooks.ts`), toplu kayıt atomik değil. Kısmi başarı mesajla bildiriliyor ve gönderim sırası ara durumda kuralı bozmuyor. Ara yerde başarısızlık gerçek akışta denenmedi.
- Global `a { color }` kuralı yok. Bugün bütün bağlantılar sınıflı olduğu için mavi görünmüyor; sınıfsız yeni bir bağlantı tarayıcı mavisi alır (öneri: frontend).
- Dosya özeti SHA-256 tuzsuz: küçük dosyada içerik tahmini teorik olarak mümkün [DOĞRULA: KVKK].

## İstenen maddelerin sonuçları

### (1) /ayarlar: dayandı
Yetki reddi (8 rol), şifresiz, yanlış şifre, başka web/mobil oturum, süresi geçen doğrulama, yöntem ve yol oyunları, CSRF. 15 paralel PUT'ta tam 1 başarı ve tek denetim satırı.

**Write skew 30 turda delinmedi:** iptal 20 ve kontrol 8 aynı anda gönderildi, her turda biri reddedildi. Altı anahtara paralel yazımda kilitlenme yok. Tür ve aralık kaçakları (14 tekil, 12 liste, 6 sürüm), `__proto__`, 100 bin derinlikte JSON: hepsi 400, sunucu ayakta.

Gerekçe zorunlu, kırpılıyor ve yalnız `denetim_kaydi.gerekce` sütununda düz metin duruyor; PUT, GET ve günlükte yok. Denetim yazılamazsa değer ve sürüm geri alınıyor.

### (2) /denetim: dayandı
SQL enjeksiyonu (9 yük, 6 alan) hepsi 400; 16 bozuk imleç 400, 500 yok; imleç yetki kazandırmıyor; limit sınırları ve parametre kirletme 400. Gerçek akış sonrası gerekçe, IP, cihaz, e-posta, özet ve belirteç yanıtta yok, yalnız 7 alan dönüyor. Biçim dışı `once/sonra` özet'e sızmıyor.

Performans 200 bin satırda nadir filtre dahil en çok 38 ms (son koşum, yerel, yüksüz). Yeni dizinler işini görüyor. Tek açık B-26.

"Başkasının verisi": izin sahibi herkesin kaydını okur (tasarım gereği küresel); izinsiz rol kendi kaydını bile göremez.

### (3) PG idempotency
**Dayandı:** başka kullanıcıyla aynı anahtar yanıt sızdırmıyor; farklı gövde ve sorgu 422 (uçuşta da); 25 paralelde iş 1 kez; 5xx sonrası bırakılıp yeniden denenebiliyor; süreç ölümünde kilit süreyle düşüyor; eski sahip yeni yanıtı ezemiyor; yeniden doğrulama 403'ü kaydedilmiyor; izni giden kullanıcı eski yanıtı alamıyor; süresi dolan satırda farklı istek 422 ve eski gövde sızmıyor; istek gövdesi günlükte ve kayıtta yok; grant'ler doğru.

**Açık:** B-19, B-20, B-21, B-22, B-23.

### (4) CSV
**`veli_telefon` istisnası çalıştırılabilir formül geçirmiyor.** Harf, `=`, `!`, `:`, `|`, `/`, `*`, `^`, `&`, `%`, tam genişlik `+` ve Arapça rakam içeren 21 deneme yakalandı. Karakter kümesi fonksiyon ya da hücre başvurusu yazmaya izin vermiyor. Kalan zayıflıklar veri bütünlüğü düzeyinde: B-30, B-31.

**Dayandı:** BOM, UTF-16 ve Windows-1254 reddi, tırnak, CRLF/CR/LF, satır numaraları, 5000/5001 satır, 1 MiB sınırı, hücre 200/201, içerik türleri, tarih kuralları, 18 yaş kuralı, yinelenen. Yanıtta, kayıtta, denetimde ve günlükte hücre değeri yok (dosya hatası yolları dahil). `text/csv` ile giriş yapılamıyor (ayrıştırıcı uygulama geneline açık, ama zararsız).

**Açık:** B-18, B-29, B-30, B-31, B-32, B-33.

### (5) Web
- **Service worker:** Gerçek üretim derlemesi ve gerçek SW ile Edge'de web ve mobil görünümde koşuldu. Giriş ve `/ayarlar` sonrası önbellekte yalnız statik varlık var, API yolu yok, `/oturum/ben` SW'den gelmiyor. Çevrimdışında API isteği ağ hatası veriyor, ekranda e-posta ve ayar görünmüyor. **`pnpm e2e` geliştirme sunucusunda çalıştığı için SW'yi hiç çalıştırmaz; bu kapsam yalnız `11_sw_gercek`te var.**
- **Accept ayrımı:** Birim düzeyinde doğru, üretim karşılığı yok (B-34).
- **Şifre:** Gönderimde hemen siliniyor, yanlış şifre sonrası DOM'da yok (gerçek Edge), kapanınca yok (jsdom). Tek açık B-35.
- **Odak tuzağı:** Jsdom'da 12 Tab'da kaçmadı. Gerçek tarayıcıda yalnız ilk odağın şifre alanına geldiğini doğruladım; gerçek tarayıcıda Tab döngüsünü ben koşmadım (liderin e2e'sinde var).
- **Mavi ton:** Kaynak ve ikon taraması temiz. Hesaplanmış renk taraması gerçek Edge'de, web ve mobilde, açık ve koyu temada `/ayarlar` ve `/denetim` üzerinde temiz. Atlama bağlantısı ekran dışındayken tarayıcı mavisi taşıyor ama görünmüyor; odaklanınca doğru renge geçiyor (web'de denendi). Açılır pencereler, yerel tarih seçici ve dokunma vurgusu taranmadı.

### (6) Test kalitesi

**`yonetim-pg` 401'i:**
- **Zincir kanıtlandı:** `giris_ip` sayacı doluysa giriş 429, bilet `undefined`, kod adımı 400, belirteç `undefined`, `Bearer undefined`, sonuç 401 `KIMLIK_GEREKLI`. Temiz sayaçta varsayılan sınırlarla aynı akış 200 döner.
- 12 ardışık başarılı giriş ve yeniden doğrulama, `giris_ip` ve `kod_ip`yi doldurmadı (başarıda azalıyor).
- **Sonuç:** "Sayaç dolmuş olabilir" açıklaması geçerli bir mekanizma; sınırları yükseltmek test yalıtımı sağlıyor ve bu akışta gerçek bir ürün hatası gizlediğine dair kanıt bulamadım.
- **Sınır:** Backend'in gördüğü 401'in bu olduğunu geriye dönük kanıtlayamam, o koşumu `akademi_test`te tekrarlamadım.
- **Gerçek kusur:** Yardımcı durum kodlarını denetlemiyor (B-39). `giris_hesap`, `giris_hesap_ip`, `yeniden_hesap` sınırlarını yükseltmek bu akış için gereksiz, ama zararsız. Sınırların kendisi `oturum-pg` içinde ayrıca sınanıyor (kod okuma; o paketi koşmadım).

**`TRUST_PROXY=loopback` ve sahte IP (kod okuma, e2e koşmadım):**
- Ürün hatası gizlemiyor; IP'ye bağlı sayaçları koşuma ayırıyor. Sınırlar gevşemiyor.
- **Gizlediği kapsam:** e2e hiçbir zaman gerçek bir vekilin `X-Forwarded-For` davranışını sınamıyor; başlığı doğrudan Playwright yazıyor. Gerçek Nginx testi hâlâ yok.
- **Kalan kırılganlık (öngörü, denenmedi):** Sahte IP, hesap başına kod hatası sayacını (`kodHataSiniri`, 24 saatte 20) ayırmaz. `web/giris.spec.ts:30` çalıştırma başına `OGRENCI` hesabına 1 hata yazıyor. Kurulum bu sayacı temizlemiyorsa yaklaşık 20 çalıştırmadan sonra e2e ilgisiz biçimde 429 alabilir. Kurulum betiğinin yalnız ilk 60 satırını taradım.

**`07_sizinti_denetim` değişikliği:** ECONNRESET yalnız 1 MB üstü gövde için yutuluyor ve ardından sunucunun ayakta olduğu doğrulanıyor. Kabul edilebilir.

**`ekranlar-sahte.spec.ts` ve gerçek sözleşme (gerçek API'ye karşı karşılaştırıldı):**

| Konu | Sonuç |
|---|---|
| Ayar kataloğu: anahtar, değer, birim, sürüm, alanlar | Aynı |
| Web aralıkları (`enAz`, `enCok`) ve sunucu | Aynı, 6 anahtarda sınırın iki yanı denendi |
| `/oturum/ben` alanları | Aynı |
| 403, 204, `CAKISMA {guncelSurum}`, kural parametreleri | Aynı, web aynı adları okuyor |
| Denetim satırı alanları ve `ozet` biçimi | Aynı; `[24,1] -> [48,12]` web'de doğru cümleye çevriliyor |
| Sunucu eylem kodları ve katalog; hata kodları ve şablonlar | Eksik yok |
| `oturum.giris_basarili` `nesneId` | **Ayrışıyor:** B-37 |
| `GOVDE_COK_BUYUK` | **Ayrışıyor:** B-38 |

Sahte spec 400/409/429 yollarını sınamıyor. Bu boşluğu `11_tarayici_gercek` kısmen kapatıyor: gerçek reauth, yanlış şifre, gerçek 409, gerçek denetim ekranı, web ve mobil ayrı.

### (7) Ürün

**"Personel ve Ayarlar" → "Ayarlar":** Bölüm 3 ile uyumlu (Ayarlar: Süper tam, Yönetici düzenle, diğerleri yok; test edildi) ve eski birleşik kalemin yanlışını düzeltiyor.

**Erişim kaybı:** Kod okumasına göre çalışan bir erişim kaybı yok; `apps/web/src` içinde Personel ekranı bulunmuyor ve eski kalem de aynı `/ayarlar` yoluna gidiyordu. Ama **Bölüm 9 ile tam uyumlu değil:** "Personel ve Yetkiler" kalemi artık hiç yok (B-36). `personel.tam` izni doğru biçimde yalnız Süper yöneticide. PLAN 3 "yetki değişikliği" hassas işlem sayıyor, ama arayüzde yolu yok. Öneri: `personel.tam` ile ayrı kalem ve kapsam kararı.

**"Denetim Kaydı" kalemi:** Bölüm 9 listesinde yok, ama MVP kapsamında. İzin bağlanana kadar kimse görmez (B-01).

**UUID alanı:** Kullanılamaz (B-40).

## Denenmeyenler

- Gerçek Excel veya LibreOffice ile formül davranışı (B-29, B-31, B-32 metin düzeyinde değerlendirildi).
- 1 MiB'lik tam ReDoS (makineyi kilitlememek için; süre tahmindir).
- Gerçek Nginx/TLS; Safari, iOS, Android, Capacitor; mobil gerçek cihaz (mobil = Edge'de emülasyon). Biyometri (PLAN 3) yok, mobil bugün şifre istiyor.
- 60 sn'lik gerçek kilit süresi; istemcinin istek ortasında bağlantıyı kesmesi; birden çok API süreci; yük testi.
- Gerekçede bidi ve görünmez karakterler (kod okumasına göre kabul ediliyor, testlenmedi).
- Ekran okuyucu; yerel tarih seçicinin rengi.
- Kaynak sahipliği (veli yalnız kendi çocuğu): bu kapsamda gerçek veri ucu yok.
- Mevcut `01`-`10`, `pnpm e2e`, vitest paketleri (yukarıda).

## Dosyalar

- `tests/guvenlik/`: `11_yardimci.mjs`, `11_qa_sunucu.ts`, `11_web_fikstur.tsx`, `11_ayarlar.test.mjs`, `11_denetim.test.mjs`, `11_idempotency.test.mjs`, `11_csv.test.mjs`, `11_sozlesme_urun.test.mjs`, `11_web_pwa.test.mjs`, `11_tarayici_gercek.test.mjs`, `11_sw_gercek.test.mjs`.
- `tests/guvenlik/*.test.mjs` deseni bu dosyaları da içerir; Edge gerektirenler de birlikte koşar. 6 GB makinede tek tek koşun.
- Test rolleri sonunda siliniyor; `11_denetim` QA veritabanına 200 bin satır ekliyor (yalnız `akademi_test_qa`), QA veritabanı son durumda bu satırları içeriyor.
- Numara B-28 kullanılmadı: performans ölçümü bulgu üretmedi.
- Üretim kodu, migrasyon, mevcut test değiştirilmedi. Commit yapılmadı.
