# Faz 1 çekirdek: P1 ve P2 sözleşmesi

Sahip: backend-developer. Tarih: 2026-11-07. Dal: `faz-1-ders-randevu`. Dayanak: `10_faz1_lider_kararlari` (L-1, L-3, L-9, L-10, L-11, L-22, L-25), `04` madde 21, 24, 26, 30; `faz1/01` G-01, G-02, bölüm 6; `faz1/02`. Randevu, ders oturumu, defter, RLS bu pakette yok.

## 1. İşlem ve hata sözleşmesi (bundan sonraki paketler uyar)
- **`aktorIslemiKur(sql)`** (`apps/api/src/db/aktor.ts`) `aktorIslemi(b, fn)` döner. `fn` zorunlu `AktorTx` alır: düz `TransactionSql` derlenmez (`@ts-expect-error` testi var). Serviste kurucuda bir kez kurulur.
- İşlem başına: `set_config('app.aktor_id', ..., true)`, `SET LOCAL lock_timeout = '3s'`. 40P01, 40001: en dışta toplam 3 deneme, 50-300 ms rastgele bekleme. Tükenince ve 55P03'te `SUNUCU_MESGUL` (503, `Retry-After`, `parametreler.retryAfter`). 55P03 yeniden denenmez. 5xx idempotency'de kaydedilmez. İşlem içinden kurulamaz.
- **`fn` tekrar çalışabilir olmalı:** belirteç, bellek birikimi, dış çağrı işlem dışında; denetim işlem içinde.
- **`sistem.aktor_id()`:** `NULLIF(current_setting(...), '')::uuid`. Bu pakette yalnız var; 0015 politikaları kullanır.
- **`pgHataCevir`** (`db/pg-hata.ts`) tek çeviri: kısıt adı → kod (`KISITLAR` tablosu ortak sözleşme). Bilinmeyen 23505, 23P01 → `CAKISMA {}`; 23514 → `DOGRULAMA_HATASI {}` (ileti "bakiye" ise `HAK_YOK`); 23503 → `BULUNAMADI`. Yanıtta kısıt adı yok. `aktorIslemi` kendiliğinden çevirir.
- **`gunlukHatasi`:** PG hatasından günlüğe yalnız `{pg: {kod, kisit, tablo}}`. DETAIL, ileti, sorgu, parametre yazılmaz. `hata-isleyici` ve `idempotency` günlükleri bunu kullanır.
- **Hata kataloğu L-22:** eklenen `IPTAL_SURESI_GECTI`, `HAK_YOK`, `OGRENCI_CAKISMA`, `OGRETMEN_CAKISMA`, `KATILIM_EKSIK`, `PLAN_ONIZLEME_ESKI` (409), `SUNUCU_MESGUL` (503). Çıkan `SURE_DISI_IPTAL`, `BAKIYE_YETERSIZ`. Parametreler `HATA_PARAMETRE_SEMALARI` (shared).
- **Yaş sınıfı:** `shared/yas.ts` adları `yas_13_alti`, `yas_13_17`, `yas_18_ustu` oldu (`kisi.yas_sinifi()` ile aynı). `tests/pg/06` sınır günlerinde karşılaştırır.

## 2. Hak defterine dokunan tek değişiklik (etki notu)
`pg-hak-defteri.ts`: hata adı `BAKIYE_YETERSIZ` → `HAK_YOK`, çeviri `pgHataCevir`'e geçti, `CAKISMA {kisit}` yerine `CAKISMA {}`. Para satırı, kilit, sorgu, tetikleyici, yetki değişmedi; bu depo henüz hiçbir uca bağlı değil. **Finans akışı etkisi yok, ama kural gereği data-architect ve QA gözden geçirmesi bekliyor** (yapılmadı).

## 3. 0012 kapsamı, `faz1/02` ile karşılaştırma
| 02'de 0012 | Bu migrasyon | Not |
|---|---|---|
| `btree_gist` | Var | Gerçek PG'de `akademi_migrate` ile kuruldu. PGlite `extensions`. Henüz kullanılmıyor |
| `ders` şeması, `brans`, `kurs`, `ogretmen_brans` | Var | Ek: `surum`, `olusma_at`, `guncelleme_at` (brans, kurs); `*_ad_bicim` CHECK; `kurs_kontenjan` |
| `kisi.ogretmen_profili` | Var | Ek: `sabit_link` 500 sınırı. Alan adı listesi uygulamada |
| `ders_serisi`, `ders_oturumu` | **Yok** | Lider kapsamı. 02/13 numaraları kayar: P4 yeni migrasyon ister, sonrakiler +1 |
| İzinler | Var | `kurs.duzenle`, `ogretmen.duzenle`, `yoklama.duzenle`, `randevu.istisna`, `oturum.kendi.yapamadi`, `ogretmen.kendi.baglanti` |
| 02/12 B-11 `REVOKE` | **Yok** | L-5 P5'te |
| `sistem.aktor_id()` | Eklendi | 02'de yok, görev gereği |

