-- 0008_oturum_sertlestirme (down)
-- VERI ETKISI: 'giris_hesap_ip' sinir sayaclari SILINIR (zaten en cok 15 dk yasar). Tetikleyiciler ve dizin kalkar.
-- Up'in iptal ettigi oturumlar GERI ACILMAZ (iptal_at kalir; kullanicilar yeniden giris yapar).
DROP TRIGGER kullanici_rol_verildi_oturum_iptal ON kimlik.kullanici_rol;
DROP TRIGGER kullanici_rol_bitti_oturum_iptal ON kimlik.kullanici_rol;
DROP FUNCTION kimlik.kullanici_rol_oturum_iptal();
DROP TRIGGER kullanici_durum_oturum_iptal ON kimlik.kullanici;
DROP FUNCTION kimlik.kullanici_durum_oturum_iptal();

DROP INDEX kimlik.dogrulama_kodu_hata_idx;

DELETE FROM kimlik.giris_siniri WHERE kapsam = 'giris_hesap_ip';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_ip','kod_ip','yeniden_hesap'));
