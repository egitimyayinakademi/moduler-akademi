-- 0013_ders_oturumu (up)
-- Faz 1 P4. Kaynak: ekip/faz1/02_veri_modeli.md bolum 1, 2, 3, 7, 10, 12, 13; 01_gereksinim G-04..G-08 ve bolum 4; lider kararlari L-3, L-8, L-22; ekip/kararlar/11_faz1_cekirdek.md bolum 3.
-- KAPSAM: yalniz ders.ders_serisi ve ders.ders_oturumu + ogretmen cakisma EXCLUDE + yetkinlik tetikleyicisi (G-04). Randevu, ogrenci cakismasi, kontenjan tetikleyicisi,
-- yoklama, hak defteri bagi ve RLS bu migrasyonda YOK (P5/P7/P10; 02/13'teki 0013 adi "randevu_yoklama" artik sonraki pakettir).
-- VERI ETKISI: yalniz yeni, bos iki tablo ve iki islev. Mevcut satir, kisit veya yetki degismez. btree_gist 0012'de kuruldu.
-- Down (0013.down) tum ders ve seri satirlarini siler; canlida asla, once yedek.
-- KVKK: Ders satiri kisi verisi tasimaz (ogrenci randevuda). ozel_link (derse ozel oda baglantisi) erisim bilgisidir: denetim, gunluk ve idempotency yanitina yazilmaz (04/24).
-- SAAT DILIMI (02/10): anlar timestamptz, veritabani UTC; "bugun" sorgusu baslangic_at::date ile YAPILMAZ, [00:00 TR, ertesi 00:00 TR) araligi ile yapilir.
--   yerel_saat (seri) duvar saati time'dir; Europe/Istanbul -> timestamptz cevirisi uygulamada, +03 sabit kodlanmaz.
-- Bagimlilik: 0001, 0002, 0012. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- Seri (G-06, 02/7): satirlar bastan yazilir, sanal tekrar yok. Oturum seri_id'yi koken izi olarak tutar. ---------------
CREATE TABLE ders.ders_serisi (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kurs_id       uuid NOT NULL REFERENCES ders.kurs (id),
  ogretmen_id   uuid NOT NULL REFERENCES kisi.ogretmen_profili (id),
  hafta_sayisi  smallint NOT NULL,
  yerel_saat    time NOT NULL,
  sure_dk       smallint NOT NULL,
  olusturan_id  uuid REFERENCES kimlik.kullanici (id),
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seri_hafta_sayisi CHECK (hafta_sayisi BETWEEN 2 AND 16),
  CONSTRAINT seri_sure CHECK (sure_dk IN (45,60,90))
);
CREATE INDEX ders_serisi_kurs_idx ON ders.ders_serisi (kurs_id);
CREATE INDEX ders_serisi_ogretmen_idx ON ders.ders_serisi (ogretmen_id);

-- Ders oturumu (G-04..G-08). Durum dort saklanir (01/4); Kontenjan doldu, Kesinlesti, Devam ediyor turetilir. Satir silinmez, iptal edilir. --
CREATE TABLE ders.ders_oturumu (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kurs_id                 uuid NOT NULL REFERENCES ders.kurs (id),
  ogretmen_id             uuid NOT NULL REFERENCES kisi.ogretmen_profili (id),
  seri_id                 uuid REFERENCES ders.ders_serisi (id),
  seri_sira               smallint,
  seriden_ayrildi_at      timestamptz,
  baslangic_at            timestamptz NOT NULL,
  sure_dk                 smallint NOT NULL,
  bitis_at                timestamptz NOT NULL,
  -- [baslangic, bitis): 10-11 ve 11-12 cakismaz. Uretilmis kolon, istemci yazamaz; EXCLUDE ve saat dilimi sorgulari bunu kullanir.
  zaman_araligi           tstzrange GENERATED ALWAYS AS (tstzrange(baslangic_at, bitis_at, '[)')) STORED,
  tur                     text NOT NULL,
  min_kontenjan           smallint NOT NULL,
  max_kontenjan           smallint NOT NULL,
  rezervasyon_kapanis_at  timestamptz NOT NULL,
  durum                   text NOT NULL DEFAULT 'taslak',
  yayinlanma_at           timestamptz,
  plan_degisti_at         timestamptz,
  tamamlanma_at           timestamptz,
  iptal_kaynak            text,
  iptal_gerekce           text,
  link_modu               text NOT NULL DEFAULT 'ogretmen_sabit',
  ozel_link               text,
  surum                   integer NOT NULL DEFAULT 1,
  randevu_surum           bigint NOT NULL DEFAULT 0,
  olusturan_id            uuid REFERENCES kimlik.kullanici (id),
  olusma_at               timestamptz NOT NULL DEFAULT now(),
  guncelleme_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oturum_seri_sira_uq UNIQUE (seri_id, seri_sira),
  CONSTRAINT oturum_seri_birlikte CHECK ((seri_id IS NULL) = (seri_sira IS NULL) AND (seriden_ayrildi_at IS NULL OR seri_id IS NOT NULL)),
  CONSTRAINT oturum_sure CHECK (sure_dk IN (45,60,90)),
  CONSTRAINT oturum_bitis CHECK (bitis_at - baslangic_at = make_interval(mins => sure_dk)),
  CONSTRAINT oturum_tur CHECK (tur IN ('bireysel','grup')),
  CONSTRAINT oturum_kontenjan CHECK (min_kontenjan >= 1 AND max_kontenjan >= min_kontenjan AND (tur = 'grup' OR (min_kontenjan = 1 AND max_kontenjan = 1))),
  CONSTRAINT oturum_kapanis CHECK (rezervasyon_kapanis_at <= baslangic_at),
  CONSTRAINT oturum_durum CHECK (durum IN ('taslak','yayinda','tamamlandi','iptal')),
  CONSTRAINT oturum_durum_alanlari CHECK (
    (durum <> 'yayinda'    OR yayinlanma_at IS NOT NULL)
    AND (durum <> 'tamamlandi' OR tamamlanma_at IS NOT NULL)
    AND (durum <> 'iptal'      OR (iptal_kaynak IS NOT NULL AND iptal_gerekce IS NOT NULL AND length(btrim(iptal_gerekce)) > 0))
  ),
  CONSTRAINT oturum_link_modu CHECK (link_modu IN ('ogretmen_sabit','derse_ozel')),
  CONSTRAINT oturum_link CHECK (link_modu <> 'derse_ozel' OR ozel_link IS NOT NULL),
  CONSTRAINT oturum_ozel_link_bicim CHECK (ozel_link IS NULL OR (ozel_link ~ '^https://' AND length(ozel_link) <= 500)),
  CONSTRAINT oturum_surum CHECK (surum >= 1 AND randevu_surum >= 0),
  -- G-05: ogretmen cakismasi veritabani duzeyinde asilamaz. Taslak ogretmeni tutar, iptal tutmaz. Sorgularda ayni WHERE kosulu yazilmali (indeks kullanimi).
  CONSTRAINT oturum_ogretmen_cakisma EXCLUDE USING gist (ogretmen_id WITH =, zaman_araligi WITH &&) WHERE (durum <> 'iptal')
);
CREATE INDEX ders_oturumu_baslangic_idx ON ders.ders_oturumu (baslangic_at);
CREATE INDEX ders_oturumu_kurs_idx ON ders.ders_oturumu (kurs_id, baslangic_at);
CREATE INDEX ders_oturumu_durum_idx ON ders.ders_oturumu (durum, baslangic_at) WHERE durum IN ('taslak','yayinda');

-- G-04: ogretmen dersin bransinda aktif yetkinlige sahip olmali. Yalniz ekleme ve ogretmen/kurs degisiminde calisir;
-- sonradan kapanan yetkinlik gecmis/gelecek dersi bozmaz (o durum yonetim uyarisidir, servis katmaninda). Iptal edilen satir denetlenmez.
-- SECURITY INVOKER: akademi_app ders.kurs ve ders.ogretmen_brans'i okuyabilir; DEFINER gerekmez. search_path sabit.
CREATE FUNCTION ders.oturum_yetkinlik_denetle() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.durum = 'iptal' THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM ders.kurs k
    JOIN ders.ogretmen_brans ob ON ob.brans_id = k.brans_id
    WHERE k.id = NEW.kurs_id AND ob.ogretmen_id = NEW.ogretmen_id AND ob.bitis_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ogretmen bu kursun bransinda yetkin degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'oturum_yetkinlik';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER oturum_yetkinlik_denetle
  BEFORE INSERT OR UPDATE OF ogretmen_id, kurs_id, durum ON ders.ders_oturumu
  FOR EACH ROW EXECUTE FUNCTION ders.oturum_yetkinlik_denetle();
