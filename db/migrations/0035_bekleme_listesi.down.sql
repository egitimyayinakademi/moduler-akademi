-- 0035_bekleme_listesi (down)
-- VERI ETKISI: bekleme kayitlari SILINIR. Randevular, haklar ve gonderilmis bildirimler KALIR.
DROP FUNCTION bildirim.bekleme_bildir();
DROP TRIGGER randevu_z_bekleme ON ders.randevu;
DROP FUNCTION ders.bekleme_kapat();
DROP FUNCTION ders.bekleyenler(uuid);
DROP FUNCTION ders.beklenen_dersler(uuid);
DROP FUNCTION ders.bekleme_cik(uuid, uuid);
DROP FUNCTION ders.bekleme_gir(uuid, uuid);
DROP TABLE ders.bekleme;
