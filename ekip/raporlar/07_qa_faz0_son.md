# QA ve güvenlik raporu: Faz 0 son kontrol (personel, davet, izin, denetim ayrıntısı, SMS, randevu, yarış)

Tarih: 2026-11-06. Dal: `faz-0-temel`, 02a7885 üstüne commit edilmemiş değişiklikler. Yazan: qa-security-engineer. Başka ajanların ve liderin "geçti" iddiaları kullanılmadı.

## Karar

**Faz 0 "bitti" onayı VERİLMEDİ.** Kritik ya da Yüksek bulgu yok. Saldırı senaryolarının tamamına yakını dayandı. Onayın önünde küçük ama gerçek dört madde var:

1. **B-52 (karar: lider/kullanıcı):** PLAN 15 Faz 0'ı "yedek altyapısı" ile tanımlıyor, depoda yedek ya da geri yükleme betiği yok. Ya yapılmalı ya da PLAN metni pilot öncesine alınmalı. Karar 04/9 ertelemeyi düşündürüyor ama bu maddeyi açıkça ertelemiyor.
2. **B-42 (backend):** Son Süper koruması, giriş yapamayan Süper'i sayıyor. Karar 09 tam tersini vaat ediyor.
3. **B-45 (frontend/UI):** Rol onay penceresi "açık oturumları kapanır" diyor, oturumlar açık kalıyor. Güvenlik işleminde yanlış beyan; tek satır.
4. **B-44 (frontend):** Faz 0 tesliminin geçerli davet bağlantısı, aynı sekmede "kullanılamıyor" gösterebiliyor. Web ve mobilde üretildi.

Bunlar kapanıp doğrulanınca onay veririm. Lider, B-52 için erteleme kararı alırsa kod tarafında üç düzeltme kalır.

## Ne çalıştırıldı

Yalnız `akademi_test_qa`; ilk koşumdan önce `node tests/pg/sifirla.mjs`. `akademi_dev` ve `akademi_test`e bağlanılmadı, 3001 ve 5175'e dokunulmadı. API 3199'da, vite 5298'de. Node 24.18.1, PostgreSQL 18, Windows 11, kurulu Edge (başsız). Dosyalar tek tek, sırayla koşuldu: `node --test tests/guvenlik/12_<ad>.test.mjs`. Senaryolar her dosyanın başında; ancak üretim kodu testlerden önce yazılmıştı.

**Son tam koşum (hepsi çıkış kodu 0):**

| Dosya | Test | Geçen | Başarısız | Todo |
|---|---|---|---|---|
| `12_personel` | 19 | 14 | 0 | 5 |
| `12_davet` | 12 | 11 | 0 | 1 |
| `12_izin_denetim` | 9 | 9 | 0 | 0 |
| `12_sms` | 9 | 6 | 0 | 3 |
| `12_yaris` | 7 | 6 | 0 | 1 |
| `12_onceki_duzeltmeler` | 6 | 6 | 0 | 0 |
| `12_randevu_veli_kaynak` | 9 | 6 | 0 | 3 |
| `12_tarayici_davet` (gerçek Edge + vite + API) | 8 | 6 | 0 | 2 |
| **Toplam** | **79** | **64** | **0** | **15** |

**Çıkış kodu 0, "açık bulgu yok" demek değildir.** 15 todo testi 14 açık bulguya aittir (B-44 web ve mobil ayrı). Hepsinin gerçekten başarısız olduğunu ayrıca gördüm: 13'ünü TAP çıktısında `not ok` ile, B-44'ü todo eklenmeden önceki koşumda. Düzeltme gelince `todo` kaldırılır. Geçen testlerden biri (`12_izin_denetim` son test) karar gereği davranışı belgeler, kusur göstermez.

**ÇALIŞTIRMADIM:** 248 testlik paket, `pnpm e2e`, `pnpm db:test`, `tests/pg`, `tests/guvenlik` içindeki `01`-`11`, vitest paketleri. Bunları lider koştu; sonuçlarını doğrulamadım. Mevcut testlerin değişikliklerini yalnız diff ile okudum: `todo` kaldırmalar ve beklenti değişiklikleri karar 04/10-16 ile tutarlı, gevşetme görmedim.

Koşum sırasında kendi test hatalarımı düzelttim (`pg_stat_activity` başka rolün sorgusunu gizliyor, `pg_locks`e geçildi; liste e-posta göstermiyor; bilinmeyen rota 404 değil varsayılan ret 403). Ürün bulgusunu değiştirmediler. Bitişte 3199 ve 5298'de dinleyen süreç yok. Geçici `REVOKE` ve test tetikleyicisi geri alındı; QA veritabanında test satırları duruyor.

