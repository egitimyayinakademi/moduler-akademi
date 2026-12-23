-- 0038_randevu_bildirimleri (down)
-- VERI ETKISI: tetikleyiciler ve islevler silinir; uretilmis bildirimler KALIR.
DROP TRIGGER randevu_z_alindi_bildirim ON ders.randevu;
DROP FUNCTION bildirim.randevu_alindi();
DROP TRIGGER iptal_olayi_z_randevu_bildirim ON ders.iptal_olayi;
DROP FUNCTION bildirim.randevu_iptali();
DROP FUNCTION bildirim.randevu_ders_metni(text, timestamptz);
