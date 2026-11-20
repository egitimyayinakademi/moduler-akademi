-- 0016_ogrenci_kaydi_on_kosullar (down)
-- VERI ETKISI: kod_kanali sutunu silinir (veli kanalli oturum bilgisi kaybolur). Telefon indeksi eski islevle kurulur: '+55XXXXXXXX' ile
-- '+90XXXXXXXX' tekrar ayni anahtara duserse geri alma 23505 ile durur (once cakisan satirlari duzeltin). 'kod_telefon' sinir satirlari silinir.
DELETE FROM kimlik.giris_siniri WHERE kapsam = 'kod_telefon';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip'));
ALTER TABLE kimlik.oturum DROP COLUMN kod_kanali;
DROP TRIGGER kullanici_telefon ON kimlik.kullanici;
DROP FUNCTION kimlik.kullanici_telefon_kontrol();
ALTER TABLE kimlik.kullanici ADD CONSTRAINT kullanici_davet_telefon
  CHECK (durum <> 'davet_bekliyor' OR kimlik.telefon_normalize(telefon) IS NOT NULL) NOT VALID;
DROP INDEX kimlik.kullanici_telefon_uq;
CREATE OR REPLACE FUNCTION kimlik.telefon_normalize(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d = '' THEN NULL
    WHEN d ~ '^00' THEN substr(d, 3)
    WHEN d ~ '^0[1-9]' AND length(d) = 11 THEN '90' || substr(d, 2)
    WHEN length(d) = 10 AND d ~ '^[1-9]' THEN '90' || d
    ELSE d
  END
  FROM (SELECT regexp_replace(COALESCE(t, ''), '\D', '', 'g') AS d) x
$$;
CREATE UNIQUE INDEX kullanici_telefon_uq ON kimlik.kullanici (kimlik.telefon_normalize(telefon))
  WHERE kimlik.telefon_normalize(telefon) IS NOT NULL;
COMMENT ON TABLE kisi.veli_ogrenci IS NULL;