## Bulgular

### Orta

**B-42. Son Süper sayımı giriş yapamayan hesabı sayıyor. Sahip: backend.**
- **Yer:** `apps/api/src/depo/pg-personel.ts:77` DB `kimlik.telefon_normalize` kullanır (`db/migrations/0005_veri_butunlugu.up.sql:89`: rakam varsa geçerli). `apps/api/src/oturum/servis.ts:126` JS `telefonNormalize` kullanır (Türkiye'de yalnız cep).
- **Yeniden üretme:** İki Süper: A ve B. A'nın telefonu SQL ile `+90212...` yapılır (giriş artık 401). A, B'yi pasifleştirir: 200. Giriş yapabilen Süper kalmaz.
- **Ulaşılabilirlik:** API böyle telefon kabul etmez. Yol eski ya da elle eklenmiş satır; B-53 yüzünden ilk Süper bugün elle eklenecek.
- **Kanıt:** `12_personel` "BULGU B-42". **Öneri:** Sayım, girişle aynı kuralı SQL'de uygulasın (E.164 ve Türkiye'de `+905`), ya da uygulamada satır okunup JS işleviyle sayılsın.

**B-43. Yanlış telefon ya da e-posta düzeltilemiyor. Sahip: backend + ürün. Pilot engeli.**
- **Yer:** `apps/api/src/rota/index.ts:33-50`: alan düzenleme ucu yok. Hesap silinemiyor, tekillik yüzünden aynı e-posta ya da telefonla yeniden eklenemiyor.
- **Yeniden üretme:** Yanlış numarayla personel ekleyin. Kod o numaraya gider, hesap kullanılamaz; aynı e-postayla ekleme 409.
- **Kanıt:** `12_personel` "BULGU B-43". **Öneri:** Yeniden doğrulamalı, denetimli düzeltme ucu; telefon değişince açık oturumlar ve kodlar kapansın. Karar 04/12 kapsamında istenmedi, bu yüzden Faz 0 engeli saymadım.

**B-44. Aynı sekmede yeni davet bağlantısı okunmuyor. Sahip: frontend. Web ve mobil.**
- **Yer:** `apps/web/src/features/davet/hooks.tsx:22`: belirteç yalnız ilk açılışta okunur. Yalnız parça değişince sayfa yeniden yüklenmez, `:38` parçayı siler.
- **Yeniden üretme:** `/davet` açıkken (örneğin eski bağlantının hata ekranı) yeni geçerli bağlantıyı aynı sekmeye yapıştırın. Ekran "Bağlantı kullanılamıyor" der, adres temizlenir, yenileme de kurtarmaz. Form açıkken olursa eski belirteç kullanılır (kod okuma, koşmadım).
- **Kanıt:** `12_tarayici_davet` iki "BULGU B-44". **Öneri:** Parça değişimini dinleyip belirteci yenileyin; yine ilk fırsatta adresten silin.

**B-51. Kabuk yanıtında CSP yok. Sahip: devops + frontend. Pilot engeli.**
- **Yer:** `deploy/nginx/akademi.conf.example:108-114`, `apps/web/index.html`. API CSP'si kabuğu korumaz; davet belirteci ve şifre aynı kabukta işlenir.
- **Kanıt:** `12_randevu_veli_kaynak` "BULGU B-51" (yalnız metin taraması). XSS denemedim; `<img src=x onerror=1>` adı Personel listesinde düz metin göründü. **Öneri:** Kısıtlı CSP, gerçek derlemede sınanarak.

**B-52. PLAN 15 "yedek altyapısı" yok. Karar: lider/kullanıcı, sahip devops. Faz 0 engeli.**
- **Yer:** `scripts/`, `deploy/` içinde `pg_dump`, `pg_basebackup`, `pg_restore`, `archive_command` yok. `.github/workflows/ci.yml:3` "yedek geri yükleme sonraki fazda" diyor.
- **Kanıt:** `12_randevu_veli_kaynak` "BULGU B-52" (metin taraması). **Öneri:** Yerel yedek ve geri yükleme betiği, ya da PLAN'da açık erteleme.

**B-53. Üretimde ilk Süper yönetici yolu yok. Sahip: devops + backend. Pilot engeli.**
- **Yer:** Yalnız `scripts/gelistirme-kullanicilari.mjs` (üretimi reddeder). Personel eklemek için zaten Süper gerekir.
- **Kanıt:** `12_randevu_veli_kaynak` "BULGU B-53" (metin taraması; zayıf kanıt, başka bir biçimde belgelendiyse sonuç değişir). **Öneri:** Tek kullanımlık, denetimli, telefon doğrulayan açılış betiği.

