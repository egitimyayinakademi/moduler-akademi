-- 0022_dekont (down)
-- VERI ETKISI: paket.dekont ve tum dekont kayitlari SILINIR (dizindeki dosyalar kalir, elle temizlenir); odeme.ara_not kalkar; yeni iki izin ve rol baglari kalkar.
-- Canlida dekont varsa asla calistirma.
DROP POLICY odeme_guncelle ON paket.odeme;
DROP TRIGGER odeme_a_app_durum_kilidi ON paket.odeme;
DROP FUNCTION paket.odeme_app_durum_kilidi();
DROP TABLE paket.dekont;
DELETE FROM kimlik.rol_izin WHERE izin_kod IN ('odeme.dekont.yukle', 'odeme.kendi.dekont');
DELETE FROM kimlik.izin WHERE kod IN ('odeme.dekont.yukle', 'odeme.kendi.dekont');
ALTER TABLE paket.odeme DROP CONSTRAINT odeme_ara_not_uzunluk;
ALTER TABLE paket.odeme DROP CONSTRAINT odeme_id_ogrenci_uq;
ALTER TABLE paket.odeme DROP COLUMN ara_not;
