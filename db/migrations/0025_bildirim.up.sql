-- 0025_bildirim (up)
-- Faz 3 dilim 1 (ekip/faz3/01_bildirim_cekirdegi.md; kullanici onayi 2026-11-27: yalniz uygulama ici, herkes alir). Kapi: sahiplik (RLS), tekrar gonderilmez.
-- KAPSAM: bildirim.bildirim (outbox + uygulama ici bildirim merkezi, kanal simdilik yalniz 'uygulama'); bildirim.gonder DEFINER islevi (worker/tetikleyici icin);
--   ilk uretici: ders oturumunun plani degisince (ders.ders_oturumu.plan_degisti_at) randevulu ogrencilere ve ogretmene bildirim (tetikleyici).
-- GUVENLIK: RLS - kullanici yalniz KENDI bildirimini okur ve yalniz okundu_at'ini yazar; baska kullanici adina uretim yalniz DEFINER islev (uygulama rolunde INSERT yetkisi ve politikasi yok).
--   Metin ve baslik sabit uzunluk sinirli; hedef_yol yalniz uygulama ici goreli yol (acik yonlendirme yok). Satir silinmez; okundu_at geri alinamaz.
-- FINANS/HAK ETKISI: YOK. Hak defteri, odeme ve DEFINER para kumesi degismez. Bildirim metni kisisel veri tasimaz (kurs adi + saat).
-- VERI ETKISI: Mevcut veri degismez. Yeni tablo bos; yalniz bu migrasyondan SONRAKI plan degisimleri bildirim uretir.
-- Geri alma (down): tetikleyici, islev ve tablo (tum bildirimler) silinir.
-- Bagimlilik: 0001, 0002, 0013, 0014, 0019 (ders.rls_aktor). Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE SCHEMA bildirim;

CREATE TABLE bildirim.bildirim (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alici_id        uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olay            text NOT NULL CHECK (olay ~ '^[a-z_]+([.][a-z_]+)*$' AND length(olay) <= 60),
  baslik          text NOT NULL CHECK (length(baslik) BETWEEN 1 AND 120),
  metin           text NOT NULL CHECK (length(metin) BETWEEN 1 AND 500),
  hedef_yol       text CHECK (hedef_yol IS NULL OR (hedef_yol ~ '^/[A-Za-z0-9/_-]*$' AND hedef_yol !~ '^//' AND length(hedef_yol) <= 200)),
  kanal           text NOT NULL DEFAULT 'uygulama' CHECK (kanal IN ('uygulama')),
  tekrar_anahtari text NOT NULL CHECK (length(tekrar_anahtari) BETWEEN 1 AND 120),
  olusma_at       timestamptz NOT NULL DEFAULT now(),
  okundu_at       timestamptz,
  -- Ayni olay ayni aliciya iki kez gitmez (PLAN 8).
  CONSTRAINT bildirim_tekrar_uq UNIQUE (alici_id, olay, tekrar_anahtari)
);
CREATE INDEX bildirim_alici_idx ON bildirim.bildirim (alici_id, olusma_at DESC, id);
CREATE INDEX bildirim_okunmamis_idx ON bildirim.bildirim (alici_id) WHERE okundu_at IS NULL;

-- Yalniz okundu_at yazilir ve geri alinamaz; baska kolon degistirilemez, satir silinemez (ikinci kilit; ilki kolon yetkisi).
CREATE FUNCTION bildirim.degistirilemez() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'bildirim silinemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'bildirim_silinemez';
  END IF;
  IF (NEW.id, NEW.alici_id, NEW.olay, NEW.baslik, NEW.metin, NEW.hedef_yol, NEW.kanal, NEW.tekrar_anahtari, NEW.olusma_at)
       IS DISTINCT FROM (OLD.id, OLD.alici_id, OLD.olay, OLD.baslik, OLD.metin, OLD.hedef_yol, OLD.kanal, OLD.tekrar_anahtari, OLD.olusma_at)
     OR (OLD.okundu_at IS NOT NULL AND NEW.okundu_at IS DISTINCT FROM OLD.okundu_at) THEN
    RAISE EXCEPTION 'bildirimde yalniz okundu_at ilk kez yazilabilir' USING ERRCODE = 'check_violation', CONSTRAINT = 'bildirim_degistirilemez';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bildirim_degistirilemez BEFORE UPDATE OR DELETE ON bildirim.bildirim FOR EACH ROW EXECUTE FUNCTION bildirim.degistirilemez();
