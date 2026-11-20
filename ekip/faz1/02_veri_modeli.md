# Faz 1 veri modeli: ders ve randevu
Sahip: data-architect. Tarih: 2026-11-07. Durum: tasarım, migrasyon yok. Dayanak: PLAN 4-7, 14, 15; kararlar 03, 04, 08, 09; `ekip/faz1/01_gereksinim.md` (G-n, K-n); migrasyon 0001-0011.
**Denendi** (bellek içi PGlite 0.5.15, PG 18.6, 0001-0011 üstüne; veritabanına yazılmadı): iki EXCLUDE, süre ve kontenjan kısıtları, aralık kopyası ve saat kaydırma, kontenjan tetikleyicisi, defter FK'leri, harcama zinciri, geri alma.
**Denenmedi, gerçek PG'de QA şart (bölüm 16):** eşzamanlılık ve kilitlenme, gerçek `CREATE EXTENSION`, roller, RLS, yetkinlik ve tamamlama tetikleyicileri.
## 1. btree_gist
| Soru | Bulgu | Kaynak |
|---|---|---|
| Neden gerekli | `uuid WITH =` GiST'te ancak bununla çalışır. PG 18 `WITHOUT OVERLAPS` kısmi `WHERE` almaz ve o da uzantıyı ister | Deneme, PG belgesi |
| Süper kullanıcı | **Gerekmez.** `trusted = true`, sürüm 1.8; veritabanında CREATE yetkisi yeter | `btree_gist.control` |
| `akademi_migrate` | **Katalog evet diyor:** dev, test, test_qa'da sahip, CREATE var, süper değil. Komut çalıştırılmadı | Salt okunur sorgu |
| PGlite | `new PGlite()` reddeder (`0A000`). `new PGlite({ extensions: { btree_gist } })` + `@electric-sql/pglite/contrib/btree_gist` çalışır, ek paket yok | Denendi |

