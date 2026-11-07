# Tur 1: Veri Mimarı raporu (data-architect)

Tarih: 2026-11-05. Kaynak: PLAN.md v4, MOBIL_PLAN.md, CLAUDE.md, PROTOKOL.md. Kapsam: PostgreSQL veri modeli taslağı. Kod/şema dosyası yazılmadı; yalnızca tasarım.

## 1. Temel ilkeler
- Tek akademi, tek şema (çok kiracılık yok). `public` yerine mantıksal şemalar: `kimlik`, `kisi`, `ders`, `paket`, `finans`, `iletisim`, `sistem`.
- Kimlikler `uuid` (v7, sıralı); para `numeric(12,2)` + `para_birimi` (TRY); zamanlar `timestamptz` (UTC saklanır, gösterim Europe/Istanbul). Ders saati ayrıca `tstzrange` ile tutulur (çakışma için).
- Silme yok, yumuşak durum: `silindi_at` yalnızca profil/kişi tablolarında; hareket tabloları (hak, ödeme, denetim) **yalnızca ekleme** (append-only).
- Durumlar PostgreSQL `enum` yerine `text + CHECK` (migrasyonda değer eklemek/geri almak kolay). Durum sözlüğü PLAN Bölüm 6 ile birebir.

## 2. Tablolar ve ilişkiler (taslak)
**Kimlik**
- `kullanici` (id, eposta uniq, telefon, parola_hash, durum, ad, soyad, son_giris_at). Girişsiz profil (13 yaş altı) için kullanıcı kaydı zorunlu değil: `ogrenci.kullanici_id` NULL olabilir.
- `rol` (kod: super_yonetici, yonetici, finans, planlama, destek, ogretmen, ogrenci, veli), `kullanici_rol` (çoktan çoğa), `yetki` + `rol_yetki` (matris ayarlanabilir; PLAN Bölüm 3). Yetkiyi sunucu denetler, tablo yalnızca kaynak.
- `oturum` (cihaz, son görülme, iptal), `dogrulama_kodu` (hash, son kullanma, deneme sayısı), `push_anahtari`.

**Kişiler**
- `ogrenci` (id, kullanici_id NULL, ad, soyad, dogum_yili, hesap_durumu, brans_tercihi, not). Yaş türetilir: `dogum_yili` saklanır, tam doğum tarihi **toplanmaz** (veri minimizasyonu; PLAN "doğum yılı alınır" ile uyumlu). Yaş sınıfı (`<13`, `13-17`, `18+`) görünüm/fonksiyon olarak hesaplanır, kolon olarak tutulmaz (yıl dönümünde bayatlar).
- `ogretmen` (kullanici_id, link_modu, sabit_link), `ogretmen_brans`, `ogretmen_musaitlik` (yalnız yönetim girer).
- `veli` (kullanici_id), `veli_ogrenci` (veli_id, ogrenci_id, iliski_turu, birincil, gerekce, ekleyen, eklenme_at, bitis_at). Kısıt: öğrenci başına **en fazla 2 aktif** veli; ikinci veli için gerekçe zorunlu. Tetikleyici ile sayım (partial unique + sayaç kontrolü). Veli yalnız 18 yaş altı için: 18 yaşını dolduran öğrencide bağlantı `bitis_at` ile kapanır (iş, zamanlanmış görev).
- `onay` (kisi, tur: kvkk_aydinlatma, bildirim_izni, kayit_riza, ticari_ileti; metin_surumu, veren_kisi, verildi_at, geri_alindi_at, kaynak/IP). Onay satırları değişmez; geri alma yeni satırla.

**Ders**
- `kurs`, `brans`; `ders_oturumu` (id, kurs_id, ogretmen_id, zaman_araligi tstzrange, sure_dk, tur grup/bireysel, min, max, rezervasyon_kapanis, durum, yayin, link_modu, link, seri_id, surum int). `EXCLUDE USING gist (ogretmen_id WITH =, zaman_araligi WITH &&) WHERE durum NOT IN ('iptal')` ile öğretmen çakışması veritabanı düzeyinde engellenir (`btree_gist`).
- `randevu` (id, oturum_id, ogrenci_id, hak_hareket_id, durum, olusturan, olusma_at). `UNIQUE (oturum_id, ogrenci_id) WHERE durum aktif`. Öğrenci çakışması: ayrı sütun aralığı + EXCLUDE (randevuya `zaman_araligi` kopyalanır, tetikleyiciyle oturumla senkron).
- `yoklama` (randevu_id uniq, durum: katildi/gec/katilmadi/ogretmen_yapamadi/akademi_iptal/ogrenci_onceden_iptal, giren, girdi_at, duzeltme_notu). Yoklama düzeltmesi yeni satır/versiyon (tarihçe tablosu).
- `ders_notu`, `ders_kaydi` (oturum_id, baglanti, kaydi_alan, bitis_at = olusma+30g, erisim kaydı) ve `kayit_erisim_log`.

