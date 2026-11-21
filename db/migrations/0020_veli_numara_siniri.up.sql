-- 0020_veli_numara_siniri (up)
-- Bagimsiz gozden gecirme (ekip/raporlar/12_bagimsiz_gozden_gecirme_kapi.md bulgu 2): GET /veliler/:id/iletisim (numara acma) aktor basina hiz sinirina girer
-- (toplu numara cekmeyi yavaslatir; tek iz denetim satiriydi). /veliler/ara icin 0018 ile ayni mekanizma.
-- VERI ETKISI: yok. giris_siniri.kapsam kumesine 'veli_numara' eklenir; mevcut satirlar degismez.
-- Bagimlilik: 0018. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir (yeni nesne yok, yine de kuraldir).
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon','veli_ara','veli_numara'));
