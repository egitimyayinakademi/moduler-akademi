-- 0012_ders_temel (up)
-- Faz 1 P2. Kaynak: ekip/faz1/02_veri_modeli.md bolum 1, 2, 12; lider kararlari L-1, L-3, L-22; kullanici kararlari 04/21, 04/24, 04/26.
-- 02/13 tablosundaki 0012'den DARDIR: seri ve ders oturumu sonraki pakete (P4) kalir, ayrinti ekip/kararlar/11_faz1_cekirdek.md.
-- VERI ETKISI:
--  (1) Yeni uzanti btree_gist (trusted, sahip yeterli, super kullanici gerekmez). Bu migrasyonda kullanilmaz: 0013 EXCLUDE kisitlari icin simdiden kurulur.
--      Hicbir tablo yeniden yazilmaz. VPS'te once pg_available_extensions denetlenir (devops).
--  (2) Yeni sema ders ve bos tablolar: ders.brans, ders.kurs, ders.ogretmen_brans, kisi.ogretmen_profili. Mevcut satir degismez.
--      Ogretmen rollu mevcut hesaba profil URETILMEZ: bu hesaplar /ogretmenler listesinde gorunmez, yeniden eklenir.
--  (3) Izin katalogu: kurs.duzenle, ogretmen.duzenle, yoklama.duzenle, randevu.istisna, oturum.kendi.yapamadi, ogretmen.kendi.baglanti eklenir, rollere baglanir
--      (packages/shared/src/yetki.ts ile birebir). Mevcut rol_izin satiri silinmez. ETKI: Planlama kurs ve ogretmen yazabilir; ilgili uclar kod tarafinda.
--  (4) sistem.aktor_id() yardimcisi: RLS politikalari (0015) icin. Bos metin NULL olur, 22P02 vermez. Satir etkisi yok.
-- KVKK: Ogretmen profilinde sabit oda baglantisi kisisel erisim bilgisidir: denetim ve gunluge yazilmaz (04/24). Saklama suresi [DOGRULA].
-- NOT (01/7): 0002 yorumundaki "18. yasta baglanti otomatik kapanmaz" PLAN 4 ile celisir; uygulanmis migrasyon degistirilmez, veli yetkisi Faz 3'te her istekte yasla hesaplanir.
-- Bagimlilik: 0001, 0002, 0003. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE SCHEMA ders;

-- Aktor -------------------------------------------------------------------------------------------
-- set_config(..., true) islem bitince degeri bos metne dondurur; dogrudan ::uuid 22P02 verirdi. Bu yuzden NULLIF.
CREATE FUNCTION sistem.aktor_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.aktor_id', true), '')::uuid
$$;

-- Ogretmen profili (L-1: kisi semasi) ---------------------------------------------------------------
CREATE TABLE kisi.ogretmen_profili (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  sabit_link    text,
  durum         text NOT NULL DEFAULT 'aktif',
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  silindi_at    timestamptz,
  CONSTRAINT ogretmen_profili_kullanici_uq UNIQUE (kullanici_id),
  -- Alan adi listesi (04/24) uygulamada: Zoom ve Meet degisebilir, veritabani yalniz sema ve uzunluk kilidi tutar.
  CONSTRAINT ogretmen_profili_sabit_link CHECK (sabit_link IS NULL OR (sabit_link ~ '^https://' AND length(sabit_link) <= 500)),
  CONSTRAINT ogretmen_profili_durum CHECK (durum IN ('aktif','pasif'))
);

-- Brans ve kurs (G-01). Satirlar silinmez, aktif = false olur. surum: iyimser kilit. -----------------
CREATE TABLE ders.brans (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ad             text NOT NULL,
  aktif          boolean NOT NULL DEFAULT true,
  surum          integer NOT NULL DEFAULT 1 CHECK (surum >= 1),
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  guncelleme_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brans_ad_bicim CHECK (ad = btrim(ad) AND length(ad) BETWEEN 2 AND 120)
);
CREATE UNIQUE INDEX brans_ad_uq ON ders.brans (lower(ad));

CREATE TABLE ders.kurs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brans_id            uuid NOT NULL REFERENCES ders.brans (id),
  ad                  text NOT NULL,
  varsayilan_tur      text NOT NULL CHECK (varsayilan_tur IN ('bireysel','grup')),
  varsayilan_sure_dk  smallint NOT NULL CHECK (varsayilan_sure_dk IN (45,60,90)),
  varsayilan_min      smallint NOT NULL CHECK (varsayilan_min >= 1),
  varsayilan_max      smallint NOT NULL,
  aktif               boolean NOT NULL DEFAULT true,
  surum               integer NOT NULL DEFAULT 1 CHECK (surum >= 1),
  olusma_at           timestamptz NOT NULL DEFAULT now(),
  guncelleme_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kurs_ad_bicim CHECK (ad = btrim(ad) AND length(ad) BETWEEN 2 AND 120),
  -- ders_oturumu oturum_kontenjan ile ayni kural (02/2).
  CONSTRAINT kurs_kontenjan CHECK (varsayilan_max >= varsayilan_min AND (varsayilan_tur = 'grup' OR (varsayilan_min = 1 AND varsayilan_max = 1)))
);
CREATE UNIQUE INDEX kurs_brans_ad_uq ON ders.kurs (brans_id, lower(ad));

-- Yetkinlik: kullanici_rol kalibi, satir silinmez, bitis_at kapatir. --------------------------------
CREATE TABLE ders.ogretmen_brans (
  ogretmen_id  uuid NOT NULL REFERENCES kisi.ogretmen_profili (id),
  brans_id     uuid NOT NULL REFERENCES ders.brans (id),
  veren_id     uuid REFERENCES kimlik.kullanici (id),
  verildi_at   timestamptz NOT NULL DEFAULT now(),
  bitis_at     timestamptz,
  PRIMARY KEY (ogretmen_id, brans_id)
);
CREATE INDEX ogretmen_brans_brans_idx ON ders.ogretmen_brans (brans_id) WHERE bitis_at IS NULL;

-- Izinler (kararlar 04/21, 04/26, 01/6) -------------------------------------------------------------
INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('kurs.duzenle',            'Branş ve kurs tanımı'),
  ('ogretmen.duzenle',        'Öğretmen hesabı, yetkinlik, sabit oda'),
  ('yoklama.duzenle',         'Yönetim yoklaması ve düzeltme'),
  ('randevu.istisna',         'Süre dışı iptal ve Katılmadı istisnası'),
  ('oturum.kendi.yapamadi',   'Öğretmen: kendi dersini yapamadım bildirimi'),
  ('ogretmen.kendi.baglanti', 'Öğretmen: kendi sabit oda bağlantısı');

INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES
  ('super_yonetici', 'kurs.duzenle'),     ('yonetici', 'kurs.duzenle'),     ('planlama', 'kurs.duzenle'),
  ('super_yonetici', 'ogretmen.duzenle'), ('yonetici', 'ogretmen.duzenle'), ('planlama', 'ogretmen.duzenle'),
  ('super_yonetici', 'yoklama.duzenle'),  ('yonetici', 'yoklama.duzenle'),  ('planlama', 'yoklama.duzenle'),
  ('super_yonetici', 'randevu.istisna'),  ('yonetici', 'randevu.istisna'),
  ('ogretmen', 'oturum.kendi.yapamadi'),  ('ogretmen', 'ogretmen.kendi.baglanti');
