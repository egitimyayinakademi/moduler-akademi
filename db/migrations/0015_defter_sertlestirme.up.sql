-- 0015_defter_sertlestirme (up)
-- Faz 1 QA bulgulari N1-N7 (ekip/raporlar/12_qa_faz1_p5_p7.md): hak defteri ve randevu iliskisi icin veritabani duzeyi ikinci kilitler.
-- KAPSAM:
--   N3/N7 (L-16) uygulama rolu (akademi_app) acilis/duzeltme/fark/aktarim_giris turunde satir yazamaz (tetikleyici; role bagli). Kontrollu yol: tabloyu yazabilen
--         baska rol (migrasyon/tohum, ileride Faz 2'de ayri bir yetkili islev). Randevusuz telafi HER ROL icin CHECK ile kapali.
--   N1  iade, harcamanin yapildigi pakete yazilir (tetikleyici; harcama_no eslesmesi).
--   N2  iade ve telafi iptal_id ister; iptal_id randevu_id ister (CHECK x2).
--   N4  ogrenci_paketi.kaynak_randevu_id UNIQUE (kismi); ders.iptal_olayi randevu basina TEK satir.
--   N5  telafi paketinin kaynak randevusu AYNI ogrencinin olmali (bilesik FK).
--   N6  randevu durum gecisi tetikleyicide: iptal ve telafi_bekliyor son durumdur, geri donus yok.
-- FINANS ETKISI: hak_defteri'nde hicbir satir degismez/silinmez; hak_bakiye, bakiye tetikleyicileri, iade tabani, para tutarlari DEGISMEZ. Yalnizca YAZILABILECEK satir
--   kumesi daralir (yeni sert reddler). Servis yolu (randevu iptal/istisna, ders iptali) bu kurallara zaten uyar: ayni olay+durum+iade/telafi sirasi, dogru paket.
-- VERI ETKISI: Mevcut satirlar degismez. NOT VALID + VALIDATE: mevcut veri yeni kurala uymuyorsa migrasyon TUMUYLE geri alinir (akademi_dev'de ihlal yok, tablolar bos
--   ya da uyumlu; test veritabanlari L-6 ile sifirlanir). Canlida once tespit sorgusu (rapor 13).
-- BILINEN SINIR: akademi_app rol adi 'akademi_app' sabit kodlanir (current_user). Rolun uyesi baska giris rolu olursa o da kapsama alinmali (grants ile birlikte gozden gecir).
-- Bagimlilik: 0014. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir (grants degismez; kural tetikleyicidedir).

-- N4: kaynak_randevu_id tekil ---------------------------------------------------------------------------------------------------
DROP INDEX paket.ogrenci_paketi_kaynak_randevu_idx;
CREATE UNIQUE INDEX ogrenci_paketi_kaynak_randevu_uq ON paket.ogrenci_paketi (kaynak_randevu_id) WHERE kaynak_randevu_id IS NOT NULL;

-- Iptal olayi randevu basina bir satir (0014 yorumu "tek satir" diyordu, zorlamiyordu). Bu UNIQUE eski normal indeksin yerini tutar.
ALTER TABLE ders.iptal_olayi ADD CONSTRAINT iptal_olayi_randevu_uq UNIQUE (randevu_id);
DROP INDEX ders.iptal_olayi_randevu_idx;

-- N5: telafi paketi kaynak randevusu ayni ogrencinin. Eski tek kolonlu FK (ogrenci_paketi_kaynak_randevu_fk) korunur: hata adi/eslemesi degismesin. --------------
ALTER TABLE ders.randevu ADD CONSTRAINT randevu_id_ogrenci_uq UNIQUE (id, ogrenci_id);
ALTER TABLE paket.ogrenci_paketi ADD CONSTRAINT ogrenci_paketi_kaynak_randevu_ogrenci_fk
  FOREIGN KEY (kaynak_randevu_id, ogrenci_id) REFERENCES ders.randevu (id, ogrenci_id) NOT VALID;
ALTER TABLE paket.ogrenci_paketi VALIDATE CONSTRAINT ogrenci_paketi_kaynak_randevu_ogrenci_fk;

-- N2 (+ randevusuz telafi, N3): iade/telafi iptal_id ister; iptal_id randevu_id ister. Her rol icin gecerli. ----------------------------------------------
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_donus_iptal CHECK (tur NOT IN ('iade','telafi') OR iptal_id IS NOT NULL) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_donus_iptal;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_iptal_randevulu CHECK (iptal_id IS NULL OR randevu_id IS NOT NULL) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_iptal_randevulu;

-- N3/N7: hak ureten turler uygulama rolunden yazilamaz. current_user: SECURITY DEFINER bir islev (ileride, sahip rolle) cagrildiginda sahip rol gorunur -> kontrollu yol. ------
-- INVOKER (paket semasinda DEFINER yasagi korunur), sabit search_path. Sira: randevu baglamadan once (ucuz ret).
CREATE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('acilis','duzeltme','fark','aktarim_giris') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hak_defteri_a_kilit_tur BEFORE INSERT ON paket.hak_defteri FOR EACH ROW EXECUTE FUNCTION paket.hak_defteri_tur_kilidi();

-- N1: iade, harcamanin yapildigi pakete. harcama_no hak_defteri_a_randevu_bag ile atanmistir (a_r < b_); donus satirinin harcama_no'su eslesen eksi satirin numarasidir. ----
CREATE FUNCTION paket.hak_defteri_iade_paketi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE harcanan uuid;
BEGIN
  IF NEW.tur = 'iade' AND NEW.randevu_id IS NOT NULL THEN
    SELECT ogrenci_paketi_id INTO harcanan FROM paket.hak_defteri
     WHERE randevu_id = NEW.randevu_id AND adet < 0 AND harcama_no = NEW.harcama_no;
    IF harcanan IS NULL OR harcanan <> NEW.ogrenci_paketi_id THEN
      RAISE EXCEPTION 'iade harcamanin yapildigi pakete yazilmali' USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_iade_paket';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hak_defteri_b_iade_paket BEFORE INSERT ON paket.hak_defteri FOR EACH ROW EXECUTE FUNCTION paket.hak_defteri_iade_paketi();

-- N6: randevu durum gecisi. Son durumlar: iptal, telafi_bekliyor (geri donus yok); tamamlandi <-> katilmadi yalniz yoklama duzeltmesi icin; katilmadi -> iptal istisna icindir. ----------
CREATE FUNCTION ders.randevu_durum_gecis_denetle() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT (
    (OLD.durum = 'onay_bekliyor' AND NEW.durum IN ('onaylandi','iptal','telafi_bekliyor','tamamlandi','katilmadi')) OR
    (OLD.durum = 'onaylandi'     AND NEW.durum IN ('iptal','telafi_bekliyor','tamamlandi','katilmadi')) OR
    (OLD.durum = 'tamamlandi'    AND NEW.durum = 'katilmadi') OR
    (OLD.durum = 'katilmadi'     AND NEW.durum IN ('tamamlandi','iptal'))
  ) THEN
    RAISE EXCEPTION 'gecersiz randevu durum gecisi (% -> %)', OLD.durum, NEW.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'randevu_durum_gecis';
  END IF;
  RETURN NEW;
END $$;
-- Adi kontenjan tetikleyicisinden once calisacak sekilde (g < k): gecersiz gecis kontenjan sayimina girmeden reddedilir.
CREATE TRIGGER randevu_gecis_denetle BEFORE UPDATE OF durum ON ders.randevu
  FOR EACH ROW WHEN (OLD.durum IS DISTINCT FROM NEW.durum) EXECUTE FUNCTION ders.randevu_durum_gecis_denetle();
