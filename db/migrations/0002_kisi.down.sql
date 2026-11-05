-- 0002_kisi (down)
-- VERI ETKISI: YIKICI. Ogrenci profilleri, veliler ve veli-ogrenci baglantilari silinir.
DROP TABLE kisi.veli_ogrenci;
DROP FUNCTION kisi.veli_ogrenci_en_fazla_iki();
DROP TABLE kisi.veli;
DROP FUNCTION kisi.yas_sinifi(date, date);
DROP TABLE kisi.ogrenci_profili;
DROP SCHEMA kisi;