**B-55. Telefon zorunlu ve tekil: kendi numarası olmayan öğrenci giremez. Karar: kullanıcı. Pilot engeli.**
- **Yer:** Karar 04/14, `0005:99` (tekil indeks; yorum: "çocuk hesabı veli telefonunu paylaşamaz"), `servis.ts:126`. PLAN 4: 13 yaş altına hesap yok, yani sorun 13-17 yaş.
- **Yeniden üretme:** Veli numarasıyla öğrenci eklemek 23505. Telefonsuz öğrenci doğru parolayla 401.
- **Kanıt:** `12_sms` "BULGU B-55". **Öneri:** Faz 1 hesap açmadan önce karar: öğrencide kod veli telefonuna mı gider, tekillik öğrenci için gevşer mi.

### Düşük

| No | Bulgu | Yer | Yeniden üretme | Kanıt | Öneri (sahip) |
|---|---|---|---|---|---|
| B-45 | Rol onayı "açık oturumları kapanır" diyor; oturum açık kalır, yalnız izin değişir. Karar 09 oturumun düşmediğini söylüyor. **Faz 0 engeli** | `apps/web/src/features/personel/hooks.tsx:35` | Rol değiştirin; hedefin `/oturum/ben` isteği 200 | `12_personel` B-45 | Metni düzeltin (UI). İstenen oturum kapatmaksa ürün kararı |
| B-46 | Yabancı 10 haneli numara, Türkiye cep numarasıyla çakışır: hatalı 409 | `0005:94` | `+55XXXXXXXX` sonra `+90` + aynı rakamlar | `12_personel` B-46 | Normalize `+` işaretini ayırsın (veri) |
| B-47 | `kilitli` hesap pasif + aktif ile kilitten çıkar. Bugün `kilitli` yazan kod yok | `apps/api/src/servis/personel.ts:126,143` | Kilitli hesap: aktifleştir 400; pasifleştir, aktifleştir 200 `aktif` | `12_personel` B-47 | Önceki durum korunsun ya da kilitli pasifleşmesin (backend) |
| B-48 | `1234567890`, `aaaaaaaaaa`, `qwertyuiop`, 10 boşluk kabul ediliyor. Politika kararla uyumlu, zayıf | `packages/shared/src/personel.ts:59-72` | Davet kabulünde deneyin | `12_davet` B-48 | Yaygın parola listesi ve yalnız boşluk reddi. Pilot öncesi (ürün, backend) |
| B-49 | DB, telefonsuz yeni `aktif` hesabı reddetmiyor. Karar 09 sapma olarak yazıyor. Uygulamada böyle yol yok | `0011:41-42` | Doğrudan `INSERT` | `12_sms` B-49 | Faz 1 hesap açmadan önce `BEFORE INSERT` tetikleyici (veri) |
| B-50 | Asılı sağlayıcı giriş isteğini tutuyor: 12 sn'de yanıt yok. Karar 09 zaman aşımını adaptöre bırakıyor. **Adaptör kabul ölçütü** | `apps/api/src/oturum/kod-gonderici.ts:69` | `12_qa_sunucu` `QA12_MOD=asili` | `12_sms` B-50 | Zaman aşımı `SmsKodGonderici` içinde olsun (backend) |
| B-54 | Giriş işlemi başladıktan sonra alınan rol, `/oturum/kod` yanıtında bir kez görünür. Sunucu yetki vermez | `apps/api/src/depo/pg-oturum.ts:86`, `0007:67-76` | Madde 7 | `12_yaris` B-54 | Görünümde `clock_timestamp()` (ayrı migrasyon) ya da yanıtı işlem sonrası okuma (veri) |

### Risk ve karar

- **Denetim ayrıntısını okuma iz bırakmıyor** (`apps/api/src/servis/denetim.ts:87`; `12_izin_denetim` A3 ölçtü). Gerekçe kişi verisi içerebilir. Karar 08 ve 09 bunu açık bırakıyor. Öneri: ayrıntı okumasını denetime yazın. Karar: kullanıcı, KVKK [DOĞRULA].
- **Yönetici, Personel ekranını göremez ama denetimden personel olaylarını, hedef kimliğini, rol kodlarını ve gerekçeyi okur.** Karar 04/10 ve 13 ile uyumlu. Kusur değil; kullanıcı bilmeli.
- **Belirteci gören Süper, parolayı davetliden önce belirleyebilir.** Girişte SMS kodu onu durdurur, davetli hesabı kullanılmış bulur, denetimde `personel.davet_kabul` kalır (kod okuma, ayrı denemedim).
- **SMS maliyeti:** Parolayı bilen tek IP'den 15 dakikada 10 SMS üretir (ölçüldü). Başarılı giriş sayaçları sıfırlar. Hesap başına SMS kotası adaptörle gelmeli.

