-- 0027_zamanli_isler (down)
-- VERI ETKISI: tetikleyiciler ve islevler silinir; uretilmis bildirimler KALIR (0026 tablosu). Sistem aktoru silinir: aktorun yazdigi denetim kaydi, iptal olayi
-- ya da baska satir varsa FK nedeniyle geri alma BASARISIZ olur (kayit silinmez, bu bilincli). Canlida otomatik iptal calistiysa down yasak.
DROP TRIGGER IF EXISTS ders_oturumu_z_iptal_bildirim ON ders.ders_oturumu;
DROP TRIGGER IF EXISTS iptal_olayi_z_bildirim ON ders.iptal_olayi;
DROP FUNCTION IF EXISTS bildirim.oturum_iptali();
DROP FUNCTION IF EXISTS bildirim.iptal_olayi_ogrenciye();
DROP FUNCTION IF EXISTS bildirim.hak_bitis_uyarilari_uret();
DROP FUNCTION IF EXISTS bildirim.ders_hatirlatmalari_uret();
DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = '00000000-0000-4000-8000-0000000000f1';
DELETE FROM kimlik.kullanici WHERE id = '00000000-0000-4000-8000-0000000000f1';
