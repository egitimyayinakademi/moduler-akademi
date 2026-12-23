-- 0033_yasal_metin_ders_kaydi (up)
-- KVKK aydinlatma metni ve ders kaydi izni metni (yonetimden girilir, BOS baslar); ders kaydi baglantisi (PLAN 13 [KARAR]). Tasarim: ekip/kararlar/17_veli_kvkk_kayit.md.
-- KAPSAM:
--  (1) kimlik.yasal_metin: surumlu, yalniz ekleme. Tur 'aydinlatma' (bilgilendirme, onay DEGIL) ve 'ders_kaydi_rizasi' (acik riza metni). Metin uydurulmaz: tablo bos baslar;
--      aydinlatma bosken ekranda hicbir sey cikmaz, riza metni bosken ders kaydi ozelligi kapalidir.
--  (2) kimlik.metin_onayi: yalniz ekleme. 'okudum' (aydinlatma), 'verildi'/'geri_alindi' (kayit izni). Kayit iznini 18+ ogrenci kendisi, 18 yas alti icin velisi verir.
--      Gecerli izin: ogrencinin SON karari 'verildi' ve GUNCEL metin surumune ait; 18 yasini dolduran ogrencide velinin eski izni gecersizdir (kendisi verir).
--  (3) ders.ders_kaydi: ders basina tek baglanti (Zoom/Google Drive). Video platformda TUTULMAZ. Ders bitiminden 30 gun sonra baglanti silinir (gunluk is); video bulutta elle silinir.
-- GUVENLIK: ders_kaydi tablosuna uygulama rolunun HIC yetkisi yok; her sey sahipligi, izni ve sureyi denetleyen DEFINER islevlerden gecer. Baglanti yalniz derse katilan ogrenciye ya da
--   18 yas alti ogrencinin velisine, istek aninda verilir; katilimcilardan BIRININ izni bile gecersizse kimseye verilmez. Denetime baglanti yazilmaz.
--   Izni eksik ogrencinin KIMLIGI donmez, yalniz sayi doner.
-- VERI ETKISI: Mevcut veri degismez; yeni tablolar bos. Para ve hak etkisi yok.
-- Geri alma (down): tablolar ve islevler silinir; girilen metinler, okundu ve izin kayitlari ile kayit baglantilari KAYBOLUR. Once yedek alin.
-- Bagimlilik: 0002, 0003, 0007, 0013, 0014, 0019. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- 1) Metinler ------------------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE kimlik.yasal_metin (
  tur         text NOT NULL CHECK (tur IN ('aydinlatma', 'ders_kaydi_rizasi')),
  surum       integer NOT NULL CHECK (surum >= 1),
  metin       text NOT NULL CHECK (length(btrim(metin)) BETWEEN 20 AND 60000),
  ekleyen_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tur, surum)
);
CREATE TRIGGER yasal_metin_degistirilemez BEFORE UPDATE OR DELETE ON kimlik.yasal_metin FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER yasal_metin_bosaltilamaz BEFORE TRUNCATE ON kimlik.yasal_metin FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
ALTER TABLE kimlik.yasal_metin ENABLE ROW LEVEL SECURITY;
CREATE POLICY yasal_metin_oku ON kimlik.yasal_metin FOR SELECT USING (true); -- girissiz sayfada da gosterilir
CREATE POLICY yasal_metin_ekle ON kimlik.yasal_metin FOR INSERT WITH CHECK (ders.rls_izinli(ARRAY['ayar.duzenle']) AND ekleyen_id = ders.rls_aktor());

CREATE FUNCTION kimlik.yasal_metin_surumu(p_tur text) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT max(surum) FROM kimlik.yasal_metin WHERE tur = p_tur
$$;