**Paket ve hak**
- `paket_tanimi` (tur, ders_sayisi, gecerlilik_gun, fiyat, kapsam jsonb, aktif). Fiyat değişimi geçmişi etkilemesin: satın alımda fiyat/ders sayısı **kopyalanır**.
- `satis` (id, ogrenci_id, odeyen_kisi_id, indirim, toplam, durum) → `ogrenci_paketi` (satis_id, paket_tanimi_id, ders_sayisi_anlik, birim_deger_anlik = fiyat/ders sayısı, baslangic = ödeme onayı, bitis, durum).
- `hak_defteri` (id, ogrenci_paketi_id, tur: verildi/kullanildi/iade/telafi/aktarim/fark/duzeltme/sure_doldu, adet smallint (+/−), neden, randevu_id, odeme_id, iptal_id, gecerlilik_bitis, olusturan, olusma_at, idem_anahtari uniq). **Yalnızca INSERT**; UPDATE/DELETE yetkisi yok (rol izni + tetikleyici). Bakiye `SUM(adet)` ile; performans için `hak_bakiye` materialized/özet tablo yalnızca tetikleyiciyle güncellenir, doğruluk kaynağı defterdir.
- `telafi_hakki` hak_defteri satırı olarak (tur=telafi, gecerlilik_bitis = +60 gün, kaynak_randevu_id).

**Finans**
- `odeme` (id, satis_id, yontem iyzico/havale, tutar, odenen, durum, saglayici_ref uniq, dekont_dosya_id, onaylayan, onay_at, red_nedeni, olusma_at).
- `odeme_olay` (id, odeme_id, tur, ham_yuk jsonb, saglayici_olay_id **uniq**, islendi_at) — webhook'lar önce buraya yazılır (idempotency), sonra işlenir.
- `iade` (id, odeme_id, ogrenci_paketi_id, tutar, hesap: kalan_hak × birim_deger_anlik, gerekce, durum, onaylayan, saglayici_ref), `dekont_dosya` (nesne anahtarı, hash, boyut, yukleyen).
- `iptal` (id, randevu_id veya oturum_id, kaynak: ogrenci/akademi/ogretmen/min_katilimci, secim: iade/aktarim/fark, gerekce, olusturan) — hak defteri ve iade satırlarına referans veren **tek olay kaydı**.

**Sistem**
- `denetim_kaydi` (id, zaman, aktor_id, aktor_rol, eylem, nesne_tur, nesne_id, once jsonb, sonra jsonb, gerekce, ip, cihaz, istek_id). `ayar` (kapsam, anahtar, deger), `modul`, `ice_aktarim` (parti, satir, durum, hata), `bildirim_*`, `destek_talebi` (1.1).

