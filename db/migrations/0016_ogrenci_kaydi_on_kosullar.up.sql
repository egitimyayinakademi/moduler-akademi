-- 0016_ogrenci_kaydi_on_kosullar (up)
-- Kullanici kararlari 04/19 (K-2), 04/32 (K-P6-1). Tasarim: ekip/faz1/04_p6_ogrenci_veli_kaydi.md bolum 3, 5, 6.
-- VERI ETKISI:
--  (1) B-46: kimlik.telefon_normalize '+' ile baslayan girdide ulke kodunu korur (yalniz '+90' ve Turkiye bicimleri '90' anahtarina gider).
--      kullanici_telefon_uq indeksi yeni islevle yeniden kurulur. Eski '+55XXXXXXXX' satirlarinin anahtari '90' on eki kaybeder:
--      anahtarlar yalniz AYRISIR, yeni cakisma dogmaz. Mevcut veri degismez.
--  (2) B-49: yeni 'davet_bekliyor' ve 'aktif' hesapta telefon zorunlu (ertelenmis kisit tetikleyicisi, islem sonunda denetlenir). Tek istisna: 13-17 yas
--      ogrenci hesabi + e-posta + aktif birincil veli (silinmemis, pasif/kilitli degil, gecerli telefonlu). Denetim: INSERT, 'davet_bekliyor'a gecis ve
--      davet_bekliyor -> aktif; pasif/kilitli -> aktif (eski satirlar, 0011 karari) ve diger guncellemeler etkilenmez. 0011 CHECK'i
--      kullanici_davet_telefon bu tetikleyiciye tasinir (K-2 ogrencisinin davet bekleyen hesabi telefonsuz olabilsin).
--  (3) kimlik.oturum.kod_kanali ('kendi','veli'), mevcut satirlar 'kendi'. 18. yas gunu veli kanalli oturum reddedilir (uygulama).
--  (4) giris_siniri.kapsam kumesine 'kod_telefon' eklenir: SMS kotasi telefon basina (K-2 kosul 4). Mevcut satirlar degismez.
-- Bagimlilik: 0002, 0005, 0007, 0011. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- (1) B-46 ---------------------------------------------------------------------------------------------
DROP INDEX kimlik.kullanici_telefon_uq;
CREATE OR REPLACE FUNCTION kimlik.telefon_normalize(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d = '' THEN NULL
    WHEN btrim(COALESCE(t, '')) ~ '^\+' THEN d                       -- acik ulke kodu: oldugu gibi (+55..., +90...)
    WHEN d ~ '^00' THEN substr(d, 3)
    WHEN d ~ '^0[1-9]' AND length(d) = 11 THEN '90' || substr(d, 2)
    WHEN length(d) = 10 AND d ~ '^[1-9]' THEN '90' || d
    ELSE d
  END
  FROM (SELECT regexp_replace(COALESCE(t, ''), '\D', '', 'g') AS d) x
$$;
CREATE UNIQUE INDEX kullanici_telefon_uq ON kimlik.kullanici (kimlik.telefon_normalize(telefon))
  WHERE kimlik.telefon_normalize(telefon) IS NOT NULL;

-- (2) B-49 ---------------------------------------------------------------------------------------------
-- 0011 CHECK kullanici_davet_telefon yerini bu tetikleyiciye birakir: K-2 ogrencisinin davet bekleyen hesabi da telefonsuz olabilmeli ve
-- CHECK baska tabloya bakamaz. Kural: 'davet_bekliyor' ve 'aktif' hesapta telefon zorunlu; tek istisna K-2.
-- Denetlenen an: INSERT; UPDATE ile 'davet_bekliyor'a veya davet_bekliyor -> aktif gecisi. pasif/kilitli -> aktif (eski satirlari
-- yeniden acma, 0011 karari) denetlenmez: uygulama telefonsuz pasif hesap ACMAZ, bu yol yalniz eski satirlar icindir.
ALTER TABLE kimlik.kullanici DROP CONSTRAINT kullanici_davet_telefon;

CREATE FUNCTION kimlik.kullanici_telefon_kontrol() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE kisit text;
BEGIN
  IF kimlik.telefon_normalize(NEW.telefon) IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.durum = 'aktif' AND OLD.durum IS DISTINCT FROM 'davet_bekliyor' THEN
    RETURN NULL;
  END IF;
  -- Telefonsuz hesap: yalniz K-2 istisnasi (13-17 ogrenci + e-posta + gecerli birincil veli).
  IF NEW.eposta IS NOT NULL AND EXISTS (
    SELECT 1
      FROM kisi.ogrenci_profili o
      JOIN kisi.veli_ogrenci vo ON vo.ogrenci_id = o.id AND vo.bitis_at IS NULL AND vo.birincil
      JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
      JOIN kimlik.kullanici vk ON vk.id = v.kullanici_id AND vk.silindi_at IS NULL AND vk.durum IN ('davet_bekliyor','aktif')
     WHERE o.kullanici_id = NEW.id
       AND o.silindi_at IS NULL
       AND kisi.yas_sinifi(o.dogum_tarihi) = 'yas_13_17'
       AND kimlik.telefon_normalize(vk.telefon) IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;
  kisit := CASE WHEN NEW.durum = 'aktif' THEN 'kullanici_aktif_telefon' ELSE 'kullanici_davet_telefon' END;
  RAISE EXCEPTION '%: telefon zorunlu (kullanici=%)', kisit, NEW.id USING ERRCODE = 'check_violation', CONSTRAINT = kisit;
END $$;

CREATE CONSTRAINT TRIGGER kullanici_telefon
  AFTER INSERT OR UPDATE OF durum ON kimlik.kullanici
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.durum IN ('aktif','davet_bekliyor'))
  EXECUTE FUNCTION kimlik.kullanici_telefon_kontrol();

-- (3) Kod kanali ---------------------------------------------------------------------------------------
ALTER TABLE kimlik.oturum ADD COLUMN kod_kanali text NOT NULL DEFAULT 'kendi' CHECK (kod_kanali IN ('kendi','veli'));

-- (4) Telefon basina kota ------------------------------------------------------------------------------
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon'));

COMMENT ON TABLE kisi.veli_ogrenci IS '18. yasta baglanti otomatik kapanmaz; veli yetkisi her istekte yastan hesaplanir (PLAN 4, 0002 yorumu duzeltildi).';
