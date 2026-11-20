-- 0018_veli_arama_siniri (down)
-- VERI ETKISI: 'veli_ara' sinir satirlari silinir.
DELETE FROM kimlik.giris_siniri WHERE kapsam = 'veli_ara';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon'));
