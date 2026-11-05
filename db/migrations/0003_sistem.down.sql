-- 0003_sistem (down)
-- VERI ETKISI: YIKICI. Tum denetim kayitlari silinir (DROP TABLE tetikleyiciyi atlar). Canlida kullanma.
-- Not: sistem.yalniz_ekleme_koru() 0004 tarafindan kullanilir; 0004 down daha once calismis olmalidir.
DROP TABLE sistem.denetim_kaydi;
DROP FUNCTION sistem.yalniz_ekleme_koru();
DROP SCHEMA sistem;