CREATE TRIGGER bildirim_bosaltilamaz BEFORE TRUNCATE ON bildirim.bildirim FOR EACH STATEMENT EXECUTE FUNCTION bildirim.degistirilemez();

-- RLS -------------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE bildirim.bildirim ENABLE ROW LEVEL SECURITY;
CREATE POLICY bildirim_oku ON bildirim.bildirim FOR SELECT USING (alici_id = ders.rls_aktor());
-- INSERT politikasi YOK: uygulama rolu dogrudan bildirim yazamaz; uretim yalniz DEFINER bildirim.gonder (tetikleyici; worker icin EXECUTE dilim 2'de verilir).
CREATE POLICY bildirim_guncelle ON bildirim.bildirim FOR UPDATE USING (alici_id = ders.rls_aktor()) WITH CHECK (alici_id = ders.rls_aktor());

-- Tek uretim kapisi: ayni (alici, olay, tekrar_anahtari) ikinci kez yazilmaz. Donus: yeni id, tekrar ise NULL. DEFINER: tetikleyici ve worker, aktor yokken de yazar.
CREATE FUNCTION bildirim.gonder(p_alici uuid, p_olay text, p_baslik text, p_metin text, p_hedef text, p_tekrar text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE yeni uuid;
BEGIN
  INSERT INTO bildirim.bildirim (alici_id, olay, baslik, metin, hedef_yol, tekrar_anahtari)
  VALUES (p_alici, p_olay, p_baslik, p_metin, p_hedef, p_tekrar)
  ON CONFLICT (alici_id, olay, tekrar_anahtari) DO NOTHING
  RETURNING id INTO yeni;
  RETURN yeni;
END $$;
REVOKE ALL ON FUNCTION bildirim.gonder(uuid, text, text, text, text, text) FROM PUBLIC;

-- Ilk uretici: yayindaki dersin plani (saat/ogretmen) degisti -> randevulu ogrencilere (girisli hesabi olanlar) ve ogretmene.
CREATE FUNCTION bildirim.ders_plani_degisti() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kurs_ad text; metin text; tekrar text; k uuid;
BEGIN
  SELECT ku.ad INTO kurs_ad FROM ders.kurs ku WHERE ku.id = NEW.kurs_id;
  metin := left(kurs_ad, 200) || ' dersi ' || to_char(NEW.baslangic_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' için güncellendi.';
  tekrar := NEW.id::text || ':' || (extract(epoch FROM NEW.plan_degisti_at) * 1000)::bigint::text;
  FOR k IN
    SELECT DISTINCT op.kullanici_id FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
     WHERE r.oturum_id = NEW.id AND r.durum IN ('onay_bekliyor', 'onaylandi') AND op.kullanici_id IS NOT NULL
  LOOP
    PERFORM bildirim.gonder(k, 'ders.plan_degisti', 'Ders saati değişti', metin, '/randevularim', tekrar);
  END LOOP;
  FOR k IN SELECT p.kullanici_id FROM kisi.ogretmen_profili p WHERE p.id = NEW.ogretmen_id LOOP
    PERFORM bildirim.gonder(k, 'ders.plan_degisti', 'Ders planı değişti', metin, '/program', tekrar);
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER ders_oturumu_z_bildirim AFTER UPDATE OF plan_degisti_at ON ders.ders_oturumu
  FOR EACH ROW WHEN (NEW.plan_degisti_at IS NOT NULL AND NEW.plan_degisti_at IS DISTINCT FROM OLD.plan_degisti_at AND NEW.durum = 'yayinda')
  EXECUTE FUNCTION bildirim.ders_plani_degisti();
