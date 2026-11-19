-- 0014_randevu (up)
-- Faz 1 P5. Kaynak: ekip/faz1/02_veri_modeli.md bolum 2 (randevu), 4, 5, 6, 8, 9, 12, 13; lider kararlari L-2, L-3, L-6, L-7, L-8; kullanici kararlari 04/21, 04/23, 04/29.
-- KAPSAM: ders.randevu, ders.iptal_olayi, ders.yoklama; ogrenci cakismasi (EXCLUDE); son kontenjan korumasi (oturum kilidi + sayim, tetikleyicide);
--   oturum saati degisince randevu araligi esitlenir; hak defteri ile randevu/iptal iliskisi (FK, harcama_no, "bir hak iki randevuda harcanmaz");
--   telafi icin ogrenci_paketi ek kolonlari + TELAFI_* paket tanimlari + paket.kullanilabilir_hak; yoklama zinciri (surum); ders.katilim_gorunumu.
-- YOK: RLS (0015), servis kodu, uygunluk/izin (1B).
-- FINANS ETKISI (rapor ekip/raporlar/11_data_0014.md): hak_defteri'nde SATIR DEGISMEZ, bakiye tetikleyicisi (hak_bakiye_negatif_olmasin) ve hak_bakiye gorunumu DEGISMEZ.
--   Yeni: harcama_no kolonu (tetikleyici atar), randevu_id/iptal_id FK, tek-adet CHECK, iki yeni UNIQUE (eskisi yerine), yeni BEFORE INSERT tetikleyicisi
--   (randevu->paket sirasi), ogrenci_paketi'ne 3 NULL kolon, paket_tanimi'na 2 pasif telafi tanimi.
-- VERI ETKISI: Mevcut satir degismez. Mevcut hak_defteri satirinda randevu_id veya iptal_id doluysa (gercek randevu olmadigi icin) FK dogrulamasi ve CHECK
--   (harcama_no zorunlu) migrasyonu TUMUYLE GERI ALIR; defter yalniz-ekleme oldugu icin temizlenemez. Canlida once tespit sorgusu; akademi_test sifirlanir (L-6).
-- KVKK: randevu ve yoklama 18 yas alti ogrenci davranis verisidir; serbest metin (gerekce) kisi verisi tasiyabilir, listede/gunlukte donmez. RLS 0015.
--   23P01 DETAIL ogrenci kimligi tasir: yanita ve gunluge gecmez, kisit adi koda cevrilir.
-- KILIT SIRASI (L-8, 02/6): ogretmen/ogrenci profili -> oturum -> randevu -> ogrenci_paketi -> ekleme tablolari; birden cok satirda id sirasi.
--   Bu migrasyondaki tetikleyiciler: randevu INSERT: oturum satiri (UPDATE randevu_surum) -> [hak_defteri] randevu satiri -> paket satiri.
--   Kontenjan kilidi yalniz yer tutmayan -> yer tutan gecista alinir (L-8). Eszamanli cakisan iki EXCLUDE eklemesi 40P01 verebilir: veri bozulmaz, servis 3 kez dener.
-- SAAT DILIMI: anlar timestamptz (UTC); "bugun" = [00:00 TR, ertesi 00:00 TR); baslangic_at::date kullanilmaz.
-- Bagimlilik: 0001..0013. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- 1. Randevu -----------------------------------------------------------------------------------------
-- Yer tutan durumlar: onay_bekliyor, onaylandi, tamamlandi, katilmadi. iptal ve telafi_bekliyor yer tutmaz (L-7: telafi_bekliyor son durumdur).
CREATE TABLE ders.randevu (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oturum_id      uuid NOT NULL,
  ogrenci_id     uuid NOT NULL,
  -- oturumun zaman_araligi kopyasi: BEFORE INSERT tetikleyicisi istemci degerini ezer, oturum saati degisince AFTER tetikleyici esitler.
  zaman_araligi  tstzrange NOT NULL,
  durum          text NOT NULL,
  iptal_sonu_at  timestamptz NOT NULL,                       -- G-14: ucretsiz iptal suresinin sonu
  olusturan_id   uuid,
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  guncelleme_at  timestamptz NOT NULL DEFAULT now(),
  iptal_at       timestamptz,
  CONSTRAINT randevu_oturum_fk   FOREIGN KEY (oturum_id)    REFERENCES ders.ders_oturumu (id),
  CONSTRAINT randevu_ogrenci_fk  FOREIGN KEY (ogrenci_id)   REFERENCES kisi.ogrenci_profili (id),
  CONSTRAINT randevu_olusturan_fk FOREIGN KEY (olusturan_id) REFERENCES kimlik.kullanici (id),
  CONSTRAINT randevu_durum CHECK (durum IN ('onay_bekliyor','onaylandi','iptal','tamamlandi','katilmadi','telafi_bekliyor')),
  CONSTRAINT randevu_iptal_at CHECK (durum <> 'iptal' OR iptal_at IS NOT NULL),
  CONSTRAINT randevu_id_oturum_uq UNIQUE (id, oturum_id),     -- iptal_olayi bileskin FK'si icin
  -- Ayni ogrenci ayni anda iki yer tutan randevuda olamaz; ayni ogrenci + ayni ders de buna takilir (ayri tek-aktif UNIQUE yok, 02/3).
  CONSTRAINT randevu_ogrenci_cakisma EXCLUDE USING gist (ogrenci_id WITH =, zaman_araligi WITH &&)
    WHERE (durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi'))
);
CREATE INDEX randevu_oturum_yer_tutan_idx ON ders.randevu (oturum_id) WHERE durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi');
CREATE INDEX randevu_ogrenci_olusma_idx   ON ders.randevu (ogrenci_id, olusma_at DESC);
CREATE INDEX randevu_oturum_idx           ON ders.randevu (oturum_id);

-- Yayinda dersler icin Ders Bul ve yoklamasi eksik listesi (G-22), 02/14
CREATE INDEX ders_oturumu_yayinda_baslangic_idx ON ders.ders_oturumu (baslangic_at) WHERE durum = 'yayinda';
CREATE INDEX ders_oturumu_yayinda_bitis_idx     ON ders.ders_oturumu (bitis_at)     WHERE durum = 'yayinda';

-- Iptal olayi: yalniz ekleme. RANDEVU BASINA bir satir (defterde UNIQUE (iptal_id, tur) var); olay kimligi hak_defteri.iptal_id olur. -------------
CREATE TABLE ders.iptal_olayi (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  randevu_id    uuid NOT NULL,
  oturum_id     uuid NOT NULL,
  olusturan_id  uuid,
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  gerekce       text,
  kaynak        text NOT NULL,
  CONSTRAINT iptal_olayi_randevu_oturum_fk FOREIGN KEY (randevu_id, oturum_id) REFERENCES ders.randevu (id, oturum_id),
  CONSTRAINT iptal_olayi_olusturan_fk FOREIGN KEY (olusturan_id) REFERENCES kimlik.kullanici (id),
  CONSTRAINT iptal_olayi_kaynak CHECK (kaynak IN ('ogrenci','yonetim','istisna','akademi','ogretmen_yapamadi','plan_itirazi','min_katilimci')),
  CONSTRAINT iptal_olayi_gerekce CHECK (kaynak IN ('ogrenci','yonetim') OR (gerekce IS NOT NULL AND length(btrim(gerekce)) > 0))
);
CREATE INDEX iptal_olayi_randevu_idx ON ders.iptal_olayi (randevu_id);
CREATE INDEX iptal_olayi_oturum_idx  ON ders.iptal_olayi (oturum_id);
CREATE TRIGGER iptal_olayi_degistirilemez BEFORE UPDATE OR DELETE ON ders.iptal_olayi FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER iptal_olayi_bosaltilamaz   BEFORE TRUNCATE ON ders.iptal_olayi FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();

-- Yoklama: yalniz ekleme, guncel = en buyuk surum (B-12). Yoklama hak defteri yazmaz; hak randevuda duser (03/A-2). -----------------------------
CREATE TABLE ders.yoklama (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  randevu_id  uuid NOT NULL,
  surum       integer NOT NULL,       -- tetikleyici atar (randevu kilidi altinda); istemci degeri ezilir
  durum       text NOT NULL,
  duzeltme    boolean NOT NULL DEFAULT false,
  gerekce     text,
  giren_id    uuid NOT NULL,
  olusma_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT yoklama_randevu_fk FOREIGN KEY (randevu_id) REFERENCES ders.randevu (id),
  CONSTRAINT yoklama_giren_fk   FOREIGN KEY (giren_id)   REFERENCES kimlik.kullanici (id),
  CONSTRAINT yoklama_surum_uq UNIQUE (randevu_id, surum),
  CONSTRAINT yoklama_surum CHECK (surum >= 1),
  CONSTRAINT yoklama_durum CHECK (durum IN ('katildi','gec_katildi','katilmadi')),
  CONSTRAINT yoklama_duzeltme_gerekce CHECK (NOT duzeltme OR (gerekce IS NOT NULL AND length(btrim(gerekce)) > 0)),
  CONSTRAINT yoklama_surum_duzeltme CHECK (surum = 1 OR duzeltme)   -- L-13: surum > 1 yalniz duzeltmede
);
CREATE TRIGGER yoklama_degistirilemez BEFORE UPDATE OR DELETE ON ders.yoklama FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER yoklama_bosaltilamaz   BEFORE TRUNCATE ON ders.yoklama FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();

-- 2. Tetikleyiciler: ders ---------------------------------------------------------------------------
-- Bu bolumdeki tetikleyiciler SECURITY DEFINER (yalniz TRIGGER donuslu, dogrudan cagrilamaz) + sabit search_path: RLS (0015) altinda arayanin goremedigi satirlar da sayilir (kontenjan delinmez), uygulamanin yazamadigi kolonlar yazilir.

-- Randevu araligi oturumdan kopyalanir (istemci degeri ezilir). Oturum yoksa FK hatasi (23503) burada uretilir.
CREATE FUNCTION ders.randevu_aralik_kopyala() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a tstzrange;
BEGIN
  SELECT zaman_araligi INTO a FROM ders.ders_oturumu WHERE id = NEW.oturum_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'oturum bulunamadi' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'randevu_oturum_fk';
  END IF;
  NEW.zaman_araligi := a;
  RETURN NEW;
END $$;
CREATE TRIGGER randevu_aralik_kopyala BEFORE INSERT ON ders.randevu FOR EACH ROW EXECUTE FUNCTION ders.randevu_aralik_kopyala();

-- Son kontenjan (02/4): oturum satirini guncelleyerek (randevu_surum) kilitler, sonra yer tutanlari sayar. Sayac saklanmaz.
-- Yalniz yer tutmayan -> yer tutan gecista calisir (L-8). INSERT'te ek: oturum yayinda ve rezervasyon kapanisindan once (clock_timestamp).
CREATE FUNCTION ders.randevu_kontenjan_denetle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE o_durum text; o_max smallint; o_kapanis timestamptz; n integer;
BEGIN
  IF NEW.durum NOT IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi') THEN RETURN NEW; END IF;
  UPDATE ders.ders_oturumu SET randevu_surum = randevu_surum + 1 WHERE id = NEW.oturum_id
    RETURNING durum, max_kontenjan, rezervasyon_kapanis_at INTO o_durum, o_max, o_kapanis;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'oturum bulunamadi' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'randevu_oturum_fk';
  END IF;
  IF TG_OP = 'INSERT' AND (o_durum <> 'yayinda' OR clock_timestamp() >= o_kapanis) THEN
    RAISE EXCEPTION 'ders rezervasyona kapali (durum=%)', o_durum USING ERRCODE = 'check_violation', CONSTRAINT = 'randevu_oturum_kapali';
  END IF;
  SELECT count(*) INTO n FROM ders.randevu
   WHERE oturum_id = NEW.oturum_id AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi');
  IF n >= o_max THEN
    RAISE EXCEPTION 'kontenjan dolu (oturum=%, max=%)', NEW.oturum_id, o_max USING ERRCODE = 'check_violation', CONSTRAINT = 'randevu_kontenjan';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER randevu_kontenjan_denetle BEFORE INSERT OR UPDATE OF durum ON ders.randevu FOR EACH ROW EXECUTE FUNCTION ders.randevu_kontenjan_denetle();

-- Oturum saati degisince randevu araligi esitlenir (tum randevular: aralik hep oturumunkine esit kalir). Cakisan ogrenci varsa 23P01 ile TUM guncelleme geri alinir
-- (servis o ogrencinin randevusunu ayni islemde telafiye almadan saat degistiremez, G-07 / L-14).
CREATE FUNCTION ders.oturum_randevu_saat_esitle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE ders.randevu SET zaman_araligi = NEW.zaman_araligi WHERE oturum_id = NEW.id AND zaman_araligi IS DISTINCT FROM NEW.zaman_araligi;
  RETURN NULL;
END $$;
CREATE TRIGGER oturum_randevu_saat_esitle AFTER UPDATE OF baslangic_at, bitis_at ON ders.ders_oturumu
  FOR EACH ROW WHEN (OLD.baslangic_at IS DISTINCT FROM NEW.baslangic_at OR OLD.bitis_at IS DISTINCT FROM NEW.bitis_at)
  EXECUTE FUNCTION ders.oturum_randevu_saat_esitle();

-- G-07: max kontenjan yer tutan randevu sayisinin altina inemez.
CREATE FUNCTION ders.oturum_max_alti_denetle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM ders.randevu WHERE oturum_id = NEW.id AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi');
  IF NEW.max_kontenjan < n THEN
    RAISE EXCEPTION 'max kontenjan aktif randevu sayisinin altina inemez (aktif=%, yeni max=%)', n, NEW.max_kontenjan
      USING ERRCODE = 'check_violation', CONSTRAINT = 'oturum_max_alti';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oturum_max_alti_denetle BEFORE UPDATE OF max_kontenjan ON ders.ders_oturumu
  FOR EACH ROW WHEN (NEW.max_kontenjan < OLD.max_kontenjan) EXECUTE FUNCTION ders.oturum_max_alti_denetle();

-- Yoklamasiz aktif randevuyla ders tamamlanamaz (KATILIM_EKSIK serviste, bu ikinci kilit). Randevu durumunu tamamlandi/katilmadi'ya
-- cekmek servisin isidir; burada yalniz "yoklamasiz onay_bekliyor/onaylandi randevu" aranir.
CREATE FUNCTION ders.oturum_tamamlama_denetle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM ders.randevu r
    WHERE r.oturum_id = NEW.id AND r.durum IN ('onay_bekliyor','onaylandi')
      AND NOT EXISTS (SELECT 1 FROM ders.yoklama y WHERE y.randevu_id = r.id)
  ) THEN
    RAISE EXCEPTION 'yoklamasiz aktif randevu var: ders tamamlanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'oturum_yoklama_eksik';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oturum_tamamlama_denetle BEFORE UPDATE OF durum ON ders.ders_oturumu
  FOR EACH ROW WHEN (NEW.durum = 'tamamlandi' AND OLD.durum IS DISTINCT FROM 'tamamlandi') EXECUTE FUNCTION ders.oturum_tamamlama_denetle();