-- 2) Okundu ve izin kayitlari ----------------------------------------------------------------------------------------------------------------------------
CREATE TABLE kimlik.metin_onayi (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tur           text NOT NULL,
  surum         integer NOT NULL,
  kullanici_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  ogrenci_id    uuid REFERENCES kisi.ogrenci_profili (id),
  karar         text NOT NULL,
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT metin_onayi_metin_fk FOREIGN KEY (tur, surum) REFERENCES kimlik.yasal_metin (tur, surum),
  CONSTRAINT metin_onayi_bicim CHECK (
    (tur = 'aydinlatma' AND karar = 'okudum' AND ogrenci_id IS NULL) OR
    (tur = 'ders_kaydi_rizasi' AND karar IN ('verildi', 'geri_alindi') AND ogrenci_id IS NOT NULL))
);
CREATE UNIQUE INDEX metin_onayi_okudum_uq ON kimlik.metin_onayi (kullanici_id, surum) WHERE tur = 'aydinlatma';
CREATE INDEX metin_onayi_ogrenci_idx ON kimlik.metin_onayi (ogrenci_id, id DESC) WHERE tur = 'ders_kaydi_rizasi';
CREATE TRIGGER metin_onayi_degistirilemez BEFORE UPDATE OR DELETE ON kimlik.metin_onayi FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER metin_onayi_bosaltilamaz BEFORE TRUNCATE ON kimlik.metin_onayi FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
ALTER TABLE kimlik.metin_onayi ENABLE ROW LEVEL SECURITY;
CREATE POLICY metin_onayi_oku ON kimlik.metin_onayi FOR SELECT
  USING (kullanici_id = ders.rls_aktor() OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));

