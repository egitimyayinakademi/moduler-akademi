-- 0005_veri_butunlugu (down)
-- VERI ETKISI: `hak_surum` kolonundaki sayac degerleri SILINIR (is verisi degil, yalniz surum sayaci).
-- Eklenen kisitlar/indeksler kaldirilir (veri korunur, korumalar kalkar); fonksiyonlar 0004/0002 hallerine doner.
DROP INDEX kimlik.kullanici_telefon_uq;
DROP FUNCTION kimlik.telefon_normalize(text);
ALTER TABLE kisi.ogrenci_profili DROP CONSTRAINT ogrenci_profili_dogum_gelecek_degil;
CREATE OR REPLACE FUNCTION kisi.yas_sinifi(dogum date, referans date DEFAULT current_date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN date_part('year', age(referans, dogum)) < 13 THEN 'yas_13_alti'
    WHEN date_part('year', age(referans, dogum)) < 18 THEN 'yas_13_17'
    ELSE 'yas_18_ustu'
  END
$$;
CREATE OR REPLACE FUNCTION paket.hak_bakiye_negatif_olmasin() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mevcut bigint;
BEGIN
  PERFORM 1 FROM paket.ogrenci_paketi WHERE id = NEW.ogrenci_paketi_id FOR UPDATE;
  SELECT COALESCE(sum(adet), 0) INTO mevcut FROM paket.hak_defteri WHERE ogrenci_paketi_id = NEW.ogrenci_paketi_id;
  IF mevcut + NEW.adet < 0 THEN
    RAISE EXCEPTION 'Hak bakiyesi negatif olamaz (paket=%, mevcut=%, hareket=%)',
      NEW.ogrenci_paketi_id, mevcut, NEW.adet USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE paket.ogrenci_paketi DROP COLUMN hak_surum;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_verildi_kaynak;
DROP INDEX paket.hak_defteri_odeme_verildi_uq;
