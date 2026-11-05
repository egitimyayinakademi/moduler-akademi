-- 0001_kimlik (up)
-- VERI ETKISI: Yeni sema `kimlik` ve tablolar olusturulur; mevcut veriye dokunmaz.
-- Tohum veri: 8 rol (PLAN 3) ve izin tanimlari eklenir. rol-izin eslemesi (matris) burada YOK;
-- yonetimden/uygulamadan ayarlanir. Geri alma (down) bu semadaki TUM veriyi siler.
-- Kimlik uretimi: uuid v7 PostgreSQL 18'de uuidv7() ile gelir; surum sabitlenmedigi (17/18 acik) ve
-- PGlite'ta olmadigi icin gen_random_uuid() (v4, PG13+ yerlesik) kullanildi. v7'ye gecis sutun
-- varsayilanini degistiren kucuk bir migrasyondur (veri tasimaz).
-- TCKN/VKN hicbir tabloda tutulmaz (karar 03/A-12).

CREATE SCHEMA kimlik;

CREATE TABLE kimlik.kullanici (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eposta         text,
  telefon        text,
  parola_hash    text,
  ad             text NOT NULL,
  soyad          text NOT NULL,
  durum          text NOT NULL DEFAULT 'aktif'
                 CHECK (durum IN ('davet_bekliyor','aktif','pasif','kilitli')),
  son_giris_at   timestamptz,
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  guncelleme_at  timestamptz NOT NULL DEFAULT now(),
  silindi_at     timestamptz,
  CONSTRAINT kullanici_eposta_bicim CHECK (eposta IS NULL OR (eposta = btrim(eposta) AND position('@' IN eposta) > 1))
);
-- E-posta buyuk/kucuk harf duyarsiz tekil. citext KULLANILMADI (I/İ hatasi gizli kalir);
-- uygulama ayrica NFC + kucuk harf normalize eder, bu indeks ikinci kilittir.
CREATE UNIQUE INDEX kullanici_eposta_uq ON kimlik.kullanici (lower(eposta));

-- Hesap turu 4 (yonetici/ogretmen/ogrenci/veli); personel rolleri yonetici alt sablonu (karar 03/A-5).
CREATE TABLE kimlik.rol (
  kod         text PRIMARY KEY,
  ad          text NOT NULL,
  hesap_turu  text NOT NULL CHECK (hesap_turu IN ('yonetici','ogretmen','ogrenci','veli')),
  personel    boolean NOT NULL DEFAULT false
);

CREATE TABLE kimlik.izin (
  kod       text PRIMARY KEY,
  aciklama  text NOT NULL
);

CREATE TABLE kimlik.rol_izin (
  rol_kod   text NOT NULL REFERENCES kimlik.rol (kod) ON DELETE CASCADE,
  izin_kod  text NOT NULL REFERENCES kimlik.izin (kod) ON DELETE CASCADE,
  PRIMARY KEY (rol_kod, izin_kod)
);

-- Cokludan coka: tek hesap birden fazla role sahip olabilir.
CREATE TABLE kimlik.kullanici_rol (
  kullanici_id uuid NOT NULL REFERENCES kimlik.kullanici (id),
  rol_kod      text NOT NULL REFERENCES kimlik.rol (kod),
  veren_id     uuid REFERENCES kimlik.kullanici (id),
  verildi_at   timestamptz NOT NULL DEFAULT now(),
  bitis_at     timestamptz,
  PRIMARY KEY (kullanici_id, rol_kod)
);
CREATE INDEX kullanici_rol_rol_idx ON kimlik.kullanici_rol (rol_kod);

INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES
  ('super_yonetici', 'Süper yönetici', 'yonetici', true),
  ('yonetici',       'Yönetici',       'yonetici', true),
  ('finans',         'Finans',         'yonetici', true),
  ('planlama',       'Planlama',       'yonetici', true),
  ('destek',         'Destek',         'yonetici', true),
  ('ogretmen',       'Öğretmen',       'ogretmen', false),
  ('ogrenci',        'Öğrenci',        'ogrenci',  false),
  ('veli',           'Veli',           'veli',     false);

INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('kullanici.yonet',   'Kullanıcı ve rol yönetimi'),
  ('ogrenci.oku',       'Öğrenci profilini görme'),
  ('ogrenci.yaz',       'Öğrenci profili oluşturma ve düzenleme'),
  ('veli.baglanti',     'Veli-öğrenci bağlantısı ekleme ve kapatma'),
  ('paket.oku',         'Paket ve hak bakiyesini görme'),
  ('paket.yaz',         'Paket tanımı ve satış'),
  ('hak.duzelt',        'Hak defterine düzeltme talep etme'),
  ('hak.duzeltme_onay', 'Hak düzeltmesini onaylama (talep eden olamaz)'),
  ('iade.talep',        'İade talep etme'),
  ('iade.onay',         'İadeyi onaylama (talep eden olamaz)'),
  ('denetim.oku',       'Denetim kaydını okuma');
