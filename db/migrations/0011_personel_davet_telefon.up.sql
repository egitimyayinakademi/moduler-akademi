-- 0011_personel_davet_telefon (up)
-- Kullanici kararlari 04/10, 04/11, 04/12, 04/14, 04/16. Sozlesme: ekip/kararlar/09_personel_davet_sms.md.
-- VERI ETKISI:
--  (1) Izin katalogu: ogretmen.goruntule, veli.goruntule, rapor.ders.goruntule, rapor.finans.goruntule eklenir.
--      kimlik.rol_izin: bu dort izin ve onceden bagsiz denetim.oku, veli.baglanti rollere baglanir (packages/shared/src/yetki.ts EK_IZIN_ROLLERI
--      ile birebir). Mevcut satir silinmez. ETKI: Super ve Yonetici bu migrasyondan sonra denetim kaydini okuyabilir.
--  (2) kimlik.kullanici.surum eklenir (DEFAULT 1, tablo yeniden yazilmaz). Mevcut satirlarda 1 olur.
--  (3) Telefon zorunlulugu yeni satirlar icin, MEVCUT SATIRLARA DOKUNMADAN:
--      - CHECK kullanici_davet_telefon NOT VALID: davet bekleyen hesapta telefon zorunlu. Uygulamanin yeni hesap actigi tek durum budur.
--      - Tetikleyici kullanici_telefon_silinemez: dolu telefon bosaltilamaz.
--      Mevcut telefonsuz satirlar GECERLI KALIR, doldurulmaz ve silinmez; bu hesaplar giriste parolasiz hesapla ayni 401'i alir.
--      NEDEN tum satirlara CHECK (telefon NOT NULL) NOT VALID DEGIL: NOT VALID yalniz eski satirlari taramayi atlar, her UPDATE'te kural yine
--      calisir. Telefonsuz eski satirda son_giris_at, durum ve silindi_at yazimi 23514 ile patlardi: pasiflestirme ve oturum iptali bozulurdu.
--      NEDEN aktif durumdaki yeni satir DB'de reddedilmiyor: tests/pg ve tests/guvenlik fikstürleri telefonsuz aktif hesap ekliyor ve tests/pg
--      B-5 "bos telefon serbest" diyor. Fikstürler guncellenince sikilastirma ayri migrasyondur (karar 09, acik is 1).
--  (4) kimlik.giris_siniri.kapsam kumesine 'davet_ip' eklenir. Mevcut satirlar degismez.
--  (5) Yeni tablo kimlik.personel_davet (bos baslar). Duz belirtec hicbir tabloda tutulmaz, yalniz SHA-256 ozeti.
-- KVKK: Davet satiri kisi verisi tasimaz (kullanici kimligi disinda). Temizlik yonetim isi (akademi_app DELETE yetkisi yok); saklama suresi [DOGRULA].
-- Bagimlilik: 0001, 0005, 0007, 0008, 0010. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- Izinler ------------------------------------------------------------------------------------------
INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('ogretmen.goruntule',     'Öğretmenler menüsü ve listesi'),
  ('veli.goruntule',         'Veliler menüsü ve listesi (iletişim alanı filtrelenir)'),
  ('rapor.ders.goruntule',   'Ders raporu'),
  ('rapor.finans.goruntule', 'Finans raporu');

INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES
  ('super_yonetici', 'denetim.oku'),            ('yonetici', 'denetim.oku'),
  ('super_yonetici', 'veli.baglanti'),          ('yonetici', 'veli.baglanti'),          ('destek', 'veli.baglanti'),
  ('super_yonetici', 'ogretmen.goruntule'),     ('yonetici', 'ogretmen.goruntule'),     ('planlama', 'ogretmen.goruntule'), ('destek', 'ogretmen.goruntule'),
  ('super_yonetici', 'veli.goruntule'),         ('yonetici', 'veli.goruntule'),         ('destek', 'veli.goruntule'),       ('finans', 'veli.goruntule'),
  ('super_yonetici', 'rapor.ders.goruntule'),   ('yonetici', 'rapor.ders.goruntule'),   ('planlama', 'rapor.ders.goruntule'),
  ('super_yonetici', 'rapor.finans.goruntule'), ('yonetici', 'rapor.finans.goruntule'), ('finans', 'rapor.finans.goruntule')
ON CONFLICT DO NOTHING;

-- Iyimser kilit: PUT /personel/:id/roller eski surumu 409 ile reddeder -----------------------------------
ALTER TABLE kimlik.kullanici ADD COLUMN surum integer NOT NULL DEFAULT 1 CHECK (surum >= 1);

-- Telefon (VERI ETKISI 3) ------------------------------------------------------------------------------
ALTER TABLE kimlik.kullanici ADD CONSTRAINT kullanici_davet_telefon
  CHECK (durum <> 'davet_bekliyor' OR kimlik.telefon_normalize(telefon) IS NOT NULL) NOT VALID;

CREATE FUNCTION kimlik.kullanici_telefon_silinemez() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF kimlik.telefon_normalize(OLD.telefon) IS NOT NULL AND kimlik.telefon_normalize(NEW.telefon) IS NULL THEN
    RAISE EXCEPTION 'Hesabin telefonu bosaltilamaz (kullanici=%)', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER kullanici_telefon_silinemez
  BEFORE UPDATE OF telefon ON kimlik.kullanici
  FOR EACH ROW EXECUTE FUNCTION kimlik.kullanici_telefon_silinemez();

-- Davet hiz siniri -------------------------------------------------------------------------------------
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici','davet_ip'));

-- Davet ------------------------------------------------------------------------------------------------
-- Tek gecerli davet uygulamada, hesap satiri kilidi altinda korunur: yeni davet eskilerin bitis_at'ini simdiye ceker (dogrulama_kodu ile ayni yol).
-- Kismi tekil indeks secilmedi: gecersizlestirme bitis_at ile oldugu icin indeks kosuluna sure yazilamaz.
CREATE TABLE kimlik.personel_davet (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  belirtec_ozet  text NOT NULL UNIQUE CHECK (belirtec_ozet ~ '^[0-9a-f]{64}$'),   -- SHA-256 (hex)
  olusturan_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  bitis_at       timestamptz NOT NULL,
  kullanildi_at  timestamptz
);
CREATE INDEX personel_davet_kullanici_idx ON kimlik.personel_davet (kullanici_id) WHERE kullanildi_at IS NULL;
CREATE INDEX personel_davet_bitis_idx ON kimlik.personel_davet (bitis_at);
