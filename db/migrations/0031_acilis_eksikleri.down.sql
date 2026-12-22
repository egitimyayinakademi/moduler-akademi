-- 0031_acilis_eksikleri (down)
-- VERI ETKISI: girilmis banka bilgisi, baglanti alinma zamanlari ve sifre baglantilari SILINIR. Yazilmis bildirimler ve denetim kayitlari KALIR.
-- 'parola' amacli kodlar ve parola_* sayaclari silinir (kisa omurlu; eski CHECK bunlarla kurulamaz).
DROP TRIGGER kullanici_parola_degisti ON kimlik.kullanici;
DROP TRIGGER kullanici_iletisim_degisti ON kimlik.kullanici;
DROP FUNCTION kimlik.kullanici_iletisim_degisti();
ALTER TABLE kimlik.kullanici DROP COLUMN iletisim_degisti_at;
DROP TABLE kimlik.parola_baglantisi;
DROP FUNCTION bildirim.parola_degisti();
DROP FUNCTION bildirim.parola_baglantisi_uretildi();

DELETE FROM kimlik.rol_izin WHERE izin_kod = 'hesap.parola_baglantisi';
DELETE FROM kimlik.izin WHERE kod = 'hesap.parola_baglantisi';

DELETE FROM kimlik.dogrulama_kodu WHERE amac = 'parola';
ALTER TABLE kimlik.dogrulama_kodu DROP CONSTRAINT dogrulama_kodu_amac_check;
ALTER TABLE kimlik.dogrulama_kodu ADD CONSTRAINT dogrulama_kodu_amac_check CHECK (amac IN ('giris'));
DELETE FROM kimlik.giris_siniri WHERE kapsam IN ('parola_ip', 'parola_hesap');
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon','veli_ara','veli_numara'));

DROP TABLE paket.banka_bilgisi;

DROP FUNCTION ders.baglanti_alindi(uuid);
ALTER TABLE ders.randevu DROP COLUMN baglanti_alindi_at;
