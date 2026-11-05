-- 0004_paket (up)
-- VERI ETKISI: Yeni sema `paket`; tablolar, bakiye gorunumu, tetikleyiciler. Mevcut veriye dokunmaz.
-- Bagimliliklar: 0002_kisi (ogrenci_profili), 0003_sistem (yalniz_ekleme_koru).
-- Tutarlar bigint KURUS (float yok). Hak defteri YALNIZ-EKLEME: UPDATE/DELETE/TRUNCATE tetikleyici ile engellenir;
-- duzeltme ters satirla yapilir. Bakiye satirlardan hesaplanir (paket.hak_bakiye gorunumu), saklanmaz.
-- Tur kumesi CHECK ile kilitli: yeni tur eklemek bilincli migrasyon ister (karar 03/A-2).
-- randevu_id / odeme_id / iptal_id simdilik FK'siz uuid: ilgili tablolar Faz 1-2'de gelir, FK o migrasyonlarda eklenir.
-- Geri alma (down) paket, satin alinan paket ve TUM hak hareketlerini siler (canlida asla).

CREATE SCHEMA paket;

CREATE TABLE paket.paket_tanimi (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kod             text NOT NULL UNIQUE,
  ad              text NOT NULL,
  tur             text NOT NULL CHECK (tur IN ('bireysel','grup')),
  ders_sayisi     integer NOT NULL CHECK (ders_sayisi > 0),
  gecerlilik_gun  integer NOT NULL CHECK (gecerlilik_gun > 0),
  fiyat_kurus     bigint  NOT NULL CHECK (fiyat_kurus >= 0),
  para_birimi     text    NOT NULL DEFAULT 'TRY' CHECK (para_birimi = 'TRY'),
  kapsam          jsonb   NOT NULL DEFAULT '{}'::jsonb,
  aktif           boolean NOT NULL DEFAULT true,
  olusma_at       timestamptz NOT NULL DEFAULT now()
);

-- Satin alimda tanimdan degerler KOPYALANIR: sonraki fiyat degisikligi gecmisi etkilemez.
-- birim_deger = odenen net tutar / ders sayisi (tam bolme); yuvarlama farki SON iadeye eklenir (karar 03/A-3).
CREATE TABLE paket.ogrenci_paketi (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ogrenci_id          uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  paket_tanimi_id     uuid NOT NULL REFERENCES paket.paket_tanimi (id),
  ders_sayisi_anlik   integer NOT NULL CHECK (ders_sayisi_anlik > 0),
  net_tutar_kurus     bigint  NOT NULL CHECK (net_tutar_kurus >= 0),
  birim_deger_kurus   bigint  GENERATED ALWAYS AS (net_tutar_kurus / ders_sayisi_anlik) STORED,
  para_birimi         text    NOT NULL DEFAULT 'TRY' CHECK (para_birimi = 'TRY'),
  baslangic_at        timestamptz NOT NULL,
  bitis_at            timestamptz NOT NULL,
  durum               text NOT NULL DEFAULT 'aktif'
                      CHECK (durum IN ('beklemede','aktif','bitti','suresi_doldu','iptal')),
  olusma_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ogrenci_paketi_tarih CHECK (bitis_at > baslangic_at)
);
CREATE INDEX ogrenci_paketi_ogrenci_idx ON paket.ogrenci_paketi (ogrenci_id, bitis_at);

CREATE TABLE paket.hak_defteri (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ogrenci_paketi_id  uuid NOT NULL REFERENCES paket.ogrenci_paketi (id),
  tur                text NOT NULL CHECK (tur IN (
                       'verildi','kullanildi','iade','telafi','aktarim_cikis','aktarim_giris',
                       'fark','duzeltme','acilis','sure_sonu')),
  adet               integer NOT NULL CHECK (adet <> 0),   -- isaretli: (+) hak ekler, (-) hak dusurur
  tutar_kurus        bigint,                               -- varsa para etkisi (kurus)
  neden              text,
  randevu_id         uuid,
  odeme_id           uuid,
  iptal_id           uuid,
  gecerlilik_bitis   timestamptz,
  olusturan_id       uuid,
  olusma_at          timestamptz NOT NULL DEFAULT now(),
  idem_anahtari      text UNIQUE,
  -- yon kurallari: artiran turler (+), azaltan turler (-), fark/duzeltme serbest
  CONSTRAINT hak_defteri_yon CHECK (
    (tur IN ('verildi','iade','telafi','aktarim_giris','acilis') AND adet > 0) OR
    (tur IN ('kullanildi','aktarim_cikis','sure_sonu')           AND adet < 0) OR
    (tur IN ('fark','duzeltme'))
  ),
  -- elle/istisna hareketlerde neden zorunlu
  CONSTRAINT hak_defteri_neden CHECK (
    tur NOT IN ('telafi','fark','duzeltme','acilis') OR (neden IS NOT NULL AND btrim(neden) <> '')
  ),
  CONSTRAINT hak_defteri_kullanildi_randevu CHECK (tur <> 'kullanildi' OR randevu_id IS NOT NULL)
);
CREATE INDEX hak_defteri_paket_idx ON paket.hak_defteri (ogrenci_paketi_id, olusma_at);
-- Bir hak iki randevuda harcanmaz; ayni iptal ayni turde iki kez islenmez (PLAN 14)
CREATE UNIQUE INDEX hak_defteri_randevu_kullanim_uq ON paket.hak_defteri (randevu_id) WHERE tur = 'kullanildi';
CREATE UNIQUE INDEX hak_defteri_iptal_tur_uq ON paket.hak_defteri (iptal_id, tur) WHERE iptal_id IS NOT NULL;

CREATE TRIGGER hak_defteri_degistirilemez
  BEFORE UPDATE OR DELETE ON paket.hak_defteri
  FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER hak_defteri_bosaltilamaz
  BEFORE TRUNCATE ON paket.hak_defteri
  FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();

-- Bakiye hicbir zaman negatife dusemez. Paket satiri kilitlenir: es zamanli iki dusum siraya girer.
CREATE FUNCTION paket.hak_bakiye_negatif_olmasin() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mevcut bigint;
BEGIN
  PERFORM 1 FROM paket.ogrenci_paketi WHERE id = NEW.ogrenci_paketi_id FOR UPDATE;
  SELECT COALESCE(sum(adet), 0) INTO mevcut FROM paket.hak_defteri WHERE ogrenci_paketi_id = NEW.ogrenci_paketi_id;
  IF mevcut + NEW.adet < 0 THEN
    RAISE EXCEPTION 'Hak bakiyesi negatif olamaz (paket=%, mevcut=%, hareket=%)',
      NEW.ogrenci_paketi_id, mevcut, NEW.adet USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER hak_defteri_bakiye_kontrol
  BEFORE INSERT ON paket.hak_defteri
  FOR EACH ROW EXECUTE FUNCTION paket.hak_bakiye_negatif_olmasin();

CREATE VIEW paket.hak_bakiye AS
SELECT
  p.id                                                  AS ogrenci_paketi_id,
  p.ogrenci_id,
  COALESCE(sum(h.adet), 0)                              AS bakiye,
  COALESCE(sum(h.adet) FILTER (WHERE h.adet > 0), 0)    AS toplam_eklenen,
  COALESCE(-sum(h.adet) FILTER (WHERE h.adet < 0), 0)   AS toplam_dusen
FROM paket.ogrenci_paketi p
LEFT JOIN paket.hak_defteri h ON h.ogrenci_paketi_id = p.id
GROUP BY p.id, p.ogrenci_id;
