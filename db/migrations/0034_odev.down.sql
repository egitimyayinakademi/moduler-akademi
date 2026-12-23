-- 0034_odev (down)
-- VERI ETKISI: verilmis odevler ve "yaptim" isaretleri SILINIR. Once yedek alin. Gonderilmis bildirimler ve denetim kayitlari KALIR.
DROP FUNCTION ders.odev_isaretle(uuid, uuid, boolean);
DROP FUNCTION ders.ogrenci_odevleri(uuid);
DROP FUNCTION ders.odev_yapanlar(uuid);
DROP FUNCTION ders.odev_oku(uuid);
DROP FUNCTION ders.odev_kaldir(uuid);
DROP FUNCTION ders.odev_yaz(uuid, text, date);
DROP TABLE ders.odev_durumu;
DROP TABLE ders.odev;