## İstenen maddelerin sonuçları

### (1) Personel: dayandı, açık B-42, B-43, B-47
7 rol ve anonim tüm uçlarda reddedildi. Yeniden doğrulama: yok, yanlış, başka oturum, 6 dakika eski hepsi 403, etki yok. Kendi rolü ve kendini pasifleştirme: büyük harf ve yüzde kodlu kimlik reddedildi.

**Son Süper yarışı:** İki Süper karşılıklı pasifleştirme 8 turda hiç ikisi birden başarılı olmadı. Üçlü döngü (rol alma + pasifleştirme) 6 turda en az biri kaldı. Bu sayılar olasılıksal; deterministik kanıt madde 7'de.

**IDOR:** Öğrenci, veli, öğretmen, bilinmeyen, biçimsiz, rolü bitmiş, silinmiş kimlik aynı 404 (ilk dördünde bayt bayt); listede yok, satır ve denetim değişmedi. Personel + öğretmen hesabında öğretmen rolü listede görünmüyor ve korunuyor.

**Yinelenen:** Öğrenci e-postası ile personel e-postası aynı 409, hesap türü sızmıyor; beş telefon biçimi yakalandı, satır oluşmadı. **Atomiklik:** Denetim yazılamayınca beş yazma da 500, hepsi geri alındı, belirteç dönmedi, günlükte e-posta ve gerekçe yok. **Sürüm:** 10 paralel PUT'ta 1 başarı, 9 `CAKISMA`, tek denetim. **Girdi:** 31 kaçak gövde ve 5 ham gövde 400, 500 yok, ek alan geçmiyor. Pasifleştirme oturumu hemen kesiyor, aktifleştirme eski oturumu diriltmiyor.

### (2) Davet: dayandı, açık B-44, B-48
**Belirteç:** 256 bit base64url (`randomBytes`, kod okuma + biçim testi; tahmin denemesi anlamsız, koşmadım). Tabloda yalnız SHA-256, özet belirteç yerine geçmiyor. **Tek kullanım ve süre:** Kullanılmış, süresi dolmuş, yenilenmiş, pasif, silinmiş: bilinmeyenle bayt bayt aynı 401; neden yalnız denetimde. **Yarış:** 8 paralel kabulde tek 204, yalnız kazananın parolası çalışıyor. Pasifleştirme ve yenileme yarışlarında ara durum yok (hangi sonucun kaç kez çıktığını saymadım). Pasif + aktif sonrası eski belirteç ölü.

**Parola sıfırlama kapısı değil:** Aktif, pasif, kilitli hesaba yeni davet 400, parola değişmedi. **Hız:** 21. istek 429 + `Retry-After`; sahte `X-Forwarded-For` atlatamadı; denetimde tek satır. **Politika:** 9 karakter, e-posta, yerel bölüm, büyük harf ve tam genişlik yazım reddedildi; ihlal belirteci harcamıyor; 1024 karakter girişte çalışıyor, 1025 400. Kabul oturum açmıyor.

**Sızıntı:** Belirteç ve parola tablo, denetim, sunucu günlüğünde yok. Gerçek Edge'de web ve mobilde belirteç hiçbir istek URL'sinde, Referer'da, `localStorage`, `sessionStorage`, çerez, `history.state`, DOM'da yok; yükleme sonrası adres temiz; şifre `value`da yok. **Nginx:** `/davet` API listesinde değil, kabuğa düşüyor, günlük biçiminde sorgu ve Referer yok, `no-referrer` var (yalnız dosya okuma, gerçek Nginx yok).

### (3) İzinler: birebir
`rol_izin`, karar 04/10-12 ve 16'dan elle yazılan tabloyla ve PLAN 3 metninden ayrıştırılan seviye tablosuyla (11 alan, 5 rol) aynı; personel dışı rol bu izinleri almıyor. 5 personel rolü gerçek oturumla: menü (`webMenusu`), mobil sekmeler ve sunucu aynı kararı veriyor. Yönetici: `/personel` 403, menüde yok, adresten gidince "erişim izniniz yok" (web ve mobil, Edge). Süper'de mobil Menü'de Personel var.

Not: "Raporlar" tek kalem, iki izinden biri yeter. Karar 16 "her menünün kendi izni" diyor; rapor içerik ayrımı ekran gelince sınanmalı.

