-- 0019_rls_ders (down)
-- VERI ETKISI: yok. Politikalar ve yardimci islevler kalkar; akademi_app bu uc tabloda tum satirlari yeniden gorur (yalniz tablo yetkileri kalir).
DROP POLICY iptal_olayi_ekle ON ders.iptal_olayi;
DROP POLICY iptal_olayi_oku ON ders.iptal_olayi;
DROP POLICY yoklama_ekle ON ders.yoklama;
DROP POLICY yoklama_oku ON ders.yoklama;
DROP POLICY randevu_guncelle ON ders.randevu;
DROP POLICY randevu_ekle ON ders.randevu;
DROP POLICY randevu_oku ON ders.randevu;
ALTER TABLE ders.iptal_olayi DISABLE ROW LEVEL SECURITY;
ALTER TABLE ders.yoklama DISABLE ROW LEVEL SECURITY;
ALTER TABLE ders.randevu DISABLE ROW LEVEL SECURITY;
DROP FUNCTION ders.yer_tutan_sayisi(uuid);
DROP FUNCTION ders.rls_iptal_yaz(uuid);
DROP FUNCTION ders.rls_yoklama_yaz(uuid);
DROP FUNCTION ders.rls_randevu_id_oku(uuid);
DROP FUNCTION ders.rls_randevu_yaz(uuid, uuid);
DROP FUNCTION ders.rls_randevu_oku(uuid, uuid);
DROP FUNCTION ders.rls_oturum_ogretmeni(uuid);
DROP FUNCTION ders.rls_veli_baglisi(uuid);
DROP FUNCTION ders.rls_ogrenci_kendisi(uuid);
DROP FUNCTION ders.rls_izinli(text[]);
DROP FUNCTION ders.rls_aktor();
