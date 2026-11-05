-- 0004_paket (down)
-- VERI ETKISI: YIKICI. Paket tanimlari, ogrenci paketleri ve TUM hak defteri hareketleri silinir.
-- (DROP TABLE yalniz-ekleme tetikleyicisini atlar.) Canlida kullanma; once yedek.
DROP VIEW paket.hak_bakiye;
DROP TABLE paket.hak_defteri;
DROP FUNCTION paket.hak_bakiye_negatif_olmasin();
DROP TABLE paket.ogrenci_paketi;
DROP TABLE paket.paket_tanimi;
DROP SCHEMA paket;
