-- 0017_ogrenci_kvkk (down)
-- VERI ETKISI: KVKK onay tarihleri silinir.
ALTER TABLE kisi.ogrenci_profili DROP CONSTRAINT ogrenci_profili_kvkk_tarih;
ALTER TABLE kisi.ogrenci_profili DROP COLUMN kvkk_onay_at;
