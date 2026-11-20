-- 0018_veli_arama_siniri (up)
-- P6-3: veli aramasi (POST /veliler/ara) aktor basina hiz sinirina girer (hesap numaralandirmaya karsi, QA I-6).
-- VERI ETKISI: yok. giris_siniri.kapsam kumesine 'veli_ara' eklenir; mevcut satirlar degismez.
-- Bagimlilik: 0016.
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon','veli_ara'));
