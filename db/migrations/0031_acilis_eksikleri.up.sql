-- 0031_acilis_eksikleri (up)
-- Acilis icin gereken eksikler: ders baglantisi (G-16, karar 04/24, L-32), havale icin banka bilgisi (karar 04/35), sifre degistirme ve yenileme. Tasarim: ekip/kararlar/16_acilis_eksikleri.md.
-- KAPSAM:
--  (1) ders.randevu.baglanti_alindi_at: ogrenci ya da veli baglantiyi ILK kez ne zaman aldi (L-32: alindiktan sonra plan itirazi otomatik telafi uretmez).
--      Yalniz DEFINER ders.baglanti_alindi yazar (veli randevu satirini guncelleyemez, 0019); uygulama rolunun kolon yetkisi yok.
--  (2) paket.banka_bilgisi: tek satir, BOS baslar (deger yonetimden girilir, uydurulmaz). Uc alan birlikte dolu ya da birlikte bos.
--  (3) kimlik.dogrulama_kodu.amac 'parola' alir; kimlik.giris_siniri.kapsam 'parola_ip' ve 'parola_hesap' alir.
--  (4) kimlik.parola_baglantisi: yonetimin urettigi tek kullanimlik sifre yenileme baglantisi. Duz belirtec tutulmaz, yalniz SHA-256 ozeti.
--      kimlik.kullanici.iletisim_degisti_at: parolasi olan hesabin e-postasi ya da telefonu degisince yazilir (tetikleyici). Kisi kendi sifresiyle yeniden girene
--      kadar KODLA sifre yenileme kapalidir: iletisimi degistirebilen personel (Destek, Planlama) kodu kendi adresine cekip hesabi devralamaz.
--  (5) Izin 'hesap.parola_baglantisi': yalniz Super ve Yonetici.
--  (6) Bildirim: hesabin sifresi degisince ve yonetim baglanti uretince hesap sahibine uygulama ici bildirim (sessiz hesap devralma olmasin, karar 09).
-- GUVENLIK: DEFINER islevler sabit search_path ile, PUBLIC'e kapali. Baglanti degeri, IBAN, kod ve belirtec bildirime ve denetime yazilmaz.
-- VERI ETKISI: Mevcut satir degismez; yeni kolon NULL, yeni tablolar bos (banka_bilgisi tek bos satir). Para ve hak etkisi yok.
-- Geri alma (down): kolon, tablolar, izin ve tetikleyiciler silinir (girilmis banka bilgisi de). 'parola' amacli kodlar ve yeni kapsamli sayaclar silinir (kisa omurlu kayitlar).
-- Bagimlilik: 0002, 0007, 0011, 0014, 0019, 0020, 0021, 0026. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- 1) Ders baglantisi ------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE ders.randevu ADD COLUMN baglanti_alindi_at timestamptz;

-- true: baglanti verilebilir (randevu onayli, ders yayinda, pencere icinde). Sahiplik ve pencere burada da denetlenir: servis kurali atlansa da iz yanlis yazilmaz.
CREATE FUNCTION ders.baglanti_alindi(p_randevu uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE ders.randevu r SET baglanti_alindi_at = COALESCE(r.baglanti_alindi_at, clock_timestamp())
    FROM ders.ders_oturumu o
   WHERE r.id = p_randevu AND o.id = r.oturum_id AND r.durum = 'onaylandi' AND o.durum = 'yayinda'
     AND clock_timestamp() >= o.baslangic_at - interval '30 minutes' AND clock_timestamp() < o.bitis_at
     AND (ders.rls_ogrenci_kendisi(r.ogrenci_id) OR ders.rls_veli_baglisi(r.ogrenci_id));
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION ders.baglanti_alindi(uuid) FROM PUBLIC;

-- 2) Banka bilgisi --------------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE paket.banka_bilgisi (
  id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hesap_sahibi    text CHECK (length(btrim(hesap_sahibi)) BETWEEN 3 AND 150),
  banka_adi       text CHECK (length(btrim(banka_adi)) BETWEEN 2 AND 100),
  iban            text CHECK (iban ~ '^TR[0-9]{24}$'),
  surum           integer NOT NULL DEFAULT 1 CHECK (surum >= 1),
  guncelleyen_id  uuid REFERENCES kimlik.kullanici (id),
  guncelleme_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT banka_bilgisi_butun CHECK (num_nonnulls(hesap_sahibi, banka_adi, iban) IN (0, 3))
);
INSERT INTO paket.banka_bilgisi (id) VALUES (1);

