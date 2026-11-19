-- 0014_randevu (down)
-- VERI ETKISI: YIKICI. ders.randevu, ders.iptal_olayi, ders.yoklama TUM satirlariyla SILINIR (randevular, iptal olaylari, yoklama gecmisi).
--   hak_defteri satirlari SILINMEZ (yalniz-ekleme) ama randevu_id/iptal_id bagi (FK) ve harcama_no kolonu kalkar: defterdeki randevu kimlikleri FK'siz uuid olarak kalir
--   (hangi randevuya ait oldugu artik dogrulanamaz). ogrenci_paketi.ders_turu / brans_id / kaynak_randevu_id kolonlari kalkar (telafi paketinin kaynak izi gider).
--   paket.paket_tanimi TELAFI_* satirlari yalniz hicbir ogrenci_paketi baglamiyorsa silinir.
-- ZINCIRLI SATIR UYARISI: bir randevuda birden fazla 'kullanildi' satiri varsa (kullanildi, iade, kullanildi) eski tekil indeks KURULAMAZ ve down HATAYLA DURUR;
--   veri bozulmaz (islem geri alinir). Once zincir incelenmeli. Canlida calistirmayin; once yedek.
-- Not: db/grants/akademi_app.sql 0014 eki (ders tablolari, ogrenci_paketi kolon yetkisi) down sonrasi grants'in eski surumuyle yeniden uygulanir.

-- Eski tekil indeks once: zincirli satir varsa burada durur, hicbir sey degismez.
DROP INDEX paket.hak_defteri_randevu_harcama_uq;
DROP INDEX paket.hak_defteri_randevu_donus_uq;
CREATE UNIQUE INDEX hak_defteri_randevu_kullanim_uq ON paket.hak_defteri (randevu_id) WHERE tur = 'kullanildi';

DROP TRIGGER hak_defteri_a_randevu_bag ON paket.hak_defteri;
DROP FUNCTION paket.hak_defteri_randevu_bagla();
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_randevu_tekil_adet;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_randevu_fk;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_iptal_fk;
DROP INDEX paket.hak_defteri_randevu_idx;
ALTER TABLE paket.hak_defteri DROP COLUMN harcama_no;

DROP VIEW paket.kullanilabilir_hak;
ALTER TABLE paket.ogrenci_paketi DROP CONSTRAINT ogrenci_paketi_kaynak_randevu_fk;
ALTER TABLE paket.ogrenci_paketi DROP CONSTRAINT ogrenci_paketi_brans_fk;
ALTER TABLE paket.ogrenci_paketi DROP CONSTRAINT ogrenci_paketi_ders_turu;
DROP INDEX paket.ogrenci_paketi_kaynak_randevu_idx;
ALTER TABLE paket.ogrenci_paketi DROP COLUMN kaynak_randevu_id;
ALTER TABLE paket.ogrenci_paketi DROP COLUMN brans_id;
ALTER TABLE paket.ogrenci_paketi DROP COLUMN ders_turu;
DELETE FROM paket.paket_tanimi t WHERE t.kod IN ('TELAFI_BIREYSEL','TELAFI_GRUP')
  AND NOT EXISTS (SELECT 1 FROM paket.ogrenci_paketi p WHERE p.paket_tanimi_id = t.id);

DROP VIEW ders.katilim_gorunumu;
DROP TRIGGER oturum_tamamlama_denetle ON ders.ders_oturumu;
DROP TRIGGER oturum_max_alti_denetle ON ders.ders_oturumu;
DROP TRIGGER oturum_randevu_saat_esitle ON ders.ders_oturumu;
DROP INDEX ders.ders_oturumu_yayinda_baslangic_idx;
DROP INDEX ders.ders_oturumu_yayinda_bitis_idx;
DROP TABLE ders.yoklama;
DROP TABLE ders.iptal_olayi;
DROP TABLE ders.randevu;
DROP FUNCTION ders.yoklama_surum_ata();
DROP FUNCTION ders.oturum_tamamlama_denetle();
DROP FUNCTION ders.oturum_max_alti_denetle();
DROP FUNCTION ders.oturum_randevu_saat_esitle();
DROP FUNCTION ders.randevu_kontenjan_denetle();
DROP FUNCTION ders.randevu_aralik_kopyala();