Down: tablolar ve veriler gider, açılan hesaplar kalır. Canlı veri yok. Uygulandı: `akademi_test`, `akademi_test_qa`. `akademi_dev`'e uygulanmadı: **geliştirme sunucusu `akademi_dev` üzerinde yeni uçlarda çalışmaz** (migrasyonu lider uygular).

## 4. Web için uç listesi
Tümü `{kod, parametreler}` hata sözleşmesi. Bilinmeyen alan 400. Kimlik biçimsizse 404. Yeniden doğrulama gereken yazmada eksikse 403 `YENIDEN_DOGRULAMA_GEREKLI`. Bu uçlar idempotent değil: `Idempotency-Key` istemez.

| Uç | İzin | Y.D. | Gövde | Yanıt |
|---|---|---|---|---|
| `GET /branslar` | `takvim.goruntule` | | | `{branslar: [{id, ad, aktif, surum}]}` |
| `POST /branslar` | `kurs.duzenle` | | `{ad}` | 201 `{brans}` |
| `PUT /branslar/:id` | `kurs.duzenle` | | `{ad, surum}` | `{brans}` |
| `POST /branslar/:id/pasiflestir` | `kurs.duzenle` | | `{gerekce}` | `{brans}` |
| `GET /kurslar?bransId&aktif=true\|false` | `takvim.goruntule` | | | `{kurslar: [{id, bransId, ad, varsayilanTur, varsayilanSureDk, varsayilanMin, varsayilanMax, aktif, surum}]}` |
| `POST /kurslar` | `kurs.duzenle` | | `{bransId, ad, varsayilanTur, varsayilanSureDk, varsayilanMin, varsayilanMax}` | 201 `{kurs}` |
| `PUT /kurslar/:id` | `kurs.duzenle` | | Aynı alanlar, `bransId` yok, `surum` zorunlu | `{kurs}` |
| `POST /kurslar/:id/pasiflestir` | `kurs.duzenle` | | `{gerekce}` | `{kurs}` |
| `GET /ogretmenler?bransId&aktif` | `ogretmen.goruntule` | | | `{ogretmenler: [{id, kullaniciId, adSoyad, durum, hesapDurumu, branslar: [{id, ad}], baglantiVar, surum}]}` |
| `GET /ogretmenler/:id` | `ogretmen.goruntule` | | | `{ogretmen}` + `eposta, telefon, sabitLink`. **Her okuma denetime yazılır:** sayfa açılışında değil, form açılınca çağırın |
| `POST /ogretmenler` (yeni) | `ogretmen.duzenle` | Evet | `{adSoyad, eposta, telefon, branslar[], sabitLink?, gerekce}` | 201 `{ogretmen, davetBelirteci}` (bir kez) |
| `POST /ogretmenler` (var olan personel) | `ogretmen.duzenle` + hedefte `personel.duzenle` | Evet | `{kullaniciId, branslar[], sabitLink?, gerekce}` | 201 `{ogretmen, davetBelirteci: null}` |
| `PUT /ogretmenler/:id` | `ogretmen.duzenle` | Evet | `{adSoyad?, eposta?, telefon?, sabitLink?\|null, surum, gerekce}`, en az bir alan | `{ogretmen}` (liste görünümü). Telefon veya e-posta değişince oturum, kod, davet kapanır |
| `PUT /ogretmenler/:id/branslar` | `ogretmen.duzenle` | | `{branslar[], surum}` | `{ogretmen}` |
| `POST /ogretmenler/:id/davet` | `ogretmen.duzenle` | Evet | `{gerekce}` | `{davetBelirteci}` |
| `POST /ogretmenler/:id/pasiflestir` | `ogretmen.duzenle` | Evet | `{gerekce}` | `{ogretmen}` |

`id` öğretmende **profil kimliğidir**, `kullaniciId` değil. Sürüm hesap satırındandır: davet kabulü de artırır, 409 `{guncelSurum}` görülürse yeniden okunmalı.

**Kural kodları (`parametreler.kural`):** `BRANS_PASIF`, `BRANS_AKTIF_KURS_VAR` (+`kursSayisi`), `BRANS_GECERSIZ`, `PERSONEL_HEDEFI` (403), `KENDI_HESABI` (403), `KENDI_ROLU` (403), `DAVET_DURUMU_UYGUN_DEGIL`. Çakışma: `CAKISMA {alan: ad|eposta|telefon|kullaniciId}` veya `{guncelSurum}`.

**Bağlantı:** Yalnız `https`, `zoom.us` + alt alanları, `meet.google.com`; kullanıcı bilgisi, port, 500+ karakter ret. Sunucu kuralı, istemci tekrar etmek zorunda değil.