-- Yoklama surumu randevu kilidi altinda atanir (istemci degeri ezilir): eszamanli iki giris ayni surumu alamaz.
CREATE FUNCTION ders.yoklama_surum_ata() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM ders.randevu WHERE id = NEW.randevu_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'randevu bulunamadi' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'yoklama_randevu_fk';
  END IF;
  SELECT COALESCE(max(surum), 0) + 1 INTO NEW.surum FROM ders.yoklama WHERE randevu_id = NEW.randevu_id;
  RETURN NEW;
END $$;
CREATE TRIGGER yoklama_surum_ata BEFORE INSERT ON ders.yoklama FOR EACH ROW EXECUTE FUNCTION ders.yoklama_surum_ata();

-- Katilim: elle uc deger yoklamada; Ogretmen yapamadi / Akademi iptal etti / Ogrenci onceden iptal etti iptal_olayi.kaynak'tan turer (02/2).
-- Eslemeler (kaynak -> katilim): ogrenci -> ogrenci_iptal, ogretmen_yapamadi -> ogretmen_yapamadi, istisna -> istisna, digerleri -> akademi_iptal.
CREATE VIEW ders.katilim_gorunumu AS
SELECT r.id AS randevu_id, r.oturum_id, r.ogrenci_id, r.durum AS randevu_durum,
  CASE
    WHEN r.durum IN ('iptal','telafi_bekliyor') AND io.kaynak IS NOT NULL THEN
      CASE io.kaynak WHEN 'ogrenci' THEN 'ogrenci_iptal' WHEN 'ogretmen_yapamadi' THEN 'ogretmen_yapamadi' WHEN 'istisna' THEN 'istisna' ELSE 'akademi_iptal' END
    ELSE y.durum
  END AS katilim,
  y.surum AS yoklama_surum
