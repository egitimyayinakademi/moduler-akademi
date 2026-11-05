-- 0002_kisi (up)
-- VERI ETKISI: Yeni sema `kisi` ve tablolar; mevcut veriye dokunmaz. Bagimlilik: 0001_kimlik.
-- Dogum tarihi (date) ZORUNLU (kullanici onayi 04/1): yas sinifi (13/18) sunucuda kisi.yas_sinifi() ile hesaplanir,
-- kolon olarak tutulmaz. Ogretmen/destek arayuzde yalniz yas sinifini gosterir (uygulama kurali).
-- TCKN/VKN YOK. 13 yas alti girissiz profil: ogrenci_profili.kullanici_id bos olabilir.
-- Ogrenciye en fazla 2 AKTIF veli (bitis_at IS NULL) tetikleyici ile korunur; ogrenci satiri kilitlenerek
-- es zamanli eklemeler siraya girer. 18. yasta baglanti otomatik kapanmaz (yonetim onayli is, sonraki faz).
-- Geri alma (down) ogrenci/veli kayitlarini siler.

CREATE SCHEMA kisi;

CREATE TABLE kisi.ogrenci_profili (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id   uuid UNIQUE REFERENCES kimlik.kullanici (id),
  ad             text NOT NULL,
  soyad          text NOT NULL,
  dogum_tarihi   date NOT NULL CHECK (dogum_tarihi >= DATE '1900-01-01'),
  hesap_durumu   text NOT NULL DEFAULT 'aktif'
                 CHECK (hesap_durumu IN ('aktif','pasif','girissiz','arsiv')),
  brans_tercihi  text,
  not_metni      text,
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  guncelleme_at  timestamptz NOT NULL DEFAULT now(),
  silindi_at     timestamptz
);

CREATE FUNCTION kisi.yas_sinifi(dogum date, referans date DEFAULT current_date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN date_part('year', age(referans, dogum)) < 13 THEN 'yas_13_alti'
    WHEN date_part('year', age(referans, dogum)) < 18 THEN 'yas_13_17'
    ELSE 'yas_18_ustu'
  END
$$;

CREATE TABLE kisi.veli (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id  uuid NOT NULL UNIQUE REFERENCES kimlik.kullanici (id),
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  silindi_at    timestamptz
);

CREATE TABLE kisi.veli_ogrenci (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veli_id          uuid NOT NULL REFERENCES kisi.veli (id),
  ogrenci_id       uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  iliski_turu      text NOT NULL DEFAULT 'veli' CHECK (iliski_turu IN ('anne','baba','vasi','veli')),
  birincil         boolean NOT NULL DEFAULT true,
  gerekce          text,
  odeme_yetkisi    boolean NOT NULL DEFAULT true,
  randevu_yetkisi  boolean NOT NULL DEFAULT true,
  ekleyen_id       uuid REFERENCES kimlik.kullanici (id),
  eklenme_at       timestamptz NOT NULL DEFAULT now(),
  bitis_at         timestamptz,
  -- ikinci (birincil olmayan) veli icin gerekce zorunlu
  CONSTRAINT veli_ogrenci_ikinci_gerekce CHECK (birincil OR (gerekce IS NOT NULL AND btrim(gerekce) <> ''))
);
-- ayni veli ayni ogrenciye ayni anda iki aktif baglanti kuramaz
CREATE UNIQUE INDEX veli_ogrenci_aktif_uq ON kisi.veli_ogrenci (veli_id, ogrenci_id) WHERE bitis_at IS NULL;
-- ogrenci basina tek aktif birincil veli
CREATE UNIQUE INDEX veli_ogrenci_birincil_uq ON kisi.veli_ogrenci (ogrenci_id) WHERE bitis_at IS NULL AND birincil;
CREATE INDEX veli_ogrenci_ogrenci_idx ON kisi.veli_ogrenci (ogrenci_id) WHERE bitis_at IS NULL;

CREATE FUNCTION kisi.veli_ogrenci_en_fazla_iki() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE aktif_sayi integer;
BEGIN
  IF NEW.bitis_at IS NOT NULL THEN
    RETURN NEW;  -- kapali baglanti sayilmaz
  END IF;
  -- es zamanli eklemeleri seri hale getir
  PERFORM 1 FROM kisi.ogrenci_profili WHERE id = NEW.ogrenci_id FOR UPDATE;
  SELECT count(*) INTO aktif_sayi
    FROM kisi.veli_ogrenci
   WHERE ogrenci_id = NEW.ogrenci_id AND bitis_at IS NULL AND id IS DISTINCT FROM NEW.id;
  IF aktif_sayi >= 2 THEN
    RAISE EXCEPTION 'Ogrenciye en fazla 2 aktif veli baglanabilir (ogrenci_id=%)', NEW.ogrenci_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER veli_ogrenci_en_fazla_iki
  BEFORE INSERT OR UPDATE ON kisi.veli_ogrenci
  FOR EACH ROW EXECUTE FUNCTION kisi.veli_ogrenci_en_fazla_iki();
