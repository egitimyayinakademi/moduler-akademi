-- 0011_personel_davet_telefon (down)
-- VERI ETKISI: kimlik.personel_davet TUM satirlariyla SILINIR (acik davetler gecersizlesir; davet bekleyen hesap yeni davet alamaz, parolasi yoktur).
-- kimlik.kullanici.surum kaldirilir. 'davet_ip' sayac satirlari SILINIR (en cok 15 dakikalik sayac). Telefon kurallari kaldirilir, telefon degerleri KALIR.
-- Yeni dort izin ve rol baglantilari silinir; denetim.oku ve veli.baglanti katalogda kalir, rol baglantilari silinir (0007 sonrasi durum: kimse okuyamaz).
-- Bu migrasyondan sonra acilan hesaplar ve denetim kayitlari SILINMEZ.
DROP TABLE kimlik.personel_davet;

DELETE FROM kimlik.giris_siniri WHERE kapsam = 'davet_ip';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici'));

DROP TRIGGER kullanici_telefon_silinemez ON kimlik.kullanici;
DROP FUNCTION kimlik.kullanici_telefon_silinemez();
ALTER TABLE kimlik.kullanici DROP CONSTRAINT kullanici_davet_telefon;
ALTER TABLE kimlik.kullanici DROP COLUMN surum;

DELETE FROM kimlik.rol_izin WHERE izin_kod IN ('denetim.oku', 'veli.baglanti');
-- rol_izin satirlari ON DELETE CASCADE ile gider.
DELETE FROM kimlik.izin WHERE kod IN ('ogretmen.goruntule', 'veli.goruntule', 'rapor.ders.goruntule', 'rapor.finans.goruntule');