FROM ders.randevu r
LEFT JOIN LATERAL (SELECT i.kaynak FROM ders.iptal_olayi i WHERE i.randevu_id = r.id ORDER BY i.olusma_at DESC, i.id DESC LIMIT 1) io ON true
LEFT JOIN LATERAL (SELECT yy.durum, yy.surum FROM ders.yoklama yy WHERE yy.randevu_id = r.id ORDER BY yy.surum DESC LIMIT 1) y ON true;

-- 3. Paket: telafi kolonlari ve tanimlar (L-2) ----------------------------------------------------------
-- Her telafi kendi 0 TL ogrenci_paketi satirinda: ders_sayisi_anlik=1, net_tutar_kurus=0, bitis_at = simdi + telafi.gecerlilik_gun (ayar). NULL: normal paket.
-- ders_turu NULL ise paket_tanimi.tur gecerlidir (K-6/karar 23: brans + tur). Mevcut satirlar GUNCELLENMEZ.
ALTER TABLE paket.ogrenci_paketi ADD COLUMN ders_turu text;
ALTER TABLE paket.ogrenci_paketi ADD COLUMN brans_id uuid;
ALTER TABLE paket.ogrenci_paketi ADD COLUMN kaynak_randevu_id uuid;
ALTER TABLE paket.ogrenci_paketi ADD CONSTRAINT ogrenci_paketi_ders_turu CHECK (ders_turu IS NULL OR ders_turu IN ('bireysel','grup'));
ALTER TABLE paket.ogrenci_paketi ADD CONSTRAINT ogrenci_paketi_brans_fk FOREIGN KEY (brans_id) REFERENCES ders.brans (id);
ALTER TABLE paket.ogrenci_paketi ADD CONSTRAINT ogrenci_paketi_kaynak_randevu_fk FOREIGN KEY (kaynak_randevu_id) REFERENCES ders.randevu (id);
CREATE INDEX ogrenci_paketi_kaynak_randevu_idx ON paket.ogrenci_paketi (kaynak_randevu_id) WHERE kaynak_randevu_id IS NOT NULL;