## 3. Ders hakkı ile finans tutarlılığı
Zincir: `odeme (başarılı)` → `satis` → `ogrenci_paketi` → `hak_defteri(verildi)`; kullanım: `randevu` → `hak_defteri(kullanildi)`; sonuç: `iptal` → `hak_defteri(iade|telafi|aktarim)` ± `iade`.
- **Tek transaction kuralı:** ödeme durumu "başarılı"ya geçişi, paket oluşumu ve `verildi` satırı aynı transaction'da; `hak_defteri.idem_anahtari = 'odeme:<id>:verildi'` unique, webhook tekrarında ikinci satır eklenemez (PLAN 14/1).
- **Aynı hak iki randevuda harcanmaz:** `UNIQUE (randevu_id) WHERE tur='kullanildi'` ve iptalde `iade/telafi` satırı yalnızca bir kez (`UNIQUE (iptal_id, tur)`). Bakiye negatif olamaz: kullanım öncesi `SELECT ... FOR UPDATE` ile `ogrenci_paketi` kilidi + tetikleyicide `bakiye >= 0` kontrolü.
- **Son kontenjan yarışı:** `ders_oturumu` satırı `FOR UPDATE` (veya `randevu` sayacı + advisory lock `oturum_id`), `max` kontrolü kilit altında; yenilen taraf açık hata kodu alır.
- **Çoklu paket:** düşüm sırası bitişi en yakın olandan; sorgu `ORDER BY bitis, id FOR UPDATE SKIP LOCKED` ile deterministik.
- **İade formülü:** `iade.tutar = kalan_hak × birim_deger_anlik`; hesap anındaki değerler `iade` satırına kopyalanır, sonra paket fiyatı değişse de denetlenebilir. Kontrol kısıtı: `Σ iade.tutar ≤ odeme.odenen` (tetikleyici/constraint trigger).
- **Mutabakat görünümleri:** (a) `Σ hak_defteri.adet` = `ders_sayisi_anlik − kullanılan − iade − yanan`, (b) her `başarılı` ödeme için tam bir `verildi` satırı, (c) iade toplamı ≤ tahsilat. Bu üç sorgu gecelik worker ile çalışır, ihlal yöneticiye uyarı; aynı sorgular QA testleri olarak da kullanılır.
- **Kısmi ödeme/taksit MVP'de yok:** `odeme.durum` sözlüğü "Kısmi ödeme"yi içerse de MVP'de üretilmez (kısıtla kapatılabilir). Şema taksite genişleyebilmesi için `odeme` → `satis` ilişkisi 1-N bırakıldı.
- **Hak defteri düzeltmesi:** silme yok, ters kayıt (duzeltme, neden zorunlu, onay özeti, denetim).

