# Personel, davet, denetim ayrıntısı, SMS kodu, telefon

Tarih: 2026-11-06. Sahip: backend-developer. Dayanak: kullanıcı kararları 04/10-16; PLAN 3, 7, 13.
Kod: `apps/api/src/rota/index.ts` → `servis/personel.ts` → `depo/pg-personel.ts`; `oturum/servis.ts` (`davetKabul`), `oturum/kod-gonderici.ts`. Şemalar: `packages/shared/src/personel.ts`, `veli.ts`, `yetki.ts` (`EK_IZIN_ROLLERI`). Şema: `db/migrations/0011_personel_davet_telefon`, `db/grants/akademi_app.sql`.
Testler: `apps/api/test/personel-pg.test.ts`, `oturum.test.ts` (SMS), `packages/shared/test/personel.test.ts`, `db/test/migrations.test.mjs`.

## API sözleşmesi
Hatalar `{kod, parametreler}`. Yetki kuralları karar 07 ile aynı. Tüm personel yazma uçları `personel.duzenle` + yeniden doğrulama (403 `YENIDEN_DOGRULAMA_GEREKLI`) ister; gerekçe kırpılınca 3-500 karakter.

`personel = {id, adSoyad, eposta, telefon, roller:[kod], durum, surum}`. `durum`: `davet_bekliyor | aktif | pasif | kilitli`. `telefon` eski hesapta `null` olabilir.

| Uç | İzin | İstek | Başarı | Hata |
|---|---|---|---|---|
| `GET /personel` | `personel.goruntule` | | 200 `{personel:[...]}` | |
| `POST /personel` | `personel.duzenle` | `{adSoyad, eposta, telefon, roller, gerekce}` | 201 `{personel, davetBelirteci}` | 400 `DOGRULAMA_HATASI` `{alanlar}` ya da `{alanlar:["roller"], kural:"PERSONEL_ROLU_DEGIL"}`; 409 `CAKISMA` `{alan:"eposta"\|"telefon"}` |
| `PUT /personel/:id/roller` | `personel.duzenle` | `{roller, surum, gerekce}` | 200 `{personel}` (aynı liste no-op: sürüm artmaz, denetim yazılmaz) | 403 `YETKISIZ` `{kural:"KENDI_ROLU"}`; 404; 409 `CAKISMA` `{guncelSurum}`; 400 `{kural:"SON_SUPER_YONETICI"}`, `{kural:"PERSONEL_ROLU_DEGIL"}` |
| `POST /personel/:id/pasiflestir` | `personel.duzenle` | `{gerekce}` | 200 `{personel}` (zaten pasifse no-op) | 403 `YETKISIZ` `{kural:"KENDINI_PASIFLESTIRME"}`; 404; 400 `{kural:"SON_SUPER_YONETICI"}` |
| `POST /personel/:id/aktiflestir` | `personel.duzenle` | `{gerekce}` | 200 `{personel}` (zaten aktifse no-op). Daveti kabul etmemiş hesap `davet_bekliyor` döner | 404; 400 `{kural:"DURUM_UYGUN_DEGIL"}` |
| `POST /personel/:id/davet` | `personel.duzenle` | `{gerekce}` | 200 `{davetBelirteci}` | 404; 400 `{kural:"DAVET_DURUMU_UYGUN_DEGIL"}` (hesap davet beklemiyor) |
| `POST /oturum/davet-kabul` | açık, `X-Istemci` zorunlu | `{belirtec, parola}` | 204, gövde ve çerez yok | 401 `DAVET_GECERSIZ`; 400 `DOGRULAMA_HATASI` `{alanlar:["parola"], kural:"PAROLA_COK_KISA"\|"PAROLA_EPOSTA_ICERIYOR"}`; 403 `ISTEMCI_BASLIGI_GEREKLI`; 429 `COK_FAZLA_DENEME` `{retryAfter}` |
| `GET /denetim/:id` | `denetim.oku` | | 200 `{kayit:{id, zaman, eylem, aktorAd, nesneTur, nesneId, ozet, gerekce}}` | 404 `BULUNAMADI` |