**Çözüm:** 0012 başında `CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public`, down'da `DROP EXTENSION`. `db/test` kurucusu değişir. VPS'te devops `pg_available_extensions` denetler. `scripts/yedek.mjs` 0012'den sonra bir kez koşulur (kod okundu, sorun beklenmez).
## 2. Tablolar
Durumlar `text + CHECK`, kimlik `uuid`, zaman `timestamptz`, silme yok.
```sql
kisi.ogretmen_profili  id PK; kullanici_id NOT NULL UNIQUE FK; sabit_link CHECK (~ '^https://'); durum; olusma_at; silindi_at  -- K-D1
ders.brans  id PK; ad NOT NULL; aktif; UNIQUE (lower(ad))
ders.kurs   id PK; brans_id FK NOT NULL; ad; varsayilan_tur, _sure_dk, _min, _max; aktif; UNIQUE (brans_id, lower(ad))
ders.ogretmen_brans  (ogretmen_id, brans_id) PK; veren_id; verildi_at; bitis_at   -- kullanici_rol kalıbı
ders.ogretmen_uygunluk  id PK; ogretmen_id FK; gun CHECK 1-7; bas_saat, bit_saat time (İstanbul); gecerli_bas, gecerli_bit date; olusturan_id  -- 1B
ders.ogretmen_izin  id PK; ogretmen_id FK; aralik tstzrange NOT NULL; gerekce; olusturan_id  -- 1B, uyarı katmanı, EXCLUDE yok
ders.ders_serisi  id PK; kurs_id; ogretmen_id; hafta_sayisi CHECK 2-16; yerel_saat time; sure_dk; olusturan_id; olusma_at
ders.ders_oturumu
  id PK; kurs_id FK NOT NULL; ogretmen_id FK NOT NULL; seri_id FK; seri_sira smallint; seriden_ayrildi_at;
  baslangic_at NOT NULL; sure_dk smallint CHECK IN (45,60,90); bitis_at NOT NULL;
  zaman_araligi tstzrange GENERATED ALWAYS AS (tstzrange(baslangic_at, bitis_at, '[)')) STORED;
  tur CHECK IN (bireysel,grup); min_kontenjan smallint CHECK (>=1); max_kontenjan smallint; rezervasyon_kapanis_at NOT NULL;
  durum DEFAULT 'taslak' CHECK IN (taslak,yayinda,tamamlandi,iptal); yayinlanma_at; plan_degisti_at; tamamlanma_at; iptal_kaynak; iptal_gerekce;
  link_modu CHECK IN (ogretmen_sabit,derse_ozel); ozel_link CHECK (~ '^https://');
  surum int DEFAULT 1;  randevu_surum bigint DEFAULT 0;  -- iyimser kilit; kontenjan serileştirme (bölüm 4)
  olusturan_id; olusma_at; guncelleme_at;  UNIQUE (seri_id, seri_sira)
  CHECK oturum_sure (bitis_at - baslangic_at = make_interval(mins => sure_dk))
  CHECK oturum_kontenjan (max >= min AND (tur='grup' OR (min=1 AND max=1)));  CHECK oturum_kapanis (kapanis <= baslangic_at)
  CHECK oturum_link (link_modu <> 'derse_ozel' OR ozel_link IS NOT NULL);  CHECK ((seri_id IS NULL) = (seri_sira IS NULL))
ders.randevu
  id PK; oturum_id FK NOT NULL; ogrenci_id FK NOT NULL; zaman_araligi tstzrange NOT NULL;  -- oturumdan tetikleyiciyle
  durum CHECK IN (onay_bekliyor,onaylandi,iptal,tamamlandi,katilmadi,telafi_bekliyor); iptal_sonu_at NOT NULL;  -- G-14
  olusturan_id; olusma_at; guncelleme_at; iptal_at
ders.iptal_olayi  -- yalnız ekleme; RANDEVU BAŞINA bir satır, çünkü defterde UNIQUE (iptal_id, tur) var
  id PK; randevu_id FK NOT NULL; oturum_id FK NOT NULL; olusturan_id; olusma_at; gerekce;
  kaynak CHECK IN (ogrenci,yonetim,istisna,akademi,ogretmen_yapamadi,plan_itirazi,min_katilimci);  CHECK (kaynak IN (ogrenci,yonetim) OR gerekce dolu)
ders.yoklama  -- yalnız ekleme; güncel = en büyük surum
  id PK; randevu_id FK NOT NULL; surum int; durum CHECK IN (katildi,gec_katildi,katilmadi); duzeltme bool; gerekce; giren_id NOT NULL; olusma_at;
  UNIQUE (randevu_id, surum);  CHECK (NOT duzeltme OR gerekce dolu)
```
- **Oturum durumu dörttür** (01/4). Yayın ayrı kolon değil, iki kolon çelişebilir. Kontenjan doldu, Kesinleşti, Devam ediyor türetilir.
- **Katılım:** Elle üç değer yoklamada; Öğretmen yapamadı, Akademi iptal etti, Öğrenci önceden iptal etti `iptal_olayi.kaynak`'tan türer (`ders.katilim_gorunumu`). "Son üçü elle seçilemez" böylece DB'de sağlanır.
- **Tetikleyiciler:** `oturum_yetkinlik_denetle` (G-04, aktif `ogretmen_brans`), `oturum_tamamlama_denetle` (yoklamasız aktif randevuyla tamamlanamaz; `KATILIM_EKSIK` serviste, bu ikinci kilit), max aktif sayının altına inemez (G-07).
- **Bağlantı:** Sabit oda okumada çözülür, gelecek derslere böyle yansır. Yayında çözülme kontrolü serviste.
## 3. Çakışma
```sql
ders_oturumu: oturum_ogretmen_cakisma EXCLUDE USING gist (ogretmen_id WITH =, zaman_araligi WITH &&) WHERE (durum <> 'iptal')
randevu:      randevu_ogrenci_cakisma EXCLUDE USING gist (ogrenci_id WITH =, zaman_araligi WITH &&)
              WHERE (durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi'))   -- "yer tutan" küme
```
- `[)`: 10-11 ve 11-12 çakışmaz (denendi). Taslak öğretmeni tutar (G-05). **Ayrı tek-aktif UNIQUE yok:** aynı öğrenci + ders zaten EXCLUDE'a takılır (denendi); servis kilit altında okuyup `ZATEN_RANDEVU` ile `OGRENCI_CAKISMA`'yı ayırır.
- **Aralık kopyası:** BEFORE tetikleyici istemci değerini ezer; saat değişince AFTER tetikleyici aktif randevuları eşitler. Çakışan öğrenci varsa tüm güncelleme 23P01 ile reddedilir (denendi). **G-07'ye not:** o öğrencinin randevusu aynı işlemde telafiye alınmadan saat değişmez, "işaretlenir" yetmez.
- **Gizlilik:** 23P01 `DETAIL` öğrenci kimliği taşır; yanıta ve günlüğe geçmez, kısıt adı koda çevrilir.
- **Eşzamanlı çakışan iki ekleme kilitlenir:** EXCLUDE önce ekler sonra denetler, işlemler birbirini bekler, biri `40P01` alır. Veri bozulmaz, kullanıcı anlamsız hata görür. Çözüm önce profil kilidi (bölüm 6).
## 4. Son kontenjan: satır kilidi + sayım
Sayaç + koşullu `UPDATE` **reddedildi:** saklanan sayaç sürüklenir, her iptal yolu azaltmak zorunda; proje ilkesi "toplam saklanmaz". Danışma kilidi reddedildi: unutulursa sessiz delinir. **Seçilen:** tetikleyicide oturum kilidi + `count(*)`, 0002 ve 0005 kalıbı; servis unutsa da aşılamaz.
- `BEFORE INSERT OR UPDATE OF durum`: `UPDATE ders_oturumu SET randevu_surum = randevu_surum + 1 ... RETURNING`, yer tutanları sayar, doluysa `RAISE ... USING ERRCODE='check_violation', CONSTRAINT='randevu_kontenjan'`. Servis `e.constraint_name`den `KONTENJAN_DOLU` üretir (denendi).
- `FOR UPDATE` yerine `UPDATE` bilinçli: REPEATABLE READ'te eski görüntü sayımı deler, güncelleme 40001 verir (B-2 ile aynı).
- INSERT'te ek koşul: `durum='yayinda'`, `clock_timestamp() < rezervasyon_kapanis_at` (karar 09 tuzağı).
- **`SECURITY DEFINER`, `SET search_path = pg_catalog` zorunlu:** RLS altında öğrenci başkasının randevusunu göremez, arayan yetkisiyle sayım az çıkar ve **kontenjan delinir**.
## 5. Bir hak iki randevuda harcanmaz
Mevcut `UNIQUE (randevu_id) WHERE tur='kullanildi'` yeniden harcamayı kilitler (B-12) ama farklı `iptal_id` ile **çift iadeyi engellemez**. Yerine (0014):
```sql
ADD COLUMN harcama_no integer;  -- tetikleyici atar, istemci değeri ezilir
CHECK hak_defteri_randevu_tekil_adet (randevu_id IS NULL OR (abs(adet) = 1 AND harcama_no >= 1))
DROP INDEX hak_defteri_randevu_kullanim_uq;
UNIQUE hak_defteri_randevu_harcama_uq (randevu_id, harcama_no) WHERE randevu_id IS NOT NULL AND adet < 0
UNIQUE hak_defteri_randevu_donus_uq   (randevu_id, harcama_no) WHERE randevu_id IS NOT NULL AND adet > 0
INDEX (randevu_id) WHERE randevu_id IS NOT NULL;  FK randevu_id, iptal_id NOT VALID + VALIDATE (0005 kalıbı)
```
Tetikleyici `hak_defteri_a_randevu_bag` (ad bilinçli: `hak_defteri_bakiye_kontrol`'den önce çalışır, sıra randevu → paket):
1. Randevuyu kilitler. **Paket ile randevu aynı öğrencinin olmalı** (bugün DB denetlemiyor, A'nın hakkı B'nin randevusuna yazılabilirdi).
2. `harcama_no`: eksi satırda `artı sayısı + 1`, artı satırda `eksi sayısı`. Harcanmamış randevuya dönüş reddedilir.
3. `kullanildi`: `oturum.baslangic_at < paket.bitis_at` (G-12); K-6 sonucuna göre branş ve tür.

**Değişmez:** Randevu başına net hak hep -1 ya da 0. Denendi: çift harcama ve başka `iptal_id` ile çift dönüş 23505, başkasının paketi ve adet 2 23514, hayali randevu 23503. Bakiye tetikleyicisi ve B-7 dokunulmaz.
**Hak seçimi:** Kilit altında `bitis_at, id`. Eski raporumdaki `SKIP LOCKED` geri çekildi: kilitli paketi atlar, "en yakın bitiş" [KARAR]'ını sessizce bozar.
## 6. Randevu işlemi ve kilit sırası
Idempotency kaydı (karar 08) işlem dışında kapılır. READ COMMITTED, tek `sql.begin`:
| # | Adım | Hata |
|---|---|---|
| 1 | Öğrenci satırı `FOR NO KEY UPDATE` | |
| 2 | Oturum `FOR NO KEY UPDATE`; durum, kapanış | `RANDEVU_KAPALI` |
| 3 | Kendi çakışması, kontenjan sayımı | `ZATEN_RANDEVU`, `OGRENCI_CAKISMA`, `KONTENJAN_DOLU` |
| 4 | Öğrencinin paketleri `id` sırasıyla kilit; uyan ilk hak | `HAK_YOK` |
| 5 | `INSERT randevu` (aralık, kontenjan tetikleyicisi) | 23P01, `randevu_kontenjan` |
| 6 | `INSERT hak_defteri kullanildi` (bağ, bakiye tetikleyicisi) | 23505, 23514 |
| 7 | Denetim, outbox; commit | |

**Genel sıra:** `öğretmen/öğrenci profili → oturum → randevu → ogrenci_paketi → ekleme tabloları`; birden çoksa `id` sırası. Ders açma, saat ve öğretmen değişimi öğretmen profiliyle başlar. Öğrenci iptali: randevu → paket. Ders iptali: oturum → randevular → paketler. Sarmalayıcı `40P01` ve `40001`'de tüm işlemi en çok 3 kez dener: saat kaydırma ile randevu yarışında kilitlenme yine olabilir, veri bozulmaz. İşlem içinde dış çağrı yok.
## 7. Seri
- **Oluşturma:** Satırlar baştan yazılır, sanal tekrar yok. Duvar saati + İstanbul → `timestamptz`. Çakışan tarih önizlemede çıkar (G-06), kalanı tek işlemde; `seri_sira` boşluklu kalabilir. Yarışta 23P01 tümünü geri alır, önizleme tazelenir.
- **Ayırma:** Tek dersin saati, öğretmeni veya bağlantısı değişince aynı işlemde `seriden_ayrildi_at`; `seri_id` köken izi olarak kalır. 1.1 toplu işlemi `seriden_ayrildi_at IS NULL` süzer.
- **Randevu seri düzeyinde değil;** K-7 gelirse dersler `id` sırasıyla kilitlenir, tek işlem.
## 8. Yoklama düzeltme zinciri (B-12)
Hak randevuda düşer, yoklama defter yazmaz (03/A-2). Her seçim yeni `surum`; servis randevu kilidi altında verir.
| Geçiş | Yoklama | Defter | Randevu |
|---|---|---|---|
| Katıldı ↔ Geç ↔ Katılmadı | Yeni sürüm (tamamlandıysa `duzeltme` + gerekçe) | Yok | `tamamlandi` ↔ `katilmadi` |
| Katılmadı → istisna (G-15) | Yok, `iptal_olayi` | `iade` +1, no 1, özgün paket | `iptal` |
| İade veya telafinin geri alınması | Yeni sürüm | `kullanildi` -1, no 2; önce telafi paketi, yoksa bitişi en yakın | Geri döner, EXCLUDE ve kontenjan yeniden denetler |
| Yeniden iade | | `iade`/`duzeltme` +1, no 2 | |

Denenen zincir: `kullanildi:1, telafi:1, kullanildi:2, duzeltme:2`, net 0. **`tests/pg/05` B-12 todo'su bu şemada geçer** (gerçek randevu fikstürüyle). Hak yoksa `DUZELTME_HAK_YOK`, işlem geri alınır. **Faz 1 sınırı:** Yeniden harcama uç olarak açılmaz (hak düzeltme Faz 2, K-D7); defter hazır.
## 9. İptal ve telafi satırları
| Olay | Tür | Paket | Not |
|---|---|---|---|
| Süre içi iptal (G-14), istisna (G-15) | `iade` +1 | Harcanan paket | Özgün bitiş korunur; istisnada `neden` zorunlu |
| Ders iptali, yapamadım, plan itirazı | `telafi` +1 | **Yeni telafi paketi** | Randevu `telafi_bekliyor` |
| Telafiyi kullanma | `kullanildi` -1 | Telafi paketi | Yeni randevuda |
| Süre sonu (Faz 2) | `sure_sonu` -n | Her paket kendi | |

**Telafi modeli (K-D2).** B-7 paketin bitişine bakar, `hak_bakiye` satır bitişini görmez; özgün pakete yazılan telafi paket bitince kullanılamaz (01/11). Öneri: her telafi kendi `ogrenci_paketi` satırı: `ders_sayisi_anlik=1`, `net_tutar_kurus=0`, `bitis_at = şimdi + telafi.gecerlilik_gun`.
- 0014 ekleri (NULL olabilir): `ogrenci_paketi.ders_turu, brans_id, kaynak_randevu_id`. Tohum: `TELAFI_BIREYSEL`, `TELAFI_GRUP` (`aktif=false`, fiyat 0). Görünüm `paket.kullanilabilir_hak`.
- Tetikleyici değişmeden: B-7 ve "en yakın bitiş" doğru, birim değer 0 olduğu için iade tabanına girmez (denendi), süre sonu paket başına.
- **Risk:** Akademi iptalinde ödenen ders parası iade dışı kalır (04/4). Hukuk görüşünde sorulmalı [DOĞRULA], K-D8.
## 10. Saat dilimi
Anlar `timestamptz`, veritabanı UTC (katalogda doğrulandı), API ISO 8601, gösterim `Europe/Istanbul`. **`+03` kodda yazılmaz,** IANA adı kullanılır; kural değişebilir (denemede Mart ve Ekim 2027 10:00 → 07:00Z). Yerel `time` yalnız uygunluk ve seride. "Bugün" = `[00:00 TR, ertesi 00:00 TR)`; `baslangic_at::date` yasak: UTC günü verir, indeks de kaçar. Süre karşılaştırması kilit altında `clock_timestamp()`.
## 11. RLS ve KVKK
**Öneri (K-D3): Evet, dar kapsam, ayrı son migrasyon: `ders.randevu`, `ders.yoklama`, `ders.iptal_olayi`.** Karar 03/A-6 ve PLAN 12 ister; bugün hiçbir tabloda RLS, API'de `SET LOCAL` yok. Faz 1 çocuk verisine personel dışı ilk girişi açar ve bu tablolara henüz depo yazılmadı: en ucuz an.
- **Korur:** Unutulan `WHERE` ve sahiplik hatası. **Korumaz:** Ele geçirilmiş uygulama, `app.aktor_id`'yi uygulama yazar. Servis politikası birincil kalır, G-17 testleri yine zorunlu.
- **İşleyiş:** `aktorIslemi(kimlik, fn)` = `sql.begin` + `set_config('app.aktor_id', $1, true)`; değişken yoksa satır yok. Politika: personel izni VEYA öğrenci kendisi VEYA aktif ve yaşça geçerli veli bağı VEYA dersin öğretmeni; yardımcılar `SECURITY DEFINER`, `(SELECT ...)` sarmalı. Sahip atlar, `FORCE` yok.
- **Sınır:** `ogrenci_profili` ve `hak_defteri` Faz 1'de RLS'siz, finansla Faz 2'de gelir.

**KVKK:** Randevu ve yoklama 18 yaş altı davranış verisi: öğretmene yalnız ad + `kisi.yas_sinifi()`. Serbest metin (`gerekce`, `neden`) kişi verisi taşıyabilir: uyarı (04/13), listede dönmez. Bağlantı denetim, günlük ve idempotency yanıtına girmez. Saklama süresi [DOĞRULA]: defter FK'si silmeyi engeller, silme talebinde anonimleştirme profil satırında yapılır.
## 12. Yetkiler (`db/grants/akademi_app.sql` eki)
```sql
GRANT USAGE ON SCHEMA ders TO akademi_app;  -- ALL TABLES yok, her tablo açık
GRANT SELECT ON <ders tablolarının hepsi> TO akademi_app;
GRANT INSERT, UPDATE ON ders.brans, ders.kurs, ders.ogretmen_brans, ders.ogretmen_uygunluk TO akademi_app;
GRANT INSERT ON ders.ogretmen_izin, ders.ders_serisi, ders.ders_oturumu, ders.randevu, ders.iptal_olayi, ders.yoklama TO akademi_app;
GRANT UPDATE (ogretmen_id, kurs_id, baslangic_at, sure_dk, bitis_at, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at,
  plan_degisti_at, tamamlanma_at, iptal_kaynak, iptal_gerekce, link_modu, ozel_link, surum, seriden_ayrildi_at, guncelleme_at) ON ders.ders_oturumu TO akademi_app;
GRANT UPDATE (durum, iptal_sonu_at, iptal_at, guncelleme_at) ON ders.randevu TO akademi_app;  -- zaman_araligi tetikleyicide (DEFINER)
REVOKE DELETE ON kisi.ogretmen_profili FROM akademi_app;  -- kisi genel GRANT'i verir
REVOKE UPDATE, DELETE ON paket.ogrenci_paketi FROM akademi_app;  GRANT UPDATE (hak_surum, durum) ON paket.ogrenci_paketi TO akademi_app;  -- B-11, K-D5
```
`iptal_olayi` ve `yoklama`da ikinci kilit `sistem.yalniz_ekleme_koru()`. `tests/pg/01` şema listesine `ders` eklenir.
## 13. Migrasyon, geri alma, veri etkisi
| Migrasyon | İçerik | Veri etkisi | Geri alma |
|---|---|---|---|
| 0012_ders_temel | Uzantı, `ders`, öğretmen profili, branş, kurs, yetkinlik, seri, oturum, izinler (K-5) | Yalnız yeni. Öğretmen rollü hesaba profil üretilmez | Ders verisi gider, canlıda asla |
| 0013_randevu_yoklama | Randevu, iptal, yoklama, tetikleyiciler | Yalnız yeni | Veri gider; önce 0014 |
| 0014_hak_defteri_bag | Bölüm 5, paket kolonları, telafi tohumu | Defter satırı değişmez, doğrulanır. Yetim bağ varsa migrasyon tümden geri alınır; defter yalnız-ekleme, temizlenemez | Zincirli satır varsa eski UNIQUE kurulamaz, **down hatayla durur** (denendi, veri bozulmaz) |
| 0015_ders_rls | Politika, yardımcılar | Satır değişmez; aktörsüz bağlantı boş görür | Etkisiz |
| 0016_uygunluk (1B) | Uygunluk, izin | Yalnız yeni | Veri gider |

- **Ölçüldü:** `akademi_dev`, `akademi_test_qa` defteri boş. **`akademi_test`: 1672 satır, 922'si hayali `randevu_id`/`iptal_id`; 0014 VALIDATE'te durur.** Yalnız test verisi; down/up gerekir (K-D6). Canlı veri yok.
- Her migrasyon + grants tüm veritabanlarına. 0002'nin 18 yaş yorumu (01/7) değiştirilmez, 0012 başlığında not edilir.
- **Test etkisi:** `db/test` kurucu, sürüm ve şema listesi; `db/test`, `tests/pg/02`, `05` fikstürleri hayali randevu ve iptal kimliği kullanıyor, gerçek satır ister.
## 14. Performans
| Sorgu | İndeks |
|---|---|
| Öğretmen programı; öğrenci takvimi | İki EXCLUDE GiST'i (sorguda aynı `WHERE` koşulu olmalı) |
| Yönetim takvimi | `ders_oturumu (baslangic_at) WHERE durum <> 'iptal'`; `>= pencere - 90 dk AND < bitiş` |
| Ders Bul; yoklaması eksik (G-22) | `(baslangic_at) WHERE durum='yayinda'`; `(bitis_at) WHERE durum='yayinda'` |
| Kontenjan, ders listesi; öğrenci geçmişi | `randevu (oturum_id) WHERE` yer tutan; `randevu (ogrenci_id, olusma_at DESC)` |
| FK | `ders_oturumu (kurs_id)`, `iptal_olayi (randevu_id)` |

Küçük denemede plan `Seq Scan` seçti: **indeks kullanımı kanıtlanmadı**, Faz 4 yük testinde `EXPLAIN` ile bakılır. Ölçek [AÇIK].
## 15. Kararlar ve itirazlar
| No | Soru | Seçenekler | Öneri | Karar veren |
|---|---|---|---|---|
| K-D1 | Öğretmen profili şeması (görev `ders`, PLAN 7 Kişiler) | a) `kisi`; b) `ders` | a | Lider |
| K-D2 | Telafi nasıl tutulur | a) Ayrı 0 TL paket; b) Özgün pakette, B-7 ve bakiye parti mantığıyla yeniden | a | Lider |
| K-D3 | RLS ne zaman | a) Faz 1, üç tablo; b) Faz 3; c) Hiç, A-6 değişir | a; sıkışırsa b, G-17 şartıyla | Lider + backend |
| K-D4 | `NULL` branş ve tür anlamı | a) Kısıt yok, servis doldurur; b) `NOT NULL` | a; K-6 sonrası b | Lider |
| K-D5 | B-11 bu turda kapansın mı | a) Kolon yetkisi; b) Faz 2 | a: iade tabanı korunur | Lider + QA |
| K-D6 | `akademi_test` sıfırlansın mı | a) Evet; b) FK `NOT VALID` kalsın | a: b yetimi kalıcı yapar | Lider |
| K-D7 | Yanlış "Dersi yapamadım" nasıl geri alınır (01/4 geri dönüş yok) | a) Faz 2 hak düzeltme, dört göz; b) Faz 1 tek yetkili | a, 04/7 | **Kullanıcı** |
| K-D8 | Akademi iptalinde telafi iade dışı mı | a) 04/4 aynen, hukuka sorulur; b) Tabana girer | a | **Kullanıcı** [DOĞRULA] |