-- Satilmayan (aktif=false) telafi tanimlari; telafi paketi bunlara baglanir.
INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus, aktif) VALUES
  ('TELAFI_BIREYSEL', 'Telafi hakki (bireysel)', 'bireysel', 1, 60, 0, false),
  ('TELAFI_GRUP',     'Telafi hakki (grup)',     'grup',     1, 60, 0, false)
ON CONFLICT (kod) DO NOTHING;

-- Kullanilabilir hak (salt okunur, 02/9): aktif, gecerlilik penceresinde, bakiyesi olan paketler. Hak secimi sunucuda "en yakin bitis" (L-15).
CREATE VIEW paket.kullanilabilir_hak AS
SELECT p.id AS ogrenci_paketi_id, p.ogrenci_id, b.bakiye, p.bitis_at,
       COALESCE(p.ders_turu, t.tur) AS ders_turu, p.brans_id, p.kaynak_randevu_id,
       (p.kaynak_randevu_id IS NOT NULL) AS telafi
FROM paket.ogrenci_paketi p
JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id
JOIN paket.hak_bakiye b ON b.ogrenci_paketi_id = p.id
WHERE p.durum = 'aktif' AND now() >= p.baslangic_at AND now() <= p.bitis_at AND b.bakiye > 0;

-- 4. Hak defteri <-> randevu/iptal iliskisi (02/5). Defter satiri ve bakiye mantigi DEGISMEZ. ----------------
ALTER TABLE paket.hak_defteri ADD COLUMN harcama_no integer;   -- tetikleyici atar; istemci degeri ezilir