-- Kayit izni verebilecek kisi: 18+ ogrencinin kendisi, 18 yas alti ogrencinin bagli velisi.
CREATE FUNCTION kimlik.kayit_izni_verebilir(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT ders.rls_veli_baglisi(p_ogrenci) OR (ders.rls_ogrenci_kendisi(p_ogrenci)
    AND EXISTS (SELECT 1 FROM kisi.ogrenci_profili o WHERE o.id = p_ogrenci AND kisi.yas_sinifi(o.dogum_tarihi) = 'yas_18_ustu'))
$$;

-- Tek yazim yolu. Yalniz GUNCEL surum onaylanir (ekranda eski metin acik kalmis olabilir). false: degisiklik yok (ayni karar zaten gecerli).
CREATE FUNCTION kimlik.metin_onayla(p_tur text, p_surum integer, p_ogrenci uuid, p_karar text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  son kimlik.metin_onayi%ROWTYPE;
BEGIN
  IF aktor IS NULL OR (p_tur = 'ders_kaydi_rizasi' AND NOT COALESCE(kimlik.kayit_izni_verebilir(p_ogrenci), false)) THEN
    RAISE EXCEPTION 'onay yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'metin_onayi_bulunamadi';
  END IF;
  -- Geri alma metin surumunden bagimsizdir: kisi istedigi an vazgecer.
  IF p_karar <> 'geri_alindi' AND p_surum IS DISTINCT FROM kimlik.yasal_metin_surumu(p_tur) THEN
    RAISE EXCEPTION 'metin guncel degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'metin_onayi_surum';
  END IF;
  IF p_tur = 'aydinlatma' THEN
    INSERT INTO kimlik.metin_onayi (tur, surum, kullanici_id, karar) VALUES (p_tur, p_surum, aktor, p_karar) ON CONFLICT DO NOTHING;
    RETURN FOUND;
  END IF;
  PERFORM 1 FROM kisi.ogrenci_profili WHERE id = p_ogrenci FOR NO KEY UPDATE; -- ayni ogrenci icin kararlar siralanir
  SELECT * INTO son FROM kimlik.metin_onayi WHERE tur = p_tur AND ogrenci_id = p_ogrenci ORDER BY id DESC LIMIT 1;
  IF p_karar = 'geri_alindi' THEN
    IF son.karar IS DISTINCT FROM 'verildi' THEN RETURN false; END IF;
    INSERT INTO kimlik.metin_onayi (tur, surum, kullanici_id, ogrenci_id, karar) VALUES (p_tur, son.surum, aktor, p_ogrenci, p_karar);
    RETURN true;
  END IF;
  IF son.karar = 'verildi' AND son.surum = p_surum AND son.kullanici_id = aktor THEN RETURN false; END IF;
  INSERT INTO kimlik.metin_onayi (tur, surum, kullanici_id, ogrenci_id, karar) VALUES (p_tur, p_surum, aktor, p_ogrenci, p_karar);
  RETURN true;
END $$;

-- Ic islev (uygulama rolune acik DEGIL): ogrencinin kayit izni su an gecerli mi.
CREATE FUNCTION kimlik.kayit_izni_gecerli(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE((
    SELECT m.karar = 'verildi' AND m.surum = kimlik.yasal_metin_surumu('ders_kaydi_rizasi')
           AND ((kisi.yas_sinifi(o.dogum_tarihi) = 'yas_18_ustu') = (m.kullanici_id IS NOT DISTINCT FROM o.kullanici_id))
      FROM kimlik.metin_onayi m JOIN kisi.ogrenci_profili o ON o.id = m.ogrenci_id
     WHERE m.tur = 'ders_kaydi_rizasi' AND m.ogrenci_id = p_ogrenci
     ORDER BY m.id DESC LIMIT 1), false)
$$;

-- 3) Ders kaydi ----------------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE ders.ders_kaydi (
  oturum_id    uuid PRIMARY KEY REFERENCES ders.ders_oturumu (id),
  baglanti     text CHECK (length(baglanti) <= 500 AND baglanti ~ '^https://(([a-z0-9-]+[.])*zoom[.]us|drive[.]google[.]com)/[^[:space:]]+$'),
  ekleyen_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  eklenme_at   timestamptz NOT NULL DEFAULT now(),
  bitis_at     timestamptz NOT NULL,
  silinme_at   timestamptz,
  CONSTRAINT ders_kaydi_butun CHECK ((baglanti IS NULL) = (silinme_at IS NOT NULL))
);
CREATE INDEX ders_kaydi_bitis_idx ON ders.ders_kaydi (bitis_at) WHERE baglanti IS NOT NULL;
ALTER TABLE ders.ders_kaydi ENABLE ROW LEVEL SECURITY; -- politika yok: yalniz DEFINER islevler

-- Ic islev: izni gecersiz katilimci sayisi. Derse gelmeyen (katilmadi) ve iptal/telafi sayilmaz.
CREATE FUNCTION ders.kayit_izni_eksik(p_oturum uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::int FROM ders.randevu r
   WHERE r.oturum_id = p_oturum AND r.durum IN ('onay_bekliyor', 'onaylandi', 'tamamlandi') AND NOT kimlik.kayit_izni_gecerli(r.ogrenci_id)
$$;

-- Ogretmen/yonetim gorunumu. Yetkisiz ya da olmayan derste satir donmez (404). Baglanti degeri donmez.
CREATE FUNCTION ders.kayit_durumu(p_oturum uuid)
RETURNS TABLE (katilimci integer, izin_eksik integer, metin_var boolean, kayit_var boolean, bitis_at timestamptz, basladi boolean, sure_gecti boolean, uygun_durum boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT (SELECT count(*)::int FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor', 'onaylandi', 'tamamlandi')),
         ders.kayit_izni_eksik(o.id), kimlik.yasal_metin_surumu('ders_kaydi_rizasi') IS NOT NULL,
         COALESCE(k.baglanti IS NOT NULL AND k.bitis_at > clock_timestamp(), false), o.bitis_at + interval '30 days',
         o.baslangic_at <= clock_timestamp(), o.bitis_at + interval '30 days' <= clock_timestamp(), o.durum IN ('yayinda', 'tamamlandi')
    FROM ders.ders_oturumu o LEFT JOIN ders.ders_kaydi k ON k.oturum_id = o.id
   WHERE o.id = p_oturum AND ((ders.rls_oturum_ogretmeni(o.id) AND o.durum <> 'taslak') OR ders.rls_izinli(ARRAY['takvim.goruntule']))
$$;

CREATE FUNCTION ders.ders_kaydi_yaz(p_oturum uuid, p_baglanti text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  o ders.ders_oturumu%ROWTYPE;
  simdi timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO o FROM ders.ders_oturumu WHERE id = p_oturum FOR SHARE;
  IF NOT FOUND OR ders.rls_aktor() IS NULL OR NOT ((ders.rls_oturum_ogretmeni(p_oturum) AND o.durum <> 'taslak') OR ders.rls_izinli(ARRAY['takvim.duzenle'])) THEN
    RAISE EXCEPTION 'ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ders_kaydi_bulunamadi';
  END IF;
  IF o.durum NOT IN ('yayinda', 'tamamlandi') OR o.baslangic_at > simdi OR o.bitis_at + interval '30 days' <= simdi
     OR NOT EXISTS (SELECT 1 FROM ders.randevu WHERE oturum_id = p_oturum AND durum IN ('onaylandi', 'tamamlandi')) THEN
    RAISE EXCEPTION 'bu derse kayit eklenemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'ders_kaydi_uygun_degil';
  END IF;
  IF ders.kayit_izni_eksik(p_oturum) > 0 THEN
    RAISE EXCEPTION 'kayit izni eksik' USING ERRCODE = 'check_violation', CONSTRAINT = 'ders_kaydi_izin_eksik';
  END IF;
  INSERT INTO ders.ders_kaydi (oturum_id, baglanti, ekleyen_id, bitis_at) VALUES (p_oturum, p_baglanti, ders.rls_aktor(), o.bitis_at + interval '30 days')
  ON CONFLICT (oturum_id) DO UPDATE SET baglanti = EXCLUDED.baglanti, ekleyen_id = EXCLUDED.ekleyen_id, eklenme_at = now(), bitis_at = EXCLUDED.bitis_at, silinme_at = NULL;
END $$;

CREATE FUNCTION ders.ders_kaydi_kaldir(p_oturum uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NULL OR NOT (ders.rls_oturum_ogretmeni(p_oturum) OR ders.rls_izinli(ARRAY['takvim.duzenle'])) THEN
    RAISE EXCEPTION 'ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ders_kaydi_bulunamadi';
  END IF;
  UPDATE ders.ders_kaydi SET baglanti = NULL, silinme_at = clock_timestamp() WHERE oturum_id = p_oturum AND baglanti IS NOT NULL;
  RETURN FOUND;
END $$;

-- Ogrenci/veli: kayit su an izlenebiliyorsa baglanti, degilse NULL. Sahiplik, katilim, sure ve TUM katilimcilarin izni burada denetlenir.
CREATE FUNCTION ders.ders_kaydi_ac(p_randevu uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.baglanti FROM ders.randevu r JOIN ders.ders_kaydi k ON k.oturum_id = r.oturum_id
   WHERE r.id = p_randevu AND r.durum IN ('onaylandi', 'tamamlandi') AND k.baglanti IS NOT NULL AND k.bitis_at > clock_timestamp()
     AND (ders.rls_ogrenci_kendisi(r.ogrenci_id) OR ders.rls_veli_baglisi(r.ogrenci_id)) AND ders.kayit_izni_eksik(r.oturum_id) = 0
$$;
-- Liste alanlari: kaydin son izleme ani (izlenemiyorsa NULL) ve "bu ders kaydedilebilir" uyarisi. Baglanti donmez.
CREATE FUNCTION ders.ders_kaydi_bitisi(p_randevu uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.bitis_at FROM ders.randevu r JOIN ders.ders_kaydi k ON k.oturum_id = r.oturum_id WHERE r.id = p_randevu AND ders.ders_kaydi_ac(p_randevu) IS NOT NULL
$$;
CREATE FUNCTION ders.kayit_alinabilir(p_randevu uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id
    WHERE r.id = p_randevu AND r.durum = 'onaylandi' AND o.durum = 'yayinda' AND o.bitis_at > clock_timestamp()
      AND (ders.rls_ogrenci_kendisi(r.ogrenci_id) OR ders.rls_veli_baglisi(r.ogrenci_id)) AND ders.kayit_izni_eksik(o.id) = 0)
$$;

-- Gunluk is (worker): suresi dolan baglantilari siler. Argumansiz, idempotent. Donus: silinen sayisi.
CREATE FUNCTION ders.ders_kayitlarini_temizle() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer;
BEGIN
  UPDATE ders.ders_kaydi SET baglanti = NULL, silinme_at = clock_timestamp() WHERE baglanti IS NOT NULL AND bitis_at <= clock_timestamp();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION kimlik.yasal_metin_surumu(text), kimlik.kayit_izni_verebilir(uuid), kimlik.metin_onayla(text, integer, uuid, text), kimlik.kayit_izni_gecerli(uuid),
  ders.kayit_izni_eksik(uuid), ders.kayit_durumu(uuid), ders.ders_kaydi_yaz(uuid, text), ders.ders_kaydi_kaldir(uuid), ders.ders_kaydi_ac(uuid), ders.ders_kaydi_bitisi(uuid),
  ders.kayit_alinabilir(uuid), ders.ders_kayitlarini_temizle() FROM PUBLIC;