Etkileyen kullanıcı kararları: K-1, K-3 (`onay_bekliyor` üretilmez; `sistem.ayar` yalnız sayı ve dizi alır, onay modu ayar olursa CHECK değişir), K-4, K-6, K-7.

**İ-1. İtiraz edilen karar:** 01/4 "Telafi bekliyor → İptal edildi, telafi kullanılınca".
Sorun ve gerekçe: Telafi dersi süre içinde iptal edilirse hak döner, eski randevu `iptal` kalır; süre sonu için ayrı iş gerekir. Kullanıcıya etkisi: Ekran ile bakiye çelişir (PLAN 14). Alternatif öneri: `telafi_bekliyor` son durum; bekliyor, kullanıldı, süresi doldu telafi paketinden türer. Öncelik: Yüksek. Lider kararı: bekliyor (product-architect yanıtlar).

**İ-2. İtiraz edilen karar:** `tartisma/02_backend` "RLS MVP-A'ya dayatılmasın, Faz 3".
Sorun ve gerekçe: A-6 duruyor; depo yazılmadan eklemek sonradan eklemekten ucuz. Kullanıcıya etkisi: Yok, sızıntı riski düşer. Alternatif öneri: K-D3 b. Öncelik: Normal. Lider kararı: bekliyor (backend-developer yanıtlar).