- `adSoyad` en az iki sözcük (son sözcük soyad, tablo ayrı tutar). Telefon `telefonNormalize` ile E.164'e iner: `05551234567`, `5551234567`, `+90 555 123 45 67`, `0090...`; yabancı numara yalnız `+` ya da `00` ile. Türkiye numarası cep olmalı: sabit hat 400 (kod SMS ile gider).
- Personel olmayan hesap (öğrenci, veli, yalnız öğretmen), bilinmeyen ve biçimsiz kimlik aynı 404: hesap türü sızmaz.
- Geçersiz, süresi dolmuş, kullanılmış, yenilenmiş belirteç ve pasif hesap birebir aynı 401. Parola politikası belirteç geçerliyse denetlenir; ihlal belirteci harcamaz. Şema dışı gövde (eksik alan, 128 karakterden uzun belirteç) 400.
- Davet kabulü oturum açmaz: kullanıcı parolasıyla normal girişi yapar, kod SMS ile gelir.
- **Web için:** belirteç yanıtta bir kez döner, istemcide saklanmaz, adres çubuğuna sorgu parametresi olarak yazılmaz (karar 07 ilkesi, günlük ve Referer); bağlantı kullanılacaksa `#` parçası. Gerekçe alanında "kişi bilgisi yazmayın" uyarısı (04/13) arayüzdedir. `DAVET_GECERSIZ` web hata kataloğuna girmeli (`apps/web/src/shared/hata.test.ts` `HATA_KODLARI` üzerinde döner).

## İzinler (0011 ve `yetki.ts`, test birebir karşılaştırır)
| İzin | Süper | Yönetici | Finans | Planlama | Destek |
|---|---|---|---|---|---|
| `denetim.oku` | evet | evet | | | |
| `veli.baglanti` | evet | evet | | | evet |
| `ogretmen.goruntule` | evet | evet | | evet | evet |
| `veli.goruntule` | evet | evet | evet | | evet |
| `rapor.ders.goruntule` | evet | evet | | evet | |
| `rapor.finans.goruntule` | evet | evet | evet | | |
| `personel.*` (0007) | evet | | | | |

Menü izinleri web'de bu anahtarlara bağlanır. Uçlar Faz 1'de gelir: yalnız `denetim.oku` ve `personel.*` bugün bir uçta kullanılıyor.

## Kararlar
| Konu | Karar | Gerekçe |
|---|---|---|
| Son Süper yönetici | Tüm personel yazmaları işlem başında tek danışma kilidi (`pg_advisory_xact_lock`) alır; kilit altında aktör izni yeniden okunur, sonra hedef satırı kilitlenir | Kural birden çok satıra bakar: satır kilidi iki hesabın paralel kaldırılmasını engellemez. Personel yazımı seyrek |
| Giriş yapamayan Süper | Aktif sayılmaz: pasif, davet bekleyen, parolasız, telefonsuz | Kalan tek Süper telefonsuzsa sistemde kimse yönetemezdi |
| `now()` tuzağı | `pg-personel.ts` içinde rol ve davet süreleri `clock_timestamp()` ile okunur | `now()` işlem başlangıcıdır. Kilidi beklerken başka işlemin kapattığı rol ya da davet, `bitis_at > now()` ile hâlâ geçerli görünür: son Süper sayımı ve eski belirteç yarışta delinirdi. Deterministik testle kanıtlı. **Dikkat:** aynı işlemde bu tuzağa düşen başka bir kod eklenirse aynı kural geçerli |
| Kendi hesabı | Kimlik küçük harfe indirilerek karşılaştırılır | Büyük harfli UUID denetimi atlatamaz |
| Rol değişikliğinde sıra | Önce ekle, sonra kaldır | Hesap ara durumda rolsüz kalmaz, oturum düşmez; izinler zaten her istekte taze (karar 07 açık iş 10) |
| Personel dışı rol | Uç yalnız personel rollerini değiştirir; hesabın öğretmen/veli rolüne dokunmaz ve listede göstermez | Karar 04/12 |
| Yeni davet aktif hesaba yok | Yalnız `davet_bekliyor` | Aksi halde Süper elinde sessiz parola sıfırlama ve hesap devralma yolu olurdu. Parola sıfırlama ayrı akış (karar 07 açık iş 6) |
| Pasifleştirme ve davet | Açık davet aynı işlemde kapanır; aktifleşince parolasız hesap davet beklemeye döner, yeni davet gerekir | Eski belirteç pasif dönemden sonra çalışmasın |
| Davet ve idempotency | Uçlar bilerek `idempotent` değil | Belirteç idempotency kaydına girmesin; yinelenen POST 409 alır |
| Belirteç | 256 bit, DB'de SHA-256, 7 gün, tek kullanım | Karar 07 ile aynı. Süresi dolan hesap `davet` ucuyla yeni belirteç alır |
| Davet hız sınırı | IP başına 15 dakikada 20 (`davet_ip`), geçerli istek de sayılır | Belirteç tahmin edilemez; sınır scrypt maliyeti ve denetim şişmesi için |
| Parola politikası | En az 10 karakter (NFKC, karakter sayısı), e-postayı ya da 4+ karakterlik yerel bölümü içeremez | Görev tanımı + PLAN 13. Yerel bölüm genişletmesi bilinçli: `ayse.yilmaz2026` e-postayı içermese de aynı zayıflık. **Yalnız davet kabulünde uygulanır**, parola değiştirme akışı yok |
| Denetim | `personel.olusturuldu, roller_degisti, pasiflestirildi, aktiflestirildi, davet_yenilendi, davet_kabul`; `oturum.davet_basarisiz` (`sonra.neden`: `bilinmeyen, kullanilmis, suresi_dolmus, hesap_durumu`); `oturum.kod_gonderilemedi`. Tümü değişiklikle aynı işlemde; başarısız deneme iz bırakır | `once/sonra` yalnız rol kodu ve durum; e-posta, telefon, ad, belirteç yazılmaz. `ozet` izin listesine `personel.*` eklendi |
| Denetim ayrıntısı | Gerekçe yalnız `GET /denetim/:id`; listede ve aramada yok (bilinmeyen sorgu parametresi 400). IP, cihaz, ham `once/sonra` burada da dönmez. Biçimsiz ya da bigint dışı kimlik 404 | Karar 04/13. Görev tanımı: liste alanları + gerekçe. **Okuma denetime yazılmıyor** (karar 08 ile aynı); gerekçe kişi verisi içerebildiği için KVKK görüşünde sorulmalı |

