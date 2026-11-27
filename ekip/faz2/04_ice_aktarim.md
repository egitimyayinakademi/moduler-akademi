# Faz 2 dilim 6: mevcut verinin içe aktarımı (tasarım taslağı)

Durum: **YAPILDI (27 Kas 2026; kapsam: API + web + mobil ekran, girişsiz aktarım — kullanıcı onayı).** Kod: `apps/api/src/servis/ice-aktarim.ts`, `ogrenci-csv.ts`, migrasyon 0025, `apps/web/src/features/iceaktar/`. Testler: `apps/api/test/ice-aktarim-pg.test.ts` (7), `ogrenci-csv.test.ts` (+4), web `iceaktar.test.tsx`. Sapmalar: veli ad için isteğe bağlı `veli_ad_soyad` sütunu (yoksa "Veli <soyad>"); aynı dosya özeti iptalden sonra da yeniden aktarılamaz (tekil indeks); ekran görsel doğrulaması yok; `ogrenci.duzenle` olup `finans.duzenle` olmayan (Destek) menüde görür ama aktarımda DB reddeder. Dayanak: `01_gereksinim_tasarim.md` G11, `kararlar/04` madde 39 (K-6), migrasyon 0009 (ön izleme), `servis/ogrenci-csv.ts`. İade/hak düzeltme dilimiyle ortak dosya yok; ortak nokta yalnız hak defteri (`acilis` ve `duzeltme` türleri) ve migrasyon numarası.

## 1. Kapsam (K-6, onaylı)
Öğrenci + paket + kalan hak. Geçmiş dersler aktarılmaz. Tek transaction, dosya özetiyle tekrar aktarım engeli, toplu iptal ters satırla.

## 2. Dosya biçimi (mevcut ön izleme genişler)
Mevcut sütunlar: `ad, soyad, dogum_tarihi, veli_telefon, veli_eposta`. Eklenen (isteğe bağlı üçlü, ya hep ya hiç): `paket_kodu, kalan_hak, bitis_tarihi`. Paket kodu mevcut `paket_tanimi.kod` olmalı; kalan hak ≥ 1 ve tanımın ders sayısını aşamaz; bitiş tarihi gelecekte. Paket sütunları boşsa yalnız öğrenci aktarılır. Yeni satır hataları: `PAKET_KODU_BILINMIYOR`, `KALAN_HAK_GECERSIZ`, `BITIS_TARIHI_GECERSIZ`, `PAKET_ALANLARI_EKSIK`.

## 3. Varsayılanlar (kullanıcı onayına bağlı)
- Öğrenci **girişsiz** aktarılır (hesap ve davet yok; öğrenci/veli iletişimi sonradan tek tek açılır). `kvkk_onay_at` boş kalır (0017'de null olabilir); KVKK onayı aktarımla verilmiş sayılmaz.
- Veli iletişimi dosyadaki gibi bağlanır (18 yaş altı için zorunlu, ön izlemedeki kural).
- Paket: `ogrenci_paketi` (net tutar 0, durum `aktif`, başlangıç = aktarım günü, bitiş = dosyadaki) + `hak_defteri` `acilis` satırı (neden: aktarım kaydı). Para değeri yok, iade tabanına girmez (G7).
- Yinelenen öğrenci (ad+soyad+doğum, sistemde var): satır aktarılmaz, "mevcut" diye raporlanır; paket yalnız yeni öğrenci için açılır.

## 4. Akış ve uçlar
`POST /ice-aktarim/ogrenci/on-izleme` (var) → `POST /ice-aktarim/ogrenci/uygula` (aynı dosya, `ogrenci.duzenle` + `paket.sat` + yeniden doğrulama; dosya özeti daha önce uygulandıysa `CAKISMA`; hatalı satır varsa hiçbiri yazılmaz) → `POST /ice-aktarim/:id/iptal` (yalnız hiç randevu/harcama olmamış paketlerde: `acilis` için ters `duzeltme` satırı, öğrenciler arşive; harcama varsa reddedilir).

## 5. Veri modeli (migrasyon 0025, numara iade oturumuyla çakışırsa birleştirmede düzeltilir)
`ice_aktarim_kaydi`: `tur` ve `asama` kümesine `ogrenci_paket`, `uygulandi`, `iptal`. Yeni `sistem.ice_aktarim_nesne (kayit_id, ogrenci_id, ogrenci_paketi_id)` yalnız kimlikler tutar (toplu iptal için); satır verisi (ad, telefon) hiçbir yerde saklanmaz (KVKK, 0009 ilkesi).

## 6. Ekran (web ve mobil ayrı)
Yönetim > Ayarlar altında "İçe aktar": web tek ekran (dosya seç → ön izleme tablosu hatalı satırlar üstte → "Aktar" yeniden doğrulamayla); mobil adım adım (dosya, özet, onay). İptal, aktarım geçmişi satırından.

## 7. Kapı (kısa)
Tek transaction (ortada hata → hiçbir şey yazılmaz), aynı dosya iki kez, harcanmış pakette iptal reddi, yetki (`ogrenci.duzenle` olmayan 403), formül enjeksiyonu yeni sütunlarda, iade formülüne `acilis` girmediği, denetim kaydında satır verisi yok.
