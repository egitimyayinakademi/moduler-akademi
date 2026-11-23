-- Canlı 0015 durumuna benzer SENTETİK veri (gerçek kişi verisi yok). Süper kullanıcı bağlantısıyla uygulanır.
-- Uç durumlar 0016-0020'nin dokunduğu yerleri zorlar: telefon biçimleri/yabancı ülke kodu, davet_bekliyor, pasif telefonsuz (0011), sayaç satırları.
INSERT INTO kimlik.kullanici (id, eposta, telefon, parola_hash, ad, soyad, durum) VALUES
  ('00000000-0000-4000-8000-000000000001', 'sahip@ornek.test',   '0555 111 22 33',   'x', 'Sahip', 'Yonetici', 'aktif'),
  ('00000000-0000-4000-8000-000000000002', 'ogretmen@ornek.test','+90 555 222 33 44','x', 'Ogr',   'Etmen',    'aktif'),
  ('00000000-0000-4000-8000-000000000003', 'yabanci@ornek.test', '+44 7700 900123',  'x', 'Yaban', 'Ci',       'aktif'),
  ('00000000-0000-4000-8000-000000000004', 'davet@ornek.test',   '5553334455',       NULL,'Dav',   'Et',       'davet_bekliyor'),
  ('00000000-0000-4000-8000-000000000005', 'pasif@ornek.test',   NULL,               'x', 'Pasif', 'Kisi',     'pasif'),
  ('00000000-0000-4000-8000-000000000006', 'ogrenci@ornek.test', '905554445566',     'x', 'Ogr',   'Enci',     'aktif');
INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES
  ('00000000-0000-4000-8000-000000000001', 'super_yonetici'),
  ('00000000-0000-4000-8000-000000000002', 'ogretmen'),
  ('00000000-0000-4000-8000-000000000003', 'ogretmen'),
  ('00000000-0000-4000-8000-000000000006', 'ogrenci');
INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at) VALUES
  ('00000000-0000-4000-8000-000000000001', repeat('a', 64), 'web', now() + interval '1 day');
INSERT INTO kimlik.dogrulama_kodu (kullanici_id, amac, bilet_ozet, kod_ozet, bitis_at) VALUES
  ('00000000-0000-4000-8000-000000000001', 'giris', repeat('b', 64), repeat('c', 64), now() + interval '5 minutes');
INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES
  ('giris_ip', repeat('d', 64), 3, now() + interval '10 minutes');
