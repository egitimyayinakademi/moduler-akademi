-- 0022_dekont (up)
-- Faz 2 dilim 2 (ekip/faz2/01_gereksinim_tasarim.md G4; kararlar/04 madde 36). Kapi: faz2_qa-kapi-taslagi.md bolum 3 (dekont guvenligi), P4.
-- KAPSAM: paket.dekont (dosya KAYDI; dosyanin kendisi sunucuda yerel dizinde, rastgele adla, web kokunun disinda); paket.odeme'ye ara_not;
--   uygulama rolunun odeme.durum'u YALNIZ acik durumlar arasinda degistirebilmesi (tetikleyici + kolon yetkisi); yeni izinler odeme.dekont.yukle, odeme.kendi.dekont.
-- FINANS ETKISI: hak_defteri, ogrenci_paketi, odeme_onayla/odeme_reddet ve DEFINER kume DEGISMEZ (hala iki islev). Uygulama rolu odeme'yi basarili/reddedildi/iade
--   durumuna alamaz (yalniz DEFINER islevler); acik durumlar arasi gecis (bekleniyor, kontrol, eksik_bilgi, tutar_uyusmazligi, yanlis_hesap) ve ara_not uygulamadan yazilir.
--   Finans.duzenle olmayan aktor (ogrenci) yalniz 'kontrol'e gecis yapabilir ve ara_not yazamaz (tetikleyici).
-- VERI ETKISI: Mevcut veri degismez. Yeni tablo bos; odeme.ara_not NULL. dekont yalniz-ekleme (tetikleyici); dosyalar bu tabloda degil dizinde durur.
-- Geri alma (down): dekont tablosu ve kayitlari silinir; dizindeki dosyalar KALIR (yetim; elle temizlenir). Canlida dekont varsa down yasak.
-- Bagimlilik: 0003, 0021. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

ALTER TABLE paket.odeme ADD COLUMN ara_not text;
ALTER TABLE paket.odeme ADD CONSTRAINT odeme_id_ogrenci_uq UNIQUE (id, ogrenci_id);
ALTER TABLE paket.odeme ADD CONSTRAINT odeme_ara_not_uzunluk CHECK (ara_not IS NULL OR length(ara_not) <= 500);

CREATE TABLE paket.dekont (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  odeme_id     uuid NOT NULL,
  ogrenci_id   uuid NOT NULL,
  dosya_adi    text NOT NULL CHECK (dosya_adi ~ '^[0-9a-f]{32}[.](pdf|jpg|png)$'),
  tur          text NOT NULL CHECK (tur IN ('pdf', 'jpg', 'png')),
  bayt         integer NOT NULL CHECK (bayt BETWEEN 1 AND 5242880),
  ozet_sha256  text NOT NULL CHECK (ozet_sha256 ~ '^[0-9a-f]{64}$'),
  yukleyen_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dekont_dosya_adi_uq UNIQUE (dosya_adi),
  CONSTRAINT dekont_odeme_ozet_uq UNIQUE (odeme_id, ozet_sha256),
  CONSTRAINT dekont_odeme_ogrenci_fk FOREIGN KEY (odeme_id, ogrenci_id) REFERENCES paket.odeme (id, ogrenci_id),
  CONSTRAINT dekont_dosya_uzanti CHECK (dosya_adi LIKE '%.' || tur)
);
CREATE INDEX dekont_odeme_idx ON paket.dekont (odeme_id, olusma_at DESC);
CREATE INDEX dekont_ozet_idx ON paket.dekont (ozet_sha256);

CREATE TRIGGER dekont_degistirilemez BEFORE UPDATE OR DELETE ON paket.dekont FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER dekont_bosaltilamaz BEFORE TRUNCATE ON paket.dekont FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();

-- Uygulama rolunun odeme guncellemesi: yalniz acik durumlar arasi; finans.duzenle olmayan yalniz 'kontrol'e gecer ve ara_not yazamaz. INVOKER, sabit search_path.
-- DEFINER islevler sahip rolle calistigindan (current_user akademi_app degil) bu kilide takilmaz.
CREATE FUNCTION paket.odeme_app_durum_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE acik text[] := ARRAY['bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap'];
BEGIN
  IF current_user = 'akademi_app' THEN
    IF NOT (OLD.durum = ANY (acik) AND NEW.durum = ANY (acik)) THEN
      RAISE EXCEPTION 'odeme durumu uygulama rolunden yalniz acik durumlar arasinda degisir' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_app_durum';
    END IF;
    IF NOT ders.rls_izinli(ARRAY['finans.duzenle']) AND (NEW.durum <> 'kontrol' OR NEW.ara_not IS DISTINCT FROM OLD.ara_not) THEN
      RAISE EXCEPTION 'bu aktor odemeyi yalniz kontrole alabilir' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_app_durum';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER odeme_a_app_durum_kilidi BEFORE UPDATE ON paket.odeme FOR EACH ROW EXECUTE FUNCTION paket.odeme_app_durum_kilidi();

-- Izinler ---------------------------------------------------------------------------------------------------------------------------------------
INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('odeme.dekont.yukle',  'Personel: odemeye dekont yukleme'),
  ('odeme.kendi.dekont',  'Ogrenci: kendi odemesine dekont yukleme');
INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES
  ('super_yonetici', 'odeme.dekont.yukle'), ('yonetici', 'odeme.dekont.yukle'), ('finans', 'odeme.dekont.yukle'),
  ('ogrenci', 'odeme.kendi.dekont');

-- RLS ---------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE paket.dekont ENABLE ROW LEVEL SECURITY;
CREATE POLICY dekont_oku ON paket.dekont FOR SELECT
  USING (ders.rls_izinli(ARRAY['finans.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));
CREATE POLICY dekont_ekle ON paket.dekont FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));
-- odeme UPDATE politikasi (kolon yetkisi grants'ta): finans/dekont yukleyen personel ve ogrencinin KENDI odemesi; durum kisiti tetikleyicide.
CREATE POLICY odeme_guncelle ON paket.odeme FOR UPDATE
  USING (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id))
  WITH CHECK (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));
