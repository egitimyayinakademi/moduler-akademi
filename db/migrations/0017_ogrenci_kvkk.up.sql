-- 0017_ogrenci_kvkk (up)
-- Kullanici karari 04/19, gereksinim G-25 (KVKK onayi alindi + tarih). Tasarim: ekip/faz1/04_p6_ogrenci_veli_kaydi.md.
-- VERI ETKISI: kisi.ogrenci_profili.kvkk_onay_at (date, bos olabilir) eklenir; tablo yeniden yazilmaz, mevcut satirlar NULL kalir.
-- Yeni kayitta uygulama zorunlu tutar (KVKK metni hukuk gorusune bagli [DOGRULA]). Gelecek tarih ve dogumdan once tarih reddedilir.
ALTER TABLE kisi.ogrenci_profili ADD COLUMN kvkk_onay_at date;
ALTER TABLE kisi.ogrenci_profili ADD CONSTRAINT ogrenci_profili_kvkk_tarih
  CHECK (kvkk_onay_at IS NULL OR (kvkk_onay_at <= (timezone('Europe/Istanbul', now()))::date AND kvkk_onay_at >= DATE '2000-01-01')) NOT VALID;
