-- 0008_oturum_sertlestirme (up): QA raporu 05, B-02, B-05, B-06.
-- VERI ETKISI:
--  (1) Pasif/kilitli/davet bekleyen/silinmis ya da gecerli rolu kalmamis kullanicilarin hala acik gorunen oturumlari IPTAL edilir
--      (iptal_at yazilir, satir silinmez). Bu oturumlar zaten calismiyordu (her istekte reddediliyordu); fark, hesap geri
--      donunce dirilmemeleri. Aktif ve rollu kullanicilarin oturumu degismez.
--  (2) kimlik.giris_siniri.kapsam kumesine 'giris_hesap_ip' eklenir. Mevcut satirlar degismez.
--  (3) kimlik.dogrulama_kodu uzerine (kullanici_id, amac, olusma_at) dizini: tablo kisa sureli yazmaya kapanir.
--  (4) kimlik.kullanici durum/silinme gecisi ve kimlik.kullanici_rol bitis/silme/verme islemlerine oturum iptal tetikleyicisi.
--      Tetikleyici uygulamanin rolu ile calisir (akademi_app kimlik.oturum.iptal_at uzerinde UPDATE yetkisine sahip).
-- Bagimlilik: 0001..0007.

-- B-06: hesap+IP sayaci -------------------------------------------------------------------------
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap'));

-- B-05: hesap basina kayan pencerede yanlis kod sayimi (apps/api/src/depo/pg-oturum.ts kodHataDurumu) -----------------
CREATE INDEX dogrulama_kodu_hata_idx ON kimlik.dogrulama_kodu (kullanici_id, amac, olusma_at);

-- B-02: oturumlar kalici iptal edilir, hesap ya da rol geri gelince dirilmez ------------------------------------------
CREATE FUNCTION kimlik.kullanici_durum_oturum_iptal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = NEW.id AND iptal_at IS NULL;
  RETURN NULL;
END;
$$;

CREATE TRIGGER kullanici_durum_oturum_iptal
  AFTER UPDATE OF durum, silindi_at ON kimlik.kullanici
  FOR EACH ROW WHEN (NEW.durum <> 'aktif' OR NEW.silindi_at IS NOT NULL)
  EXECUTE FUNCTION kimlik.kullanici_durum_oturum_iptal();

-- Kural: gecerli rolu kalmayan hesabin oturumu iptal edilir. Hesabin baska gecerli rolu varsa oturum surer; izinler zaten
-- her istekte tazedir (kimlik.kullanici_yetki). Iki an denetlenir:
--  AFTER  bitis/silme: son gecerli rol bu islemle bittiyse.
--  BEFORE verme/uzatma: hesap su an rolsuzse (rolu kendiliginden suresi dolmus olabilir, o an hicbir olay olusmaz) acik kalan
--         oturum rolsuz donemden artadir; rol verilmeden once iptal edilir.
-- Hesap satiri kilitlenir: paralel rol bitisleri birbirini "hala rolu var" gormez, kod adimindaki yeni oturumla sira olusur.
CREATE FUNCTION kimlik.kullanici_rol_oturum_iptal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hedef uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN hedef := OLD.kullanici_id; ELSE hedef := NEW.kullanici_id; END IF;
  IF TG_WHEN = 'BEFORE' AND NOT (NEW.bitis_at IS NULL OR NEW.bitis_at > now()) THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM kimlik.kullanici WHERE id = hedef FOR NO KEY UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM kimlik.kullanici_rol kr
     WHERE kr.kullanici_id = hedef AND (kr.bitis_at IS NULL OR kr.bitis_at > now())
  ) THEN
    UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = hedef AND iptal_at IS NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER kullanici_rol_bitti_oturum_iptal
  AFTER UPDATE OF bitis_at OR DELETE ON kimlik.kullanici_rol
  FOR EACH ROW EXECUTE FUNCTION kimlik.kullanici_rol_oturum_iptal();

CREATE TRIGGER kullanici_rol_verildi_oturum_iptal
  BEFORE INSERT OR UPDATE OF bitis_at ON kimlik.kullanici_rol
  FOR EACH ROW EXECUTE FUNCTION kimlik.kullanici_rol_oturum_iptal();

-- Mevcut artiklar (VERI ETKISI 1).
UPDATE kimlik.oturum o SET iptal_at = now()
 WHERE o.iptal_at IS NULL AND NOT EXISTS (
   SELECT 1 FROM kimlik.kullanici k
     JOIN kimlik.kullanici_rol kr ON kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > now())
    WHERE k.id = o.kullanici_id AND k.durum = 'aktif' AND k.silindi_at IS NULL
 );