**Sahiplik:** `db/` ve tetikleyiciler bende; kilit sırası, hata eşlemesi, `aktorIslemi` backend'de. Kısıt adları ortak sözleşmedir.
## 16. Gerçek PG kabul listesi (QA)
Son yer 100 paralel: tek kazanan, `40P01` yok. Aynı öğrenci veya öğretmen için çakışan paralel iki yazma. RR altında kontenjan ve bakiye 40001. Ders iptali + eşzamanlı randevu. `akademi_migrate` ile uzantı kurulumu, yedek ve geri yükleme. RLS: yabancı satır görünmez, aktörsüz boş, kontenjan yine doğru.
## Özet
1. `ders` şeması: 4 durumlu oturum, randevu, yalnız-ekleme iptal ve yoklama; doluluk ve kesinleşme türetilir.
2. btree_gist süper kullanıcı istemez (`trusted`, migrate sahip); PGlite `extensions` seçeneği ister, test kurucusu değişir.
3. Kontenjan: oturum kilidi + sayım, tetikleyicide; RLS altında yanlış saymasın diye `SECURITY DEFINER`.
4. Eşzamanlı EXCLUDE eklemeleri kilitlenir: önce profil kilidi, sabit sıra, 3 yeniden deneme.
5. `harcama_no` çift harcama ve çift iadeyi engeller, B-12'yi açar; defter öğrenci uyumunu da denetler.
6. Telafi kendi 0 TL paketinde: B-7 ve bakiye değişmez, iade tabanına girmez.
7. `akademi_test`'te 922 yetim satır 0014'ü durdurur; fikstürler gerçek randevu ister.
8. Eşzamanlılık, roller ve RLS denenmedi. 8 karar bekliyor, ikisi kullanıcıda; 2 itiraz açık.