-- Eski tekil indeks "ayni randevuda ikinci kullanildi"yi kilitlerdi ama duzeltme zincirini (kullanildi, iade, kullanildi) imkansiz kilardi (B-12).
DROP INDEX paket.hak_defteri_randevu_kullanim_uq;
-- Randevu basina: her harcama (eksi) ve her donus (arti) bir sira numarasi alir; sayi ayni numarayi iki kez kullanamaz -> cift harcama ve cift iade 23505.
CREATE UNIQUE INDEX hak_defteri_randevu_harcama_uq ON paket.hak_defteri (randevu_id, harcama_no) WHERE randevu_id IS NOT NULL AND adet < 0;
CREATE UNIQUE INDEX hak_defteri_randevu_donus_uq   ON paket.hak_defteri (randevu_id, harcama_no) WHERE randevu_id IS NOT NULL AND adet > 0;
CREATE INDEX hak_defteri_randevu_idx ON paket.hak_defteri (randevu_id) WHERE randevu_id IS NOT NULL;

-- Randevulu satir tek hak tasir; randevusuz satirda harcama_no olmaz. NOT VALID + VALIDATE (0005 kalibi): ihlal varsa migrasyon geri alinir.
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_randevu_tekil_adet CHECK (
  (randevu_id IS NULL AND harcama_no IS NULL) OR (randevu_id IS NOT NULL AND abs(adet) = 1 AND harcama_no >= 1)
) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_randevu_tekil_adet;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_randevu_fk FOREIGN KEY (randevu_id) REFERENCES ders.randevu (id) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_randevu_fk;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_iptal_fk FOREIGN KEY (iptal_id) REFERENCES ders.iptal_olayi (id) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_iptal_fk;