-- 3) Sifre yenileme kodu ve sinirlar --------------------------------------------------------------------------------------------------------------------
ALTER TABLE kimlik.dogrulama_kodu DROP CONSTRAINT dogrulama_kodu_amac_check;
ALTER TABLE kimlik.dogrulama_kodu ADD CONSTRAINT dogrulama_kodu_amac_check CHECK (amac IN ('giris', 'parola'));
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip','kod_telefon','veli_ara','veli_numara','parola_ip','parola_hesap'));

-- 4) Yonetimin urettigi baglanti ------------------------------------------------------------------------------------------------------------------------
-- Tek gecerli baglanti uygulamada, hesap satiri kilidi altinda korunur (personel_davet ile ayni yol).
CREATE TABLE kimlik.parola_baglantisi (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  belirtec_ozet  text NOT NULL UNIQUE CHECK (belirtec_ozet ~ '^[0-9a-f]{64}$'),
  olusturan_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  bitis_at       timestamptz NOT NULL,
  kullanildi_at  timestamptz,
  CONSTRAINT parola_baglantisi_baskasina CHECK (olusturan_id <> kullanici_id)
);
CREATE INDEX parola_baglantisi_kullanici_idx ON kimlik.parola_baglantisi (kullanici_id) WHERE kullanildi_at IS NULL;

ALTER TABLE kimlik.kullanici ADD COLUMN iletisim_degisti_at timestamptz;
CREATE FUNCTION kimlik.kullanici_iletisim_degisti() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.iletisim_degisti_at := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER kullanici_iletisim_degisti BEFORE UPDATE OF eposta, telefon ON kimlik.kullanici
  FOR EACH ROW WHEN (OLD.parola_hash IS NOT NULL AND (OLD.eposta, OLD.telefon) IS DISTINCT FROM (NEW.eposta, NEW.telefon))
  EXECUTE FUNCTION kimlik.kullanici_iletisim_degisti();

-- 5) Izin -----------------------------------------------------------------------------------------------------------------------------------------------
INSERT INTO kimlik.izin (kod, aciklama) VALUES ('hesap.parola_baglantisi', 'Öğrenci, öğretmen ve veli için şifre yenileme bağlantısı oluşturma');
INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES ('super_yonetici', 'hesap.parola_baglantisi'), ('yonetici', 'hesap.parola_baglantisi');

-- 6) Bildirim -------------------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION bildirim.parola_degisti() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM bildirim.gonder(NEW.id, 'hesap.sifre_degisti', 'Şifreniz değişti',
    'Hesabınızın şifresi değişti. Bunu siz yapmadıysanız hemen akademiyle görüşün.', '/sifre', gen_random_uuid()::text);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION bildirim.parola_degisti() FROM PUBLIC;
CREATE TRIGGER kullanici_parola_degisti AFTER UPDATE OF parola_hash ON kimlik.kullanici
  FOR EACH ROW WHEN (OLD.parola_hash IS NOT NULL AND NEW.parola_hash IS DISTINCT FROM OLD.parola_hash) EXECUTE FUNCTION bildirim.parola_degisti();

CREATE FUNCTION bildirim.parola_baglantisi_uretildi() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM bildirim.gonder(NEW.kullanici_id, 'hesap.sifre_baglantisi', 'Şifre yenileme bağlantısı',
    'Akademi, hesabınız için şifre yenileme bağlantısı oluşturdu. Siz istemediyseniz akademiyle görüşün.', '/sifre', NEW.id::text);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION bildirim.parola_baglantisi_uretildi() FROM PUBLIC;
CREATE TRIGGER parola_baglantisi_uretildi AFTER INSERT ON kimlik.parola_baglantisi FOR EACH ROW EXECUTE FUNCTION bildirim.parola_baglantisi_uretildi();
