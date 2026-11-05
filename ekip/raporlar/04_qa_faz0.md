# QA Faz 0 raporu: gerçek PostgreSQL testleri ve kod incelemesi

Hazırlayan: qa-security-engineer. Tarih: 2026-11-05. Üretim koduna (apps, packages, db, scripts) dokunulmadı; yalnız `tests/pg/` eklendi. Parola/URL hiçbir yere yazılmadı.

## 1. Ne çalıştırdım

Ortam: PostgreSQL 18.6 (Windows, UTC, `max_connections=100`), veritabanı `akademi_test_qa`. Şema `scripts/migrate.mjs down --to 0000 --yes` -> `up` -> `db/grants/akademi_app.sql` (migrate rolüyle) ile sıfırdan kuruldu; `down/up` döngüsü hatasız çalıştı.

Çalıştırma:
```
node tests/pg/sifirla.mjs              # şemayı sıfırdan kurar (yalnız akademi_test_qa; ad dışı DB'de durur)
node --test "tests/pg/*.test.mjs"      # tüm testler
```
Not: Node 24'te `node --test tests/pg` (dizin) çalışmıyor ("tests\pg" dosya sanılıp hata veriyor); glob kullanın. Testler benzersiz kimlik kullanır, dosyalar arası sıfırlama gerekmez; `QA_SIFIRLA=1` yalnız tek dosya çalıştırırken kullanın (paralel dosyalarda yıkıcıdır). Hazırlık (`semaHazir`) advisory lock altındadır.

Dosyalar: `tests/pg/yardimci.mjs`, `sifirla.mjs`, `01_yetki`, `02_hak_defteri_yaris`, `03_veli_siniri`, `04_eposta_tekillik`, `05_sema_degismezleri` (.test.mjs).

## 2. GERÇEK sonuçlar

Üç ardışık tam koşu (biri şema sıfırlanmış, ikisi mevcut veriyle): her seferinde aynı sonuç.

| Toplam | Geçti | Kaldı (fail) | Todo (bilinen boşluk, kasıtlı kırmızı) |
|---|---|---|---|
| 54 | 43 | 0 | 11 |

"Todo" = beklenen doğru davranışı yazan, bugün başarısız olan test (node:test `todo`; koşuyu kırmazlar ama her koşuda "⚠" görünür). Bunlar hata sayılmıştır, aşağıda B-1 .. B-12 olarak listeli. Başarılı gösterilen hiçbir şey yok: todo testlerin tamamı gerçekten başarısız olduğu gözlenerek doğrulandı.

Dosya bazında:
- 01 yetki: 14 test; 13 geçti, 1 todo (B-6).
- 02 yarış: 10 test; 8 geçti, 2 todo (B-1, B-2).
- 03 veli sınırı: 10 test; 9 geçti, 1 todo (B-10).
- 04 e-posta: 7 test; 5 geçti, 2 todo (B-5, B-9).
- 05 şema değişmezleri: 13 test; 8 geçti, 5 todo (B-4, B-7, B-8, B-11, B-12).

