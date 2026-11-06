-- 0009_ayar_ice_aktarim (up)
-- VERI ETKISI: Yeni tablolar sistem.ayar (PLAN varsayilanlariyla 6 satir tohum) ve sistem.ice_aktarim_kaydi (bos).
-- sistem.denetim_kaydi uzerine iki okuma dizini: satirlara dokunmaz, olusturma sirasinda tablo kisa sure yazmaya kapanir.
-- Rol-izin degismez: ayar.goruntule, ayar.duzenle, ogrenci.duzenle 0007'de PLAN 3 matrisine gore bagli; denetim.oku HALA BAGSIZ (B-01).
-- KVKK: ice_aktarim_kaydi kisi verisi TUTMAZ; yalniz sayilar ve dosyanin SHA-256 ozeti. Satir verisi hicbir tabloya yazilmaz.
-- Bagimlilik: 0001, 0003. Yetkiler db/grants/akademi_app.sql icinde (bu migrasyondan sonra yeniden calistirilmali).

-- Kapsam simdilik yalniz 'genel' (PLAN 5: ders/paket bazli sonra); PK kapsami icerir, genisleme CHECK degisikligiyle baslar.
-- Tur ve aralik dogrulamasi @akademi/shared AYAR_TANIMLARI'nda. "Min kontrol > ucretsiz iptal" [KARAR] kurali uygulamada,
-- tum satirlar FOR UPDATE ile kilitlenerek denetlenir (iki anahtarin paralel degisimi kurali delemez).
CREATE TABLE sistem.ayar (
  kapsam          text NOT NULL DEFAULT 'genel' CHECK (kapsam = 'genel'),
  anahtar         text NOT NULL CHECK (anahtar ~ '^[a-z][a-z0-9_.]*$'),
  deger           jsonb NOT NULL CHECK (jsonb_typeof(deger) IN ('number', 'array')),
  birim           text NOT NULL CHECK (birim IN ('saat', 'gun')),
  surum           integer NOT NULL DEFAULT 1 CHECK (surum >= 1),
  guncelleyen_id  uuid REFERENCES kimlik.kullanici (id),   -- tohumda NULL
  guncelleme_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kapsam, anahtar)
);

INSERT INTO sistem.ayar (anahtar, deger, birim) VALUES
  ('iptal.ucretsiz_sure_saat',    '6',       'saat'),
  ('telafi.gecerlilik_gun',       '60',      'gun'),
  ('min_katilimci.kontrol_saat',  '24',      'saat'),
  ('katilim.girme_sure_saat',     '24',      'saat'),
  ('hak.bitis_bildirim_gun',      '[7, 1]',  'gun'),
  ('hatirlatma.saat',             '[24, 1]', 'saat');

-- Yalniz on izleme (Faz 0). Gercek aktarim Faz 2'de asama kumesini genisletir.
CREATE TABLE sistem.ice_aktarim_kaydi (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tur           text NOT NULL CHECK (tur IN ('ogrenci')),
  asama         text NOT NULL CHECK (asama IN ('on_izleme')),
  dosya_ozet    text NOT NULL CHECK (dosya_ozet ~ '^[0-9a-f]{64}$'),   -- SHA-256
  dosya_bayt    integer NOT NULL CHECK (dosya_bayt >= 0),
  toplam        integer NOT NULL CHECK (toplam >= 0),
  gecerli       integer NOT NULL CHECK (gecerli >= 0),
  hatali        integer NOT NULL CHECK (hatali >= 0),
  olusturan_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ice_aktarim_sayilar CHECK (toplam = gecerli + hatali)
);
CREATE INDEX ice_aktarim_kaydi_olusturan_idx ON sistem.ice_aktarim_kaydi (olusturan_id, olusma_at);

-- GET /denetim suzgecleri (imlec id uzerinde, azalan).
CREATE INDEX denetim_kaydi_zaman_idx ON sistem.denetim_kaydi (zaman);
CREATE INDEX denetim_kaydi_eylem_idx ON sistem.denetim_kaydi (eylem, id);
