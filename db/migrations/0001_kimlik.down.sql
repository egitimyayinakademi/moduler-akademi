-- 0001_kimlik (down)
-- VERI ETKISI: YIKICI. kimlik semasindaki tum kullanici, rol, izin ve rol atamalari silinir.
-- Yalnizca bos/yerel veritabaninda calistirin; canlida once yedek alin.
DROP TABLE kimlik.kullanici_rol;
DROP TABLE kimlik.rol_izin;
DROP TABLE kimlik.izin;
DROP TABLE kimlik.rol;
DROP TABLE kimlik.kullanici;
DROP SCHEMA kimlik;