### Geçen kritik garantiler (kanıtlandı)
1. `akademi_app` süper kullanıcı değil; createrole/createdb/bypassrls/replication yok; başka role üye değil; hiçbir tablo/şema/fonksiyonun sahibi değil; SECURITY DEFINER fonksiyon yok.
2. `hak_defteri` ve `denetim_kaydi`: app rolüyle UPDATE/DELETE/TRUNCATE `42501` ile reddedildi; INSERT/SELECT çalıştı. İkinci kilit: tablo sahibi `akademi_migrate` bile tetikleyiciyle (`23001`) UPDATE/DELETE/TRUNCATE yapamıyor.
3. Şema altında (kimlik, kisi, sistem, paket, public) CREATE TABLE/FUNCTION/VIEW/SCHEMA, DROP, ALTER, `DISABLE TRIGGER`, `SET session_replication_role`, `SET ROLE`, `CREATE ROLE`, `COPY PROGRAM`, `pg_read_file`, `CREATE EXTENSION` reddedildi. `public.sema_gecmisi` app'e kapalı. (Yetkisiz rolde `GRANT` hata değil uyarı verir; sonuçta yetki değişmedi, doğrulandı.)
4. Aynı randevu için 100 paralel `kullanildi`: tam 1 başarılı, 99 `23505`, bakiye 9. (Havuz 70 bağlantı; 100 istek aynı anda yola çıktı, `max_connections=100` nedeniyle 100 ayrı bağlantı açılamadı.)
5. Bakiye 3: 20 paralel -> tam 3 başarılı, 17 `23514`; 100 paralel -> yine 3; koşan toplam hiçbir an negatif değil. Kullanıldı/düzeltme/sure_sonu karışık yarışta yalnız 1 başarılı. Tek INSERT'te 5 satır (bakiye 3) ifade bütünüyle reddedildi. 10 pakette 60 paralel: 20 başarılı, kilitlenme (40P01) yok.
6. `idem_anahtari` ile 50 paralel aynı anahtar: 1 satır. Aynı `iptal_id`+tür 20 paralel: 1.
7. Veli sınırı: 5 paralel bağlantı -> tam 2 aktif; 25 tur tekrar hiç ihlal yok; paralel yeniden etkinleştirme (UPDATE) -> tam 2; aynı veli 10 paralel -> 1; 10 öğrenci x 3 veli -> her biri 2, kilitlenme yok.
8. E-posta: 20 büyük/küçük harf varyantı paralel -> tam 1 kayıt; 40 istekte yanlış pozitif yok (20 farklı adres kabul); boşluk/`@`'sız adres reddedildi; NULL e-posta serbest; `I`==`i` çakışır, `İ` (U+0130) ayrı (uygulama normalize etmeli).
9. `yas_sinifi` DB fonksiyonu 13/18 sınır günleri, yıl sonu ve 29 Şubat (1 Mart'ta yaş alır) için TS kuralıyla uyumlu.
10. Hak defteri CHECK'leri (yön, adet 0, neden, randevu zorunlu, int32 taşması), FK, bakiye görünümü doğru.

## 3. Bulunan hatalar (önem sırasıyla)

### B-1. Yüksek. Aynı ödeme için çift hak: DB yalnız `idem_anahtari` varsa korur (PLAN 14, madde 1)
`db/migrations/0004_paket.up.sql:84` (`idem_anahtari text UNIQUE`, NULL serbest) ve 0004'te `odeme_id` için benzersizlik yok. Test: anahtarsız 20 paralel `verildi` (aynı `odeme_id`) -> 20 satır eklendi, bakiye 200. Korumak uygulamanın anahtarı hiç unutmamasına bağlı; webhook tek hata ile para kaybettirir.
Düzeltme: `CREATE UNIQUE INDEX ... ON paket.hak_defteri (odeme_id) WHERE tur = 'verildi'` (ve `odeme_id IS NOT NULL` zorunluluğu `verildi` için CHECK ile). (Test: 02, "AYNI ODEME ... idem anahtari OLMADAN".)

### B-2. Yüksek. Hak bakiyesi REPEATABLE READ / SERIALIZABLE işlemde negatife düşüyor
`db/migrations/0004_paket.up.sql:100-111` (`hak_bakiye_negatif_olmasin`): toplam, işlemin eski anlık görüntüsünden okunur; `FOR UPDATE` yalnız kilitler, yeni satırları göstermez. Gerçek koşu: bakiye 1; işlem A `REPEATABLE READ` açıp bir sorgu çalıştırdı, B son hakkı harcayıp commit etti, A da harcadı -> **bakiye -1** (SERIALIZABLE'da da -1; 40001 çıkmadı). Varsayılan READ COMMITTED'da güvenli, ama API/Drizzle/pg-boss herhangi bir yerde RR/SERIALIZABLE açarsa defter bozulur.
Düzeltme: tetikleyicide `IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE` (hızlı); ya da bakiye kontrolünü paket satırında tutulan kilitli sayaçla/yeniden-okuma ile (`SELECT ... FOR UPDATE` sonrası yeni görüntü) yapmak. Ayrıca kod standardı: hak defterine yazan işlemler READ COMMITTED olmalı (CLAUDE/backend notu).

### B-3. Yüksek. Paylaşılan paket `HakSatiri` sözleşmesi DB ile uyuşmuyor (entegrasyonda `bakiyeHesapla` patlar)
`packages/shared/src/hak-defteri.ts:27-35` adedi işaretsiz ister ("yön türden gelir"), DB `adet` işaretlidir (`kullanildi` -1). DB satırı doğrudan verilince: `kullanildi adet=-1` -> `RangeError: kullanildi adedi pozitif olmalı` (denendi). `fark` DB'de işaretli serbest, TS'de yalnız pozitif (`fark adet=-1` -> RangeError). `iade.ts` aynı fonksiyonu kullanır; gerçek defterle iade hesabı çalışmaz. Birim testler (`shared.test.ts`) işaretsiz girdiyle geçtiği için fark yakalanmadı.
Düzeltme: tek anlam seç. Öneri: TS DB'yi izlesin (`adet` işaretli; `bakiyeHesapla = sum(adet)`, yön doğrulaması ayrı `satirGecerliMi`). Gerçek-DB'den okunan satırlarla bir sözleşme testi ekle.

### B-4. Orta. `kisi.yas_sinifi` varsayılan referansı `current_date` (sunucu UTC) ve TS tarafı UTC bileşenleri
`db/migrations/0002_kisi.up.sql:23` ; `packages/shared/src/yas.ts:11-12` (Date için `getUTC*`). Türkiye UTC+3: 00:00-03:00 TR arası 18./13. yaş günü 3 saat geç işler; yani reşit olan kişide veli erişimi ve çocuk yetkileri gece yarısı sonrası 3 saat eski sınıfla karar verir (PLAN/QA İtiraz 7 "her istekte hesaplanır" ile çelişen pencere). Test kanıtı: aynı doğum tarihi iki oturum saat diliminde farklı sınıf döndü.
Düzeltme: fonksiyon varsayılanı `(now() AT TIME ZONE 'Europe/Istanbul')::date`; TS tarafında `bugunTR()` yardımcı ve `Date` girdisini TR gününe çeviren yol; sınır testleri sahte saatle (23:59:59/00:00:00 TR).

### B-5. Orta. Telefon tekilliği ve biçimi yok
`0001_kimlik.up.sql` `telefon text`: aynı telefon iki hesapta (test). QA 2.1 "çift kayıt (aynı telefon/e-posta) engellenir" ve WhatsApp doğrulama kodu bu alana dayanır; yanlış alıcıya WhatsApp riski. Düzeltme: normalize (E.164) + `UNIQUE (telefon) WHERE telefon IS NOT NULL` (veli birden çok çocuk, kardeşlerde aynı veli telefonu için tasarım kararı gerekir: tekil hesap/telefon veli hesabıdır, öğrencide değil). Karar: lider/product.

### B-6. Orta. Uygulama rolü yetki kataloğunu değiştirebilir
`db/grants/akademi_app.sql:5`: `ALL TABLES IN SCHEMA kimlik` -> `kimlik.rol`, `izin`, `rol_izin` üzerinde INSERT/UPDATE/DELETE (test: üçü de true). Uygulamadaki bir SQL enjeksiyonu/hata matrisi (rol_izin) yeniden yazıp yetki yükseltebilir; `kullanici_rol` yazımı uygulamanın işi, katalog değil. Düzeltme: `REVOKE INSERT, UPDATE, DELETE ON kimlik.rol, kimlik.izin, kimlik.rol_izin FROM akademi_app` (tohum/ayar migrasyonla). Aynı mantıkla `kisi.veli_ogrenci`/kimlik silmeleri (`DELETE` yetkisi) için soft-delete politikası gözden geçirilmeli.

### B-7. Orta. DB, paket durumu/süresine bakmadan hak harcamaya izin veriyor
Tetikleyici yalnız toplam > 0 diyor; `durum='iptal'` (veya `beklemede`, `suresi_doldu`, `bitis_at` geçmiş) pakette `kullanildi` kabul edildi (test). Worker gecikmesi veya servis hatasında süresi dolmuş/ödemesi onaylanmamış hak harcanır. Düzeltme: tetikleyiciye `durum='aktif' AND now() BETWEEN baslangic_at AND bitis_at` kontrolü (telafi/iade/düzeltme/sure_sonu hariç, yalnız `kullanildi`/`aktarim_cikis`). En azından servis katmanı testi zorunlu.

### B-8. Orta. Gelecek doğum tarihi kabul ediliyor
`0002_kisi.up.sql:18` CHECK yalnız alt sınır. Gelecek tarihte `yas_sinifi` `yas_13_alti` döner (TS `RangeError` atar). Düzeltme: `dogum_tarihi <= current_date` (CHECK'te `current_date` kullanmak dump/restore'da sorun çıkarır; tetikleyici veya servis doğrulaması + sabit makul üst sınır `< '2100-01-01'` hızlı çözümdür). Servis testi ekle.

### B-9. Düşük. E-posta NFC/NFD eşdeğeri DB'de yok
`lower(eposta)` indeksi; `josé` ile `josé` ayrı hesap (test). Uygulama NFC normalize edecek diye karar verilmiş; DB ikinci kilit yok. Öneri: uygulamada NFC+küçük harf zorunlu ve test; DB'de ASCII dışı için `CHECK (eposta = normalize(eposta, NFC))`.

### B-10. Düşük. Veli kendi öğrenci profilinin velisi olabiliyor
`veli.kullanici_id = ogrenci_profili.kullanici_id` engeli yok (test). 13+ çocuk kendi velisi olup kendi ödeme/yönetim yetkisini genişletebilir. Düzeltme: `veli_ogrenci` tetikleyicisine "veli kullanıcısı = öğrenci kullanıcısı olamaz" kontrolü.

### B-11. Düşük. `ogrenci_paketi` satırı hak hareketi sonrası değiştirilebilir
`akademi_app` UPDATE yetkili; `net_tutar_kurus`, `ders_sayisi_anlik`, `bitis_at` sonradan değişebilir (iade tutarı bunlara dayanır). Düzeltme: bu kolonlar için "ilk hak satırı sonrası değişmez" tetikleyicisi veya kolon bazlı GRANT UPDATE (yalnız `durum`).

### B-12. Düşük/Tasarım. Yoklama düzeltmesinden sonra aynı randevu yeniden harcanamaz
`UNIQUE (randevu_id) WHERE tur='kullanildi'` (0004:88): katıldı -> öğretmen yapamadı (düzeltme +1) -> yeniden katıldı zinciri ikinci `kullanildi` satırında `23505` verir. PLAN 2.3 "tamamlanmış yoklamanın sonradan değişimi düzeltme satırı yazar" ile birlikte tanımsız. Düzeltme: düzeltme akışı tanımla (örn. kullanıcı kaydı `randevu_id` yerine `randevu_id + yoklama_surum` veya tersleme satırına referans ve kısmi indeks "iptal edilmemiş kullanım"). Product + data-architect kararı.

### Belgelenen davranış (hata değil, dikkat)
- `hak_defteri_iptal_tur_uq (iptal_id, tur)`: aynı `iptal_id` ile iki farklı öğrencinin paketine aynı tür satır eklenemez. Toplu iptalde tek "iptal olayı" kimliği kullanılırsa ilk öğrenciden sonrası `23505` alır. `iptal_id` etkilenen kayıt başına (randevu+öğrenci) üretilmeli. Test ile belgelendi.
- `ders_sayisi_anlik = 0` önce üretilmiş kolon (`net/ders`) nedeniyle `22012` (sıfıra bölme) verir, CHECK'ten önce; reddedilir ama hata kodu 23514 değil.
- Yeni tablolar için `ALTER DEFAULT PRIVILEGES` yok: her migrasyondan sonra grants dosyası çalıştırılmalı (güvenli yönde hata; CI'ya "grants uygulandı" kontrolü ekleyin).

## 4. Kod incelemesi (okuyarak; testle doğrulananlar belirtildi)

### packages/shared
1. **(Yüksek) B-3**: `hakEtkisi`/`bakiyeHesapla` DB ile işaret sözleşmesi uyuşmuyor (doğrulandı, `node` ile `RangeError`).
2. **(Orta) `yas.ts:5-9` tarih doğrulaması yok**: regex sonu sabitlenmemiş; `'2012-99-99'` -> yaş 13, `'2012-02-30xyz'` -> 14 döner (denendi). Geçersiz tarih yaşa çevrilir. Düzeltme: gerçek tarih doğrulaması (Date round-trip) ve `$` çapası.
3. **(Düşük) `dort-goz.ts:4`**: kimlik karşılaştırması katı dize eşitliği; UUID büyük/küçük harf farkıyla "farklı kişi" sayılır (aynı kişi onaylar). Düzeltme: küçük harfe normalize + UUID biçim doğrulaması. İki ayrı hesapla aynı kişinin onayı (hesap birleştirme) kapsam dışı ama risk.
4. **(Düşük) `para.ts:4-10`**: `kurusOlustur('')` -> `0n`, `kurusOlustur('0x10')` -> `16n` (denendi); sağlayıcı sınırında kullanılırsa sessiz hatalı tutar. `tldenKurusa` negatifi kabul eder ("-5"): indirim/tutar girişlerinde çağıran negatifi engellemeli.
5. **(Orta) `yetki.ts` sözcük dağarcığı DB ile ayrı**: DB `kimlik.izin` kodları (`hak.duzelt`, `hak.duzeltme_onay`, `iade.onay`, `denetim.oku`...) ile TS izin anahtarları (`hak_duzeltme.duzenle`, `iade.tam` ...) farklı; "talep eden ≠ onaylayan" için hangi izin onay yetkisi verir (yönetici `iade: duzenle`) hâlâ tanımsız (QA Tur 1, madde 5.5). `kullanici_rol.bitis_at` (süreli rol) `izinVarMi`'de hiç yok. `Kimlik.turler` çözümlenirken DB'den her istekte okunmalı.
6. **(Düşük) `iade.ts`**: formül tutarlı (kümülatif floor), testli. Eksik: çoklu paketten düşüm, kısmi iade sonrası tür satırı (hangi `tur` ile bakiye düşer; 'iade' türü pozitiftir, para iadesi için ters satır türü tanımlı değil).

### apps/api
1. **(Yüksek, bilinçli iskelet) `idempotency.ts`**: uçuştaki aynı anahtar için kilit yok (dosyada yazıyor); aynı anahtar iki eşzamanlı istek -> ikisi de işlenir. Gerçek-DB deposu gelmeden ödeme/hak ucu açılmamalı. Bellek deposunda TTL/üst sınır yok (bellek şişmesi). `acik:true` anonim rotalarda anahtar alanı `"-"` ortak (başka kullanıcının aynı gövdeli yanıtını yeniden oynatma riski). Yalnız `string` gövde saklanır (Buffer/stream sessizce idempotent olmaz). 409 gibi 4xx yanıtlar süresiz yeniden oynatılır (bakiye yükledikten sonra aynı anahtarla eski 409).
2. **(Orta) `yetki.ts:33`**: 403 gövdesine `izin` anahtarı yazılıyor (`{izin: cfg.izin}`): iç izin adı istemciye sızar. Ayrıca kaynak sahipliği (IDOR, 404 tercihi) henüz hiçbir yerde uygulanmıyor (yorumda "servis katmanı"); IDOR testi için servis katmanı yok.
3. **(Orta) `app.ts`**: güvenlik başlıkları (helmet/CSP/HSTS), CORS, hız sınırı (`COK_ISTEK` kodu tanımlı ama kullanılmıyor), gövde boyutu sınırı, `trustProxy` (denetim kaydındaki IP ve hız sınırı için nginx arkası) yok. CSRF yok (çerez oturumu seçilirse zorunlu). Faz 0 kabul ölçütü (QA İtiraz 4) olarak kalıyor.
4. **(Düşük) `istemci-surum.ts:26-34`**: `onRequest` kimlik doğrulamadan önce çalışır; kimliksiz isteğe 426 + `enAzSurum` döner (asgari sürüm bilgisi sızar, önemsiz). 
5. **(Düşük) `hata-isleyici.ts:18-21`**: tüm 4xx Fastify hataları (413, 415, 404-benzeri) 400 `DOGRULAMA_HATASI`'na çevrilir, 413/415 ayrımı kaybolur. `istek.log.error({err})` hata nesnesi ham günlüğe gider: PII/ödeme verisi temizleme (redact) kuralı yok (QA Tur 1 madde 4 "log temizleme testi").
6. **(Orta) Test eksikleri**: `api.test.ts` yalnız iskelet davranışını sınar. Eksik: ödeme/webhook, DB'li idempotency, yetki matrisi (rol x uç nokta) üretilmiş test, IDOR, oturum düşürme, rate limit, log temizleme, CORS/başlıklar, istemci sürüm kimliksiz sıra, eşzamanlı aynı anahtar. (Mevcut vitest testlerini bu görevde çalıştırmadım: kapsam gerçek-DB testleriydi.)

### Şema ve scriptler
- `db/migrations/0004_paket.up.sql:100`: B-2. `0001`: B-5. `0002`: B-4, B-8, B-10. `grants`: B-6.
- `scripts/migrate.mjs`: `up` önce `durum()` hesaplar, sonra kilit alır; iki eşzamanlı `up`'tan ikincisi kilidi bekleyip aynı SQL'i yeniden çalıştırmayı dener ve "already exists" ile düşer (güvenli ama temiz değil). `down` için yalnız yerel-host koruması var; "akademi_dev'de yanlışlıkla down" için veritabanı adı koruması yok (yalnız `--yes`). Gerçek PostgreSQL adaptörü ilk kez bu görevde çalıştı ve doğru çalıştı (down/up/grants).
- `denetim_kaydi`: FK'sız ve zincirsiz; app uydurma `aktor_id` yazabilir (uygulama katmanı sorumluluğu). Tutar/iade/hak düzeltme için denetim kaydını aynı transaction'da yazma zorunluluğu testle kilitlenmeli (servis katmanı gelince).

## 5. Önerilen düzeltme sırası
1. B-1 (ödeme benzersizlik indeksi), B-2 (izolasyon koruması), B-3 (shared sözleşmesi): MVP-A kapısı, ödeme/hak koduna başlamadan önce.
2. B-6 (grants REVOKE), B-4 (TR günü), B-7 (paket durumu kilidi): küçük migrasyon/grant değişikliği.
3. B-5 (telefon kararı), B-12 (düzeltme zinciri), B-8/B-10/B-11: product/data-architect kararıyla.
4. API: Idempotency PostgreSQL deposu + eşzamanlı kilit, güvenlik başlıkları/hız sınırı/log redaction, `izin` sızıntısı, rol x uç nokta üretilmiş matris testi.
5. CI: `node tests/pg` benzeri koşu (glob), her PR'da şema sıfırla + grants + testler; todo'lar düzeldikçe `todo` seçeneği kaldırılır (test hazır).

## 6. Kapsam dışı / yapılmayanlar
- apps/web ve vitest paketleri bu görevde çalıştırılmadı. `db/test/migrations.test.mjs` (PGlite) çalıştırılmadı.
- `akademi_dev` ve `akademi_test` veritabanlarına bağlanılmadı.
- Kuyruk, webhook imza doğrulaması, dosya yükleme, HTTP katmanı yetki sızıntı testleri henüz test edilecek kod olmadığı için yazılmadı.
- Bağlantı sınırı nedeniyle (100) yarış testleri 70 bağlantılı havuzla koşuldu; üretimde `max_connections` ve havuz boyutu ayrıca yük testiyle doğrulanmalı.