### (4) Denetim ayrıntısı: dayandı
Gerekçe yalnız ayrıntıda; listede, aramada, günlükte, `once/sonra`da yok. 8 alanlı izin listesi: IP, cihaz, ham `once/sonra`, e-posta özeti yok. 17 kurcalanmış kimlik aynı 404, 500 yok. Yönetici okur; Finans, Planlama, Destek 403; anonim 401. Uygulama rolü denetimi silemez ve değiştiremez, `personel_davet` satırını silemez, özetini değiştiremez. Okuma izi: yukarıdaki risk.

### (5) SMS: numaralandırma açmıyor, açık B-49, B-50, B-55
Sağlayıcı hatasında yanıt başarıyla aynı 200 ve aynı alanlar; `oturum.kod_gonderilemedi` denetimde; telefon, kod, sağlayıcı iletisi günlükte ve denetimde yok. Bu dala yalnız parolayı bilen ulaşır. Telefonsuz, biçimsiz, sabit hatlı hesap doğru parolayla parolasız hesapla aynı 401; kod ve SMS üretilmiyor; bilinmeyen e-postayla süre farkı 80 ms altında (kaba, 5 ölçüm).

Üretimde sağlayıcısız açılış: `production`, tanımsız, `Production`, `staging`, `dev` hepsi açılmadı, çıktıda bağlantı adresi yok. Telefon tablosu (10 geçerli, 20 geçersiz biçim) doğru; geçerlilerin DB anahtarı aynı.

**0011 yeterli mi:** Faz 0 için evet: uygulamanın tek hesap açma yolu telefon istiyor, davet bekleyen hesap ve boşaltma DB'de korunuyor, eski satır güncellenebiliyor. Faz 1 için hayır: B-42, B-43, B-49, B-55 kapanmadan hesap açan yeni servis yazılmamalı.

### (6) Randevu: temiz
Kaynakta `paraIade`, `IADE_TALEBI_VAR`, "para iadesi" kalmadı (test dosyaları hariç, e2e dahil tarandı); "Hakkımı geri ver" web ve mobilde duruyor. Ekranı tarayıcıda açıp bakmadım. Paketlerim ekranı henüz yok, karar 04/15'in yeni giriş noktası Faz 2 işi.

**Veli alan filtresi: KARAR YOK, UZMAN VARSAYIMI.** Karar 04/16 yalnız "sunucuda alan filtresi" diyor; Destek'e açık iletişim ve Finans'a maske backend'in yorumu, kullanıcıya sorulmalı. Karar 04/1 ile çelişmiyor: Destek ve Finans doğum tarihi almıyor, Planlama ve diğer türler kayıt almıyor, beklenmeyen alan geçmiyor. **İşlev hiçbir uca bağlı değil** (test ediyor): "uygulanıyor" denemez.

### (7) Yarış: `clock_timestamp()` yeterli; görünüm gerçek açık değil
**Düzeltme:** Kilitler elle tutuldu, istek `pg_locks`te beklerken kendisinden sonra başlayan işlem değişiklik yazdı. Sonuç deterministik: rolü alınan aktör 403, son Süper sayımı 400, kapanan davet 401 ve parola yazılmıyor. Hepsi işlem bazlı `now()` ile delinecek sıralamalar. Düzeltme yazma ve davet yollarında yeterli.

**`kullanici_yetki`:** Görünümün iki kullanıcısı var. `oturumCoz` (`pg-oturum.ts:54`) işlem dışı tek deyim: rol bitince sonraki istek izni kaybediyor (10 turda sınandı). `kullaniciOzeti` (`:86`) `kodDogrula` işlemi içinde: `now()` tuzağı burada gerçekten oluşuyor, kanıtlandı. Etkisi sınırlı (B-54): yanıtta bir kez eski rol, sonraki istekte izin yok, `/ayarlar` 403. Son rol alınırsa açık oturum satırı oluşuyor ama 401 alıyor, rol geri verilince de dirilmiyor (`0008` tetikleyicisi; doğrudan `UPDATE` ile sınandı). **Yetki yükselmesi üretemedim.**

Kod okuma: `0008:50` aynı `now()` kullanımını taşıyor; paralel iki rol bitişinde iptal atlanabilir. Yukarıdaki güvenceler nedeniyle etkisiz gördüm, ayrı üretmedim. Yeni işlem içi yetki okuması eklenirse aynı tuzak geçerli.

### 02a7885 düzeltmeleri: üçü de doğrulandı
- **B-18 kapalı.** 12 en kötü 1 MiB girdi: en kötü `/saglik` 228 ms, en uzun istek 277 ms (önceki 3,7-12 sn). 8 paralel: 900 ms. Karar 08'in 173/150 ms ölçümünden yüksek, sınırın altında. 51 sütun, 5001 satır, 201 karakter doğru hatayı veriyor.
- **B-20 kapalı, karar 08'deki sınırla.** İş 4 kilit süresi sürerken 5 tekrar 409, iş tek, yeniden oynatma ilk yanıt (kilit 900 ms; 60 sn ile koşmadım). Süreç ölünce yeniden deneme işi **baştan yapıyor** (ölçüldü): ödeme ve hak rotalarında tekil anahtar şartı sürüyor.
- **B-33 kapalı.** 61. istek 429 `COK_ISTEK`; dosya hatası da sayılıyor; aşan istek kayıt açmıyor; denetim tek satır; başka kullanıcı etkilenmiyor; sahte IP atlatmıyor.

