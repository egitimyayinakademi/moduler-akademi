-- 0020_veli_numara_siniri (down)
-- VERI ETKISI: 'veli_numara' sinir satirlari silinir.
DELETE FROM kimlik.giris_siniri WHERE kapsam = 'veli_numara';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon','veli_ara'));