## Telefon zorunluluğu (0011)
| Katman | Kural |
|---|---|
| API | `POST /personel` telefonsuz ve sabit hatlı isteği reddeder |
| DB, yeni | `CHECK kullanici_davet_telefon NOT VALID`: davet bekleyen hesapta telefon zorunlu. Uygulamanın yeni hesap açtığı tek durum budur |
| DB, mevcut | Tetikleyici `kullanici_telefon_silinemez`: dolu telefon boşaltılamaz |
| Giriş | Telefonu olmayan ya da E.164'e çevrilemeyen hesap, doğru parolayla bile parolasız hesapla aynı 401 alır, kod üretilmez. Neden denetimde: `kod_hedefi_yok` (P6-3: eskiden `telefon_yok`; 13-17 öğrenci için hedef birincil veli, ekip/faz1/04 bölüm 6). Kontrol scrypt sonrasıdır, zaman farkı yok |
| Mevcut satır | Doldurulmaz, silinmez, güncellenebilir kalır |

**Neden genel `CHECK (telefon IS NOT NULL) NOT VALID` değil:** `NOT VALID` yalnız eski satırları taramayı atlar, her UPDATE'te kural çalışır. Telefonsuz eski satırda `son_giris_at`, `durum`, `silindi_at` yazımı 23514 ile patlar: pasifleştirme ve oturum iptali bozulurdu.

**Görevden sapma:** "yeni hesapta zorunlu" kuralı DB'de yalnız `davet_bekliyor` için geçerli; `aktif` durumda doğrudan INSERT reddedilmiyor. Nedeni: `tests/pg/04`, `05` (B-5 "boş telefon serbest") ve `tests/guvenlik/yardimci.mjs` telefonsuz aktif hesap ekliyor ve bu dosyalar bu görevin yazma sınırı dışında. Bugün uygulamada başka hesap açma yolu yok. Faz 1'de hesap açan her yeni servis telefonu kendisi zorunlu kılmalı.