## 4. Denetim izi
- Uygulama düzeyi: hassas işlemler (iade, hak düzeltme, ödeme reddi, yetki değişimi, toplu iptal) `denetim_kaydi`'na gerekçe ile aynı transaction'da yazılır.
- Veritabanı düzeyi: `hak_defteri`, `odeme`, `iade`, `yoklama`, `veli_ogrenci`, `kullanici_rol` için tetikleyici ile satır tarihçesi (`*_tarihce`); uygulama denetimi atlansa bile iz kalır.
- Değiştirilemezlik: `denetim_kaydi` ve `hak_defteri` için uygulama rolüne yalnız `INSERT, SELECT`; hash zinciri (`onceki_hash`) ile kurcalama tespiti [ÖNERİ, MVP+]. Ayrı salt-okunur denetim rolü; yedekler şifreli.
- Okuma izi (kim hangi çocuğun verisini açtı) için `erisim_kaydi` yalnız yönetim/destek tarafından görüntüleme için (KVKK'da veri erişim kanıtı); hacim büyük olacağından kısa saklama (90 gün).
- Saklama: denetim kaydı ve finans hareketi 10 yıl (VUK/TTK saklama yükümlülüğü) [DOĞRULA mali müşavir]; kişisel alanlar gerektiğinde anonimleştirilir, kayıt silinmez.

## 5. KVKK ve 18 yaş altı veri riskleri
| Risk | Etki | Önlem |
|---|---|---|
| Çocuk verisi (ad, doğum yılı, ders notu, katılım) | Yüksek | Minimum alan; doğum tarihi yerine yıl; veli/öğrenci izolasyonu (satır düzeyi güvenlik, RLS) |
| 13 yaş altı girişsiz profil | Yüksek | Rıza yalnız veliden, `onay.veren_kisi` ayrı kayıt; çocuğa doğrudan bildirim/pazarlama yok |
| İkinci veli / vasi | Orta | Gerekçe + denetim; ayrılan velinin erişimi `bitis_at` ile anında kapanır |
| Ders kaydı (görüntü/ses) | Çok yüksek | Platform dosya saklamaz, yalnız bağlantı; 30 gün otomatik kaldırma işi; rıza yoksa kayıt erişimi kapalı; erişim logu |
| WhatsApp/SMS telefon numaraları | Orta | İzin tablosu; ticari ileti (İYS) ile bilgilendirme ayrı `onay.tur` |
| Dekont dosyaları (IBAN, ad) | Orta | Web kökü dışında nesne depo, imzalı kısa ömürlü URL, erişim logu |
| Ham webhook gövdeleri / loglar | Orta | Kart verisi hiç gelmez; `ham_yuk` kişisel alan maskeli, 90 gün sonra sil |
| Yedekler | Yüksek | Şifreli, Türkiye içi; silme talebi yedeklerde "yeniden yükleme sonrası tekrar uygula" listesiyle |
| Hesap silme / unutulma | Yüksek | Finans kayıtları yasal saklama nedeniyle kalır; kişi alanları anonimleştirilir (`ad='Silinmiş kullanıcı'`), iletişim ve not silinir |
| Alanda şifreleme | Orta | Telefon/e-posta/TCKN **toplanmıyor** (TCKN gerekirse fatura için ayrı karar); parola Argon2id; hassas alanlar için `pgcrypto`/uygulama düzeyi şifreleme [ÖNERİ: dekont notu, tıbbi/özel not yasak] |
- Erişim: uygulama rolü ile migrasyon rolü ayrı; raporlama rolü yalnız görünümlerde ve maskeli. RLS politikaları öğretmen (yalnız kendi oturumları), veli (yalnız bağlı öğrenciler), öğrenci (kendisi) için; ek olarak uygulama katmanı denetimi (çift kilit).
- Saklama sürelerinin netleşmesi hukuki danışmanlık ister [DOĞRULA]; şema `saklama_bitis` alanlarını destekleyecek biçimde tasarlandı.

## 6. Migrasyon stratejisi
- Araç: Node.js yığını ile uyumlu SQL tabanlı migrasyon (ör. node-pg-migrate veya Prisma Migrate; seçim backend-developer ile, **veri-architect önerisi: düz SQL migrasyon**, çünkü EXCLUDE/tetikleyici/RLS ORM şemasında ifade edilemez). Yığın değiştirme yetkisi bende değil; lidere not.
- Her migrasyon: `up` + `down` + veri etkisi notu (CLAUDE.md kuralı). İleri uyumlu "genişlet → geçiş → daralt" (expand/contract) deseni; kolon kaldırma en az bir sürüm sonra.
- Sıra: (1) kimlik/rol, (2) kişiler, (3) ders, (4) paket/hak, (5) finans, (6) iletişim, (7) sistem + tetikleyici/RLS/denetim. Her faz sonrası `seed` (roller, yetki matrisi, durum sözlüğü, varsayılan ayarlar).
- Ortamlar: yerel, test (iyzico sandbox), canlı; canlıya yalnız CI geçen migrasyon, öncesinde otomatik yedek ve `pg_dump` kontrolü.
- **CSV içe aktarım (Faz 4):** `ice_aktarim_parti` + `ice_aktarim_satir` ara (staging) tablolar; doğrulama (TC/telefon biçimi, tekrar tespit, 18 yaş altı için veli şartı), kuru çalıştırma raporu, satır başına idempotent anahtar (`kaynak_ref` uniq). Mevcut "kalan hak" için ödeme yokken `hak_defteri(tur=duzeltme, neden='acilis_bakiyesi', parti_id)` açılış satırları; finans ile bağı kurulamayan haklar işaretli (`kaynak='ice_aktarim'`) ve mutabakat sorgularında ayrı sayılır. Geri alma: parti kimliğine göre tüm eklenenleri kaldıran script (parti henüz canlı kullanılmadıysa).
- Yedek/geri dönüş: günlük `pg_basebackup` + WAL arşivi (PITR), sunucu dışı şifreli kopya, **aylık geri dönme tatbikatı**; migrasyon öncesi anlık yedek.

## 7. Açık sorular / lidere ve diğer rollere öneri
1. Backend ile sahiplik: şema ve migrasyon dosyaları bende (`db/`), iş mantığı servisleri backend-developer'da; transaction sınırları backend'de ama kuralı DB kısıtı olarak da tutarım. Çakışma çıkarsa PROTOKOL biçiminde itiraz açılır.
2. [ÖNERİ] RLS kullanımı backend'i bağlar (her istekte `SET LOCAL app.kullanici_id`); backend-developer onayı gerekir.
3. [DOĞRULA] Fatura/e-arşiv için TCKN/VKN toplanacak mı? Toplanacaksa şifreli alan + erişim kısıtı şart.
4. Bildirim kaydı hacmi büyür (hatırlatma × öğrenci); bölümleme (aylık partition) ve 12 ay saklama öneriyorum.
5. Ölçek [AÇIK]: tablo bölümleme ve indeks stratejisi ölçek netleşince kesinleşir; mevcut taslak birkaç bin öğrenciye kadar tek PostgreSQL için yeterli.
6. Durum sözlüğündeki "Kısmi ödeme/Kısmi iade" MVP'de üretilmeyecek mi? Ürün mimarı (product-architect) netleştirsin.
