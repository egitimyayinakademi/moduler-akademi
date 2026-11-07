-- 0013_ders_oturumu (down)
-- VERI ETKISI: ders.ders_oturumu ve ders.ders_serisi TUM satirlariyla SILINIR: planlanmis/yayinlanmis tum dersler ve seriler kaybolur.
-- Randevu, yoklama veya hak defteri bu tablolara bagliysa (sonraki migrasyonlar) once onlar geri alinmali; yoksa DROP FK hatasiyla durur, veri bozulmaz.
-- Kurs, brans, ogretmen ve izin kayitlari (0012) degismez. Canlida calistirmayin; once yedek.
DROP TABLE ders.ders_oturumu;
DROP TABLE ders.ders_serisi;
DROP FUNCTION ders.oturum_yetkinlik_denetle();
