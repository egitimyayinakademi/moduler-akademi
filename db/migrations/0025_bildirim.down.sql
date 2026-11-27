-- 0025_bildirim (down)
-- VERI ETKISI: tum bildirimler SILINIR (okunmamis dahil). Hak/para etkisi yok. Canlida bildirim biriktiyse calistirma.
DROP TRIGGER IF EXISTS ders_oturumu_z_bildirim ON ders.ders_oturumu;
DROP FUNCTION IF EXISTS bildirim.ders_plani_degisti();
DROP FUNCTION IF EXISTS bildirim.gonder(uuid, text, text, text, text, text);
DROP TABLE IF EXISTS bildirim.bildirim;
DROP FUNCTION IF EXISTS bildirim.degistirilemez();
DROP SCHEMA IF EXISTS bildirim;