### 11.1 P10 uygulama notu (20 Kas 2026, migrasyon 0019)
- Üç tabloda `ENABLE ROW LEVEL SECURITY` (FORCE yok): `ders.randevu`, `ders.yoklama`, `ders.iptal_olayi`. Aktör `app.aktor_id` (aktorIslemi); yoksa ya da bozuksa satır yok, yazma reddedilir.
- Okuma: personel (`randevu.goruntule`), öğrenci kendisi, 18 altı aktif veli bağlısı (yaştan her istekte hesaplanır), dersin öğretmeni. Yazma: `randevu.duzenle`/`yoklama.duzenle`/`takvim.duzenle`/`randevu.istisna` izinli personel, öğrenci kendisi (randevu ve iptal olayı), dersin öğretmeni. Veli yazamaz; Finans okur, yazamaz.
- Doluluk: `ders.yer_tutan_sayisi(oturum)` DEFINER (öğrenci başkasının randevusunu görmez ama sayı görünür); `pg-randevu.ts` iki sayım bunu kullanır.
- Yardımcılar `ders.rls_*` SECURITY DEFINER + sabit `search_path`, PUBLIC'e kapalı, `akademi_app`'e açık. `QA-C1` testi bu adlı listeyi bilerek tanır; başka tetikleyici dışı DEFINER hâlâ kırar.
- Test düzeni: doğrudan fikstür yazan test bağlantıları `app.aktor_id`'yi bağlantı başlangıç parametresi olarak sabit bir `planlama` aktörüyle açar (`apps/api/test/test-aktor.ts`, `tests/pg/yardimci.mjs`); aktorIslemi içindeki `set_config(.., true)` bunu gerçek aktörle ezer. Gerçek RLS sınaması `tests/pg/11_rls_ders.test.mjs` (9 test, ayarsız bağlantıyla).
- Açık: zamanlanmış işler (Faz 3 min-katılımcı otomatik iptali) aktörsüz çalışacaksa ayrı DEFINER yol ya da sistem aktörü gerekir; veli okuma yolu Faz 3'te kullanılacak (politika hazır). `ogrenci_profili` ve `hak_defteri` RLS'siz (Faz 2).