-- Tetikleyici adi bilincli: "hak_defteri_a_randevu_bag" alfabetik olarak hak_defteri_bakiye_kontrol'den ONCE calisir; sira randevu -> paket (L-8).
-- SECURITY INVOKER (bilincli): tests/pg/01 "paket semasinda SECURITY DEFINER yok" kurali korunur. Arayanin ders.randevu (SELECT + satir kilidi icin kolon UPDATE) ve ders.iptal_olayi
-- yetkisi vardir. 0015 (RLS) bu yolu kapatmamali: hak satirini yazan aktor (personel, ogrenci kendisi, dersin ogretmeni) ilgili randevuyu zaten gorur; gormuyorsa satir
-- FK 23503 ile reddedilir (guvenli yon).
CREATE FUNCTION paket.hak_defteri_randevu_bagla() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r_ogrenci uuid; o_bas timestamptz; o_tur text; k_brans uuid; i_randevu uuid;
  p_ogrenci uuid; p_bitis timestamptz; p_tur text; p_brans uuid;
  neg integer; poz integer;
BEGIN
  IF NEW.randevu_id IS NULL THEN
    NEW.harcama_no := NULL;
    RETURN NEW;
  END IF;
  -- 1. Randevuyu kilitle; paket ile randevu AYNI ogrencinin olmali (A'nin hakki B'nin randevusuna yazilamaz).
  SELECT r.ogrenci_id, o.baslangic_at, o.tur, k.brans_id INTO r_ogrenci, o_bas, o_tur, k_brans
    FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id JOIN ders.kurs k ON k.id = o.kurs_id
   WHERE r.id = NEW.randevu_id
   FOR NO KEY UPDATE OF r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'randevu bulunamadi' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'hak_defteri_randevu_fk';
  END IF;
  SELECT p.ogrenci_id, p.bitis_at, COALESCE(p.ders_turu, t.tur), p.brans_id INTO p_ogrenci, p_bitis, p_tur, p_brans
    FROM paket.ogrenci_paketi p JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id
   WHERE p.id = NEW.ogrenci_paketi_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'paket bulunamadi' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'hak_defteri_ogrenci_paketi_id_fkey';
  END IF;
  IF p_ogrenci <> r_ogrenci THEN
    RAISE EXCEPTION 'paket ve randevu ayni ogrencinin degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_randevu_ogrenci';
  END IF;
  -- Iptal olayi verildiyse AYNI randevuya ait olmali.
  IF NEW.iptal_id IS NOT NULL THEN
    SELECT randevu_id INTO i_randevu FROM ders.iptal_olayi WHERE id = NEW.iptal_id;
    IF FOUND AND i_randevu <> NEW.randevu_id THEN
      RAISE EXCEPTION 'iptal olayi baska randevuya ait' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_iptal_randevu';
    END IF;
  END IF;
  -- 2. harcama_no: eksi satirda arti sayisi + 1, arti satirda eksi sayisi. Harcanmamis randevuya donus olmaz.
  SELECT count(*) FILTER (WHERE adet < 0), count(*) FILTER (WHERE adet > 0) INTO neg, poz
    FROM paket.hak_defteri WHERE randevu_id = NEW.randevu_id;
  IF NEW.adet < 0 THEN
    NEW.harcama_no := poz + 1;
  ELSE
    IF neg = 0 THEN
      RAISE EXCEPTION 'harcanmamis randevuya hak donusu olmaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_randevu_harcanmamis';
    END IF;
    NEW.harcama_no := neg;
  END IF;
  -- 3. kullanildi: G-12 ders paketin bitisinden once baslamali; karar 23: brans + tur uyumu (paket satirinda brans NULL ise brans serbest).
  IF NEW.tur = 'kullanildi' THEN
    IF NOT (o_bas < p_bitis) THEN
      RAISE EXCEPTION 'ders paket suresinin disinda' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_paket_sure';
    END IF;
    IF p_tur <> o_tur THEN
      RAISE EXCEPTION 'paket turu ders turuyle uyusmuyor' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_paket_tur';
    END IF;
    IF p_brans IS NOT NULL AND p_brans <> k_brans THEN
      RAISE EXCEPTION 'paket bransi ders bransiyla uyusmuyor' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_paket_brans';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hak_defteri_a_randevu_bag BEFORE INSERT ON paket.hak_defteri FOR EACH ROW EXECUTE FUNCTION paket.hak_defteri_randevu_bagla();