## SMS
- `SmsKodGonderici` (`oturum/kod-gonderici.ts`) + `SmsSaglayici { gonder(telefon, metin) }`. Metin: `Akademi giriş kodunuz: {kod}. Kimseyle paylaşmayın.` Telefon E.164.
- **Sağlayıcı seçilmedi, gerçek adaptör YOK, ağa çıkılmıyor.** Üretimde sağlayıcı verilmediği için API açılmaz (bugünkü davranış).
- **Adaptörün ekleneceği yer:** `apps/api/src/oturum/` altına `SmsSaglayici` uygulayan dosya (sağlayıcı sözleşmesi imzalanınca; zaman aşımı, kota ve ortam değişkenleri orada). `apps/api/src/server.ts` içinde `kodGondericiOlustur()` çağrısı `kodGondericiOlustur(process.env, saglayici)` olur. `.env.example`'daki `SMS_*` adları o zaman kesinleşir; bugün kod okumaz.
- **Hata:** Sağlayıcı hatası `KodGonderimHatasi`na döner (ileti, telefon, kod taşımaz). Giriş yanıtı değişmez: aynı 200 + bilet, kullanıcı kod gelmeyince yeniden dener. Denetim `oturum.kod_gonderilemedi`, günlükte yalnız kullanıcı kimliği. Zaten yalnız parolayı bilen buraya ulaşır; 500 sağlayıcı durumunu da duyururdu.
- Sağlayıcı kesintisinde kullanıcıya özel uyarı yok, yönetime bildirim yok (bildirim sistemi MVP-B). Kota ve alarm (PLAN 12) adaptörle birlikte.

## Veli iletişim alan filtresi (uç yok, Faz 1)
`veliKaydiniFiltrele(kimlik, kayit)` (`packages/shared/src/veli.ts`). **Kullanım kuralı:** Faz 1'de Veliler ucu her kaydı yanıta koymadan önce bundan geçirir; `null` dönen kayıt yanıta girmez; uçta alan seçimi tekrarlanmaz, çıktı izin listesidir. Listede `kimlik` istek kimliğidir, rol adına bakılmaz.

| Yetki | Bugünkü rol | Listede telefon, e-posta | Numarayı açma (`GET /veliler/:id/iletisim`) | Çocuğun doğum tarihi |
|---|---|---|---|---|
| `veli.goruntule` + `veli.baglanti` | Süper, Yönetici, Destek | maskeli (`+90********67`, `v***@***`) | evet, her açış denetlenir (`veli.numara_goruntulendi`, değer yazılmaz) | hiçbir rolde yok (yalnız yaş sınıfı) |
| `veli.goruntule` | Finans | maskeli | hayır (`numaraAcilabilir:false`) | yok |
| yok | Planlama, diğer türler | kayıt dönmez | 403 | |

**Karar (kullanıcı, 2026-11-21): ekran spec 20.2'ye uyulur.** Liste hiçbir rolde açık numara, e-posta ya da doğum tarihi taşımaz; numara yalnız ayrı istekle açılır (karar 28, 30). Önceki yorum (Süper/Yönetici/Destek listede açık, doğum tarihi `ogrenci.tam`'a açık) geçersiz. Gerçekleme: `veliKaydiniFiltrele` ve `OgrenciServisi.veliIletisimiAc`; testler `tests/guvenlik/14_tarama` M9, `12_randevu_veli_kaynak` V1, `13_matris`, `apps/api/test/ogrenci-pg`. Bilinen sınır: açma ucuna hız sınırı yok, denetim izi var.

## Açık işler
1. **`tests/guvenlik` düzeltilmeli (QA):** `yardimci.mjs` `kullaniciEkle` varsayılanı `telefon = null`; giriş yapan her test artık 401 alır. Varsayılan benzersiz telefon olmalı. `06_` içindeki B-01 `todo` testleri ve `denetim.oku` bağsız varsayan yorumlar güncellenmeli.
2. **`akademi_dev`:** 0011 + grants uygulanmadı (görev gereği). Uygulanınca `scripts/gelistirme-kullanicilari.mjs` yeniden çalıştırılmalı; telefonsuz geliştirme hesapları giriş yapamaz. Betik parolayı da yeniler.
3. **DB'de tam zorunluluk:** Fikstürler güncellenince `aktif` yeni satırı da kapsayan tetikleyici ayrı migrasyonla eklenebilir (BEFORE INSERT, CHECK değil, gerekçe yukarıda).
4. **Eski telefonsuz hesaplar:** Telefon girme ucu yok. Üretimde hesap yok; pilottan önce gerekirse ayrı uç.
5. **Parola sıfırlama yok:** Parolasını unutan personel için yol yok (karar 07 açık iş 6).
6. **Süresi dolan davet satırı temizliği:** `akademi_app` silemez, yönetim işi; saklama süresi [DOĞRULA].
7. **Karar 07'nin eskiyen satırları:** "Telefonsuz hesap" (açık iş 2) ve "katalogda bağsız izinler" (açık iş 7) bu belgeyle kapandı; 07 ve 08 metni güncellenmedi (görev sınırı dışı).
8. **Veli bağlama ucu yok:** `veli.baglanti` bağlandı, uç Faz 1.
