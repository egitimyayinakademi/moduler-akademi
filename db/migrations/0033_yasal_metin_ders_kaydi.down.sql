-- 0033_yasal_metin_ders_kaydi (down)
-- VERI ETKISI: girilmis yasal metinler, okundu/izin kayitlari ve ders kaydi baglantilari SILINIR. Izin kayitlari hukuken kanittir: once yedek alin. Denetim kayitlari KALIR.
DROP FUNCTION ders.ders_kayitlarini_temizle();
DROP FUNCTION ders.kayit_alinabilir(uuid);
DROP FUNCTION ders.ders_kaydi_bitisi(uuid);
DROP FUNCTION ders.ders_kaydi_ac(uuid);
DROP FUNCTION ders.ders_kaydi_kaldir(uuid);
DROP FUNCTION ders.ders_kaydi_yaz(uuid, text);
DROP FUNCTION ders.kayit_durumu(uuid);
DROP FUNCTION ders.kayit_izni_eksik(uuid);
DROP TABLE ders.ders_kaydi;
DROP FUNCTION kimlik.kayit_izni_gecerli(uuid);
DROP FUNCTION kimlik.metin_onayla(text, integer, uuid, text);
DROP FUNCTION kimlik.kayit_izni_verebilir(uuid);
DROP TABLE kimlik.metin_onayi;
DROP FUNCTION kimlik.yasal_metin_surumu(text);
DROP TABLE kimlik.yasal_metin;
