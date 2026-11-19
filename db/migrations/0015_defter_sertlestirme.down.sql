-- 0015_defter_sertlestirme (down)
-- VERI ETKISI: Veri silinmez/degismez; yalniz kisitlar, tetikleyiciler ve tekillik kalkar. Geri alinca bu migrasyonun kapattigi bosluklar (N1-N7) yeniden acilir.
-- Eski normal indeksler yeniden kurulur (veri uyumsuzlugu riski yok).
DROP TRIGGER randevu_gecis_denetle ON ders.randevu;
DROP FUNCTION ders.randevu_durum_gecis_denetle();
DROP TRIGGER hak_defteri_b_iade_paket ON paket.hak_defteri;
DROP FUNCTION paket.hak_defteri_iade_paketi();
DROP TRIGGER hak_defteri_a_kilit_tur ON paket.hak_defteri;
DROP FUNCTION paket.hak_defteri_tur_kilidi();
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_iptal_randevulu;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_donus_iptal;
ALTER TABLE paket.ogrenci_paketi DROP CONSTRAINT ogrenci_paketi_kaynak_randevu_ogrenci_fk;
ALTER TABLE ders.randevu DROP CONSTRAINT randevu_id_ogrenci_uq;
CREATE INDEX iptal_olayi_randevu_idx ON ders.iptal_olayi (randevu_id);
ALTER TABLE ders.iptal_olayi DROP CONSTRAINT iptal_olayi_randevu_uq;
DROP INDEX paket.ogrenci_paketi_kaynak_randevu_uq;
CREATE INDEX ogrenci_paketi_kaynak_randevu_idx ON paket.ogrenci_paketi (kaynak_randevu_id) WHERE kaynak_randevu_id IS NOT NULL;