**Frontend'e düşen:** `apps/web/src/shared/hata.ts` altı yeni kod için metin ister: `HAK_YOK`, `OGRENCI_CAKISMA`, `OGRETMEN_CAKISMA`, `KATILIM_EKSIK`, `PLAN_ONIZLEME_ESKI`, `SUNUCU_MESGUL` (`IPTAL_SURESI_GECTI` var). `SURE_DISI_IPTAL`, `BAKIYE_YETERSIZ` silinebilir. Metin UI/UX'in.

## 5. Bu paketteki yorumlarım (lider kararı değil, itiraz edilebilir)
1. **Okuma izni:** Branş ve kurs okuma için yeni izin yok, `takvim.goruntule`. 01/6 bu satırı yazmıyor.
2. **`GET /ogretmenler/:id`** görev listesinde açık değil; karar 04/24 ve 04/30 yüzünden liste iletişim taşımaz, form için bu uç gerekti. Süzgeçler sihirbazın kursa göre öğretmen süzmesi için.
3. **L-11 dar okundu:** Var olan personele öğretmen rolü eklemek hedef personel olduğu için `personel.duzenle` ister, yani **yalnız Süper**. G-02 bunu `ogretmen.duzenle` olarak yazıyor. Planlama'ya açılacaksa ürün kararı gerekir.
4. **Personel + öğretmen hedefte** branş ve davet de `personel.duzenle` ister: tek kapı, istisna yok.
5. **Branş pasifleştirme** aktif kurs varken reddedilir, toplu kapatma yok. **Kurs branş taşımaz.**
6. **Yeniden doğrulama:** Hesap açan ve hesaba dokunan öğretmen yazmaları ister. Branş listesi, kurs ve branş yazmaları istemez. Gerekçe: Y.D. isteyen yazmalarda ve tüm pasifleştirmelerde zorunlu.
7. **Pasifleştirme:** Yalnız öğretmen hesabı tümüyle pasif olur. Personel rolü de varsa yalnız öğretmenlik biter.
8. **Eski yol:** `hata-isleyici` 55P03, 40P01, 40001'i `aktorIslemi` dışında da 503 yapar. Faz 0 uçlarında 500'ün yerini alır. `PersonelServisi` tek çeviriye geçti; yanıt aynı.
9. **`rotaGozlemci`** (`buildApp` seçeneği) matris testi rota tablosunu okusun diye eklendi; üretim sunucusu vermez.

## 6. Açık işler ve riskler
- **G-02 "gelecek dersi olan öğretmen pasifleşemez":** Yazılmadı, ders tablosu yok. P4'te `OgretmenServisi.pasiflestir`. `ders-pg` içinde `it.todo`.
- **B-46 kapanmadı (görev gereği):** `+55XXXXXXXX` ile `+90` + aynı rakamlar 0005 normalizesinde aynı anahtar: öğretmen açmada hatalı 409 `alan: telefon`. Veli bağlamadan önce kapanmalı (L-24, QA İ-6).
- **B-49:** DB telefonsuz `aktif` hesabı hâlâ reddetmiyor. Bu servis yalnız `davet_bekliyor` açtığı için CHECK onu korur. K-2 ile P3/P6'da.
- **B-43:** Yalnız öğretmen hesabında kapandı. Personel ve öğrenci düzeltme ucu yok.
- **Numaralandırma, QA bakmalı:** `POST /ogretmenler` 409 `alan: eposta|telefon` hesabın varlığını Planlama'ya söyler. Personel ucunda yalnız Süper görüyordu, burada alan genişledi. Ayrıca bilinen kimlikte 403 `PERSONEL_HEDEFI` ile 404 hedefin personel olduğunu ayırır.
- **Yeniden aktifleştirme yok:** Pasif branş, kurs, öğretmen geri açılamaz; G-01 ve G-02 istemiyor, kaza dönüşü de yok. Ürün bakmalı.
- **Rolü olup profili olmayan eski öğretmen hesabı** listede görünmez, `POST` ile de eklenemez (personel değil). Canlı veri yok, risk şimdilik test verisinde.
- **Liste sayfalama yok** (branş, kurs, öğretmen). Ölçek açık.
- **Ölçülmedi:** Havuz doygunluğu, her işlemde iki ek sorgunun maliyeti (`set_config`, `SET LOCAL`), 100 paralel. Gerçek 40P01 tek senaryoda denendi; ürün yolunda kilitlenme denenmedi.
- **Test etkisi, sahibi QA:** `tests/guvenlik/06` DB izin testi yeni dört izni `KARAR` listesinde bilmediği için kırmızı (dokunma yetkim yok, karar 04/21, 04/26, 01/6 eklenmeli). `tests/guvenlik/11_sozlesme_urun` ve `apps/web/src/shared/hata.test.ts` yeni kodların web metni gelene kadar kırmızı.