## Pilot engelleri (MVP-A, Faz 0 kararından ayrı)

- Açık kararlar: SMS sağlayıcı sözleşmesi ve adaptörü (B-50 kabul ölçütü, kota), hukuk ve muhasebe görüşü.
- B-43, B-51, B-53, B-55; B-48 pilot öncesi değerlendirilmeli.
- Parola sıfırlama yok (karar 09 açık iş 5): parolasını unutan için yol yok. Bu rapor yeniden test etmedi; kod okumasıyla uç yok.
- Üretim yedeği, WAL, aylık geri yükleme testi (karar 04/8), gerçek Nginx + TLS sınaması, `sistem.idempotency_temizle` zamanlaması (karar 08 açık iş 3).
- Veli filtresi varsayımı ve denetim okuma izi için kullanıcı/KVKK kararı.

## Denenmeyenler

- 248 testlik paket, e2e, `tests/pg`, `01`-`11`, migrasyon `down`; `akademi_dev`e 0011 uygulanmış mı (bağlanmam yasaktı).
- Gerçek Nginx/TLS; gerçek SMS sağlayıcısı (sahte sağlayıcıyla `SmsKodGonderici`); çok süreçli API; yük testi.
- `/davet`'in service worker ile üretim derlemesinde açılması (`11_sw_gercek` bu yolu içermiyor, testlerim dev sunucuda). `/personel` SW dışlaması yalnız kod okumayla.
- Adres çubuğunun **ilk boyamadan önce** temizlendiği: ölçümüm bunu güvenilir ayırmıyor, yalnız yükleme sonrası temizliği kanıtlar. Tarayıcı geçmişi, eşitleme, pano geçmişi.
- Personel ekranında tarayıcıdan ekleme, rol değiştirme akışı (yalnız erişim ve menü denendi; akış lider e2e'sinde olduğu söyleniyor, koşmadım).
- XSS taraması (`dangerouslySetInnerHTML` aranmadı); Safari, iOS, Android, Capacitor; mobil = Edge emülasyonu; ekran okuyucu; mavi ton taraması yeni ekranlarda.
- Kaynak sahipliği (veli yalnız kendi çocuğu): veri ucu yok, Faz 1.

## Dosyalar

- `tests/guvenlik/`: `12_yardimci.mjs`, `12_qa_sunucu.ts`, `12_personel`, `12_davet`, `12_izin_denetim`, `12_sms`, `12_yaris`, `12_onceki_duzeltmeler`, `12_randevu_veli_kaynak`, `12_tarayici_davet` (`.test.mjs`).
- `tests/guvenlik/*.test.mjs` deseni bu dosyaları da içerir: `--test-concurrency=1` ile koşun; `12_tarayici_davet` Edge ister, `12_yaris` test süresince `dogrulama_kodu`na geçici tetikleyici koyar, `12_personel` Süper rollerini bitirir ve geçici `REVOKE` uygular. Yalnız `akademi_test_qa`.
- Üretim kodu, migrasyon, mevcut test değiştirilmedi. Commit yapılmadı.

## Son karar

Tarih: 2026-11-06. Dal: `faz-0-temel`, 630c0bb üstüne commit edilmemiş değişiklikler. Bu bölüm, raporun başındaki "onay verilmedi" kararının yerine geçer.

**Faz 0 kapsamı (PLAN 15 ve karar 17) için "bitti": EVET.** Dört engel de kapandı. Yeni Faz 0 engeli yok. Aşağıdaki dört yeni bulgu Düşük; kararı etkilemez.

Onayın sınırları:
- `scripts/yedek.mjs` hâlâ git dışı (izlenmiyor), `PLAN.md` ve karar 04 değişiklikleri commit edilmedi. Onay çalışma ağacı içindir; commit edilmeden teslim sayılmaz.
- Regresyon paketlerini bu turda ben koşmadım (bkz. "Koşulmayanlar"). Onay, düzeltilen dört madde ve aşağıdaki koşumlara dayanır.

### Engeller

| No | Sonuç | Kanıt |
|---|---|---|
| B-42 | **Kapalı.** Sabit hatlı Süper artık sayılmıyor: A'nın B'yi pasifleştirmesi 400. Sayım JS `telefonNormalize` ile, girişle aynı işlev. Kilit sırası korunmuş: danışma kilidi, aktör izni, hedef satır kilidi, sonra sayım; `clock_timestamp()` duruyor. Giriş kuralıyla tam aynı değil: kalan fark B-56 | `12_personel` B-42 geçti; yarış için `12_personel` karşılıklı pasifleştirme geçti, kilit kod okuma. `12_yaris` koşulmadı |
| B-44 | **Kapalı, web ve mobil.** Hata ekranında yeni bağlantı form açıyor. Form açıkken yeni bağlantı: iki şifre alanı boşalıyor, adres temiz, `history.state`, depolama ve DOM'da belirteç yok, geri ve ileri tuşu belirteci getirmiyor, gönderim yeni daveti harcıyor, eski davet dokunulmamış kalıyor. Boş parça (`#`): açık form ve belirteç korunuyor, taze açılışta "Bağlantı kullanılamıyor". Kalan yarış: B-57 | `12_tarayici_davet` 8/8; ek tek seferlik deneme F ve E, Edge ile web ve mobil geçti |
| B-45 | **Kapalı.** `hooks.tsx:35` "Açık oturumları sürer, yeni yetkilerle çalışır" diyor; davranış ve karar 09 ile aynı (`/oturum/ben` 200, en az bir rol zorunlu olduğu için son rol tetikleyicisi çalışmaz). Pasifleştirme metni (`:41`) de doğru. Web ve mobil aynı metni kullanır | `12_personel` B-45 geçti. Test yalnız eski cümlenin yokluğuna bakıyor, yeni metni ben okudum; ekranda açıp bakmadım |
| B-52 | **Kapalı, karar 17 kapsamında.** Yalnız yerel adres kabul ediliyor; parola komut satırında ve çıktıda yok, yalnız alt süreç ortamında; veritabanı adı biçimle sınırlı. Geri yükleme yalnız sabit adlı geçici veritabanına gidiyor, `--clean` yok, kaynak veritabanı yalnız okunuyor. `yedek/` ve `*.dump` git dışı (`git check-ignore` ile doğrulandı) | Aşağıdaki koşum |

**`dogrula` kanıt mı:** Karar 17'deki "geri yükleme denemesi" için evet, tam geri yükleme güvencesi için hayır. Yedeği gerçek sunucuda hatada durarak yüklüyor. Çıktısı bağımsız sayımla aynı: `akademi_dev` üzerinde 20 tablo, 272 satır, 11 migrasyon, `db/migrations` içinde 11 dosya. Yarıya kesilmiş dosyayı reddetti (çıkış 1). Yalnız satır sayısına bakar: içerik değişimini yakalamaz. Sahiplik ve izinler yüklenmez, yani uygulama rolüyle çalıştığını göstermez. Sayım farkında başarı bildirir (B-59). Dump'ta parola özetleri ve telefonlar şifresiz durur. Bunlar sunucu yedeğinde (pilot öncesi) çözülmeli. `12_randevu_veli_kaynak` içindeki B-52 testi yalnız metin taraması; kanıt olarak saymadım.

### Yeni bulgular (hepsi Düşük, Faz 0 engeli değil)

| No | Bulgu | Yer | Yeniden üretme | Neden engel değil, öneri (sahip) |
|---|---|---|---|---|
| B-56 | E-postası `NULL` Süper giriş yapamaz ama son Süper sayımında sayılır | `apps/api/src/depo/pg-personel.ts:72-79`; giriş `pg-kullanici.ts:23`; sütun boş olabilir `0001_kimlik.up.sql:14` | Süper A'nın e-postası SQL ile `NULL` yapılır: giriş 401. A, B'yi pasifleştirir: 200 (ölçüldü). Giriş yapabilen Süper kalmaz | API e-postasız personel açmaz, yalnız elle SQL; karar 09'un listesinde e-posta yok. Sorguya `k.eposta IS NOT NULL` eklensin, Faz 1 hesap açmadan önce (backend) |
| B-57 | Eski davet isteği yoldayken gelen yeni bağlantı kaybolur | `apps/web/src/features/davet/hooks.tsx:77-79`: yanıt, o an geçerli belirteci siler | Geçersiz A ile gönder, yanıt beklerken aynı sekmede geçerli B aç, A 401 dönsün: "Bağlantı kullanılamıyor" (web ve mobil, istek geciktirilerek ölçüldü). A başarılıysa `:74-75` aynı şekilde `/giris`e gider (kod okuma) | Zamanlaması dar; aynı bağlantı yeniden açılınca form geliyor (ölçüldü). Yanıt, isteğin kendi belirteciyle eşleşmiyorsa yok sayılsın (frontend) |
| B-58 | `dogrula` hata yolunda geçici veritabanını silmiyor; `finally` çalışmıyor | `scripts/yedek.mjs:21-24` (`process.exit`), `:102-118` | Kesik dosyayla `dogrula`: çıkış 1, `akademi_yedek_dogrulama` kalıyor (0 → 1, ölçüldü). Sonraki geçerli `dogrula` siliyor (1 → 0, ölçüldü) | Yerel sunucu, aynı veri zaten `akademi_dev`de, yeni erişim açmıyor. Başlık yorumundaki "geçiciyi siler" hata yolunda yanlış. `dur` `try` içinde `throw` etsin, kapanışta `process.exitCode` kullanılsın (devops) |
| B-59 | Sayım farkında `dogrula` çıkış 0 ve "Geri yükleme başarılı" der | `scripts/yedek.mjs:108-115` | `akademi_dev` yedeğini `akademi_test_qa_*.dump` adıyla kopyala, `dogrula`: 9 tablo farklı UYARI, "başarılı", çıkış 0 (ölçüldü) | Uyarı yazıyor; canlı veri yedekten sonra değişebileceği için yerelde kabul edilebilir. Aylık otomatik deneme bunu kullanamaz: yedek anında sayım kaydı alınsın, fark hata olsun (devops, pilot öncesi) |

### Ne çalıştırıldı, gerçek sonuçlar

Sırayla, aynı anda değil. 3001 ve 5175'e dokunulmadı, bitişte ikisi de dinliyor; 3199 ve 5298 kapalı.

| Komut | Sonuç |
|---|---|
| `node scripts/yedek.mjs al` | Çıkış 0, 79779 bayt, 185 öğe. Dosya `yedek/` içinde duruyor |
| `node scripts/yedek.mjs dogrula <dosya>` | Çıkış 0, 20 tablo, 272 satır, 11 migrasyon, uyarı yok, geçici veritabanı silindi. Önce ve sonra bağımsız sayım aynı: 20 / 272 / 11 |
| `dogrula`, yarıya kesilmiş kopya | Çıkış 1 (B-58) |
| `dogrula`, başka adla kopya | Çıkış 0 + UYARI (B-59) |
| `node tests/pg/sifirla.mjs` | Çıkış 0 |
| `12_personel` | 19 test: 16 geçti, 0 başarısız, 3 todo (B-43, B-46, B-47) |
| `12_tarayici_davet` | 8 test: 8 geçti, 0 başarısız, 0 todo |
| `12_randevu_veli_kaynak` | 9 test: 7 geçti, 0 başarısız, 2 todo (B-51, B-53) |
| Tek seferlik ek deneme, repo dışı, `akademi_test_qa` | 7 test: 4 geçti (F, E web ve mobil), 3 başarısız ve bu bilinçli (R web, R mobil: B-57; API: B-56). Çıkış 1 |

**Koşulmayanlar:** `12_davet`, `12_izin_denetim`, `12_sms`, `12_yaris`, `12_onceki_duzeltmeler`, `tests/guvenlik` `01`-`11`, `tests/pg`, `pnpm test`, `pnpm db:test`, `pnpm e2e`. Son sonuçları önceki koşumlardır, bu düzeltmelerden sonra doğrulamadım. `.env.local` içinde `POSTGRES_SUPERUSER_PASSWORD` ile salt okunur sayım yaptım; değer yazılmadı. Sunucu yedeği, gerçek geri yükleme sonrası uygulamanın çalışması denenmedi.

### Pilot engelleri (MVP-A, bu kararı etkilemez): 12 madde

1. SMS sağlayıcı sözleşmesi ve adaptörü (B-50 zaman aşımı, hesap başına kota)
2. Hukuk ve muhasebe görüşü
3. B-43 telefon ve e-posta düzeltme
4. B-51 kabuk CSP
5. B-53 üretimde ilk Süper
6. B-55 kendi numarası olmayan öğrenci
7. B-48 parola zayıflığı (değerlendirilecek)
8. Parola sıfırlama (karar 09 açık iş 5)
9. Sunucu yedeği: WAL, ikinci sağlayıcıda şifreli kopya, aylık otomatik deneme, RPO 15 dk / RTO 2 saat (karar 8 ve 17)
10. Gerçek Nginx ve TLS sınaması
11. `sistem.idempotency_temizle` zamanlaması
12. Veli alan filtresi varsayımı ve denetim okuma izi için kullanıcı/KVKK kararı

Faz 1 başlamadan: B-56 (B-42'nin kalanı), B-43, B-49, B-55 hesap açan servis yazılmadan önce kapanmalı.
