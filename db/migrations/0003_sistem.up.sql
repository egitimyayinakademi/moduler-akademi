-- 0003_sistem (up)
-- VERI ETKISI: Yeni sema `sistem`, denetim_kaydi tablosu ve ortak "yalniz-ekleme" tetikleyici fonksiyonu.
-- Mevcut veriye dokunmaz. Geri alma denetim kayitlarini SILER (canlida asla; once yedek).
-- denetim_kaydi bilerek yabanci anahtarsizdir: kullanici/nesne anonimlestirilse bile iz kalir.
-- Ikinci kilit (uygulama rolune yalniz INSERT, SELECT yetkisi) rol kurulumunda yapilir; bu migrasyon
-- rol olusturmaz (rol/parola ortama ozeldir, bkz. ekip/raporlar/03_windows_postgres_kurulum.md).

CREATE SCHEMA sistem;

CREATE FUNCTION sistem.yalniz_ekleme_koru() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% tablosu yalniz-ekleme (append-only): % islemi yasak', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END $$;

CREATE TABLE sistem.denetim_kaydi (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zaman       timestamptz NOT NULL DEFAULT now(),
  aktor_id    uuid,
  aktor_rol   text,
  eylem       text NOT NULL,
  nesne_tur   text,
  nesne_id    text,
  once        jsonb,
  sonra       jsonb,
  gerekce     text,
  ip          text,
  cihaz       text,
  istek_id    text
);
CREATE INDEX denetim_kaydi_nesne_idx ON sistem.denetim_kaydi (nesne_tur, nesne_id);
CREATE INDEX denetim_kaydi_aktor_idx ON sistem.denetim_kaydi (aktor_id, zaman);

CREATE TRIGGER denetim_kaydi_degistirilemez
  BEFORE UPDATE OR DELETE ON sistem.denetim_kaydi
  FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER denetim_kaydi_bosaltilamaz
  BEFORE TRUNCATE ON sistem.denetim_kaydi
  FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
