-- 0007_oturum (down)
-- VERI ETKISI: Tum oturumlar (herkes cikis yapmis olur), dogrulama kodlari ve giris sinir sayaclari SILINIR.
-- kimlik.rol_izin TAMAMEN bosalir (0007 oncesi tohum yoktu); izin katalogu 0001 kodlarina doner. Canlida yetkiler
-- kapanir: yalniz bakim penceresinde. kimlik.kullanici.parola_hash ve kullanici kayitlarina dokunulmaz.
-- birim_deger_kurus ifadesi eski haline doner (hesaplanan degerler ayni kalir).
ALTER TABLE paket.ogrenci_paketi
  ALTER COLUMN birim_deger_kurus SET EXPRESSION AS (net_tutar_kurus / ders_sayisi_anlik);

DELETE FROM kimlik.rol_izin;
DELETE FROM kimlik.izin WHERE kod NOT IN ('hak.duzelt', 'iade.talep', 'veli.baglanti', 'denetim.oku');
INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('kullanici.yonet',   'Kullanıcı ve rol yönetimi'),
  ('ogrenci.oku',       'Öğrenci profilini görme'),
  ('ogrenci.yaz',       'Öğrenci profili oluşturma ve düzenleme'),
  ('paket.oku',         'Paket ve hak bakiyesini görme'),
  ('paket.yaz',         'Paket tanımı ve satış'),
  ('hak.duzeltme_onay', 'Hak düzeltmesini onaylama (talep eden olamaz)'),
  ('iade.onay',         'İadeyi onaylama (talep eden olamaz)');

DROP VIEW kimlik.kullanici_yetki;
DROP TABLE kimlik.giris_siniri;
DROP TABLE kimlik.dogrulama_kodu;
DROP TABLE kimlik.oturum;
