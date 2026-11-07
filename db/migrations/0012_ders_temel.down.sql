-- 0012_ders_temel (down)
-- VERI ETKISI: ders.brans, ders.kurs, ders.ogretmen_brans, kisi.ogretmen_profili TUM satirlariyla SILINIR: branslar, kurslar, yetkinlikler, sabit oda baglantilari kaybolur.
-- Bu migrasyonla acilan ogretmen HESAPLARI ve rolleri kimlik.kullanici icinde KALIR, denetim kayitlari degismez. Alti yeni izin ve rol baglantilari silinir.
-- btree_gist kaldirilir (0013 uygulanmissa once 0013 geri alinmali). Canlida calistirmayin; once yedek.
DROP TABLE ders.ogretmen_brans;
DROP TABLE ders.kurs;
DROP TABLE ders.brans;
DROP TABLE kisi.ogretmen_profili;
DROP SCHEMA ders;
DROP FUNCTION sistem.aktor_id();

-- rol_izin satirlari ON DELETE CASCADE ile gider.
DELETE FROM kimlik.izin WHERE kod IN ('kurs.duzenle', 'ogretmen.duzenle', 'yoklama.duzenle', 'randevu.istisna', 'oturum.kendi.yapamadi', 'ogretmen.kendi.baglanti');

DROP EXTENSION IF EXISTS btree_gist;
