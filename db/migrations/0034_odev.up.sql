-- 0034_odev (up)
-- Ders basina tek odev: ogretmen (ya da yonetim) yazar, dersin ogrencileri ve 18 yas alti ogrencinin velisi gorur. Tasarim: ekip/kararlar/18_tamamlama.md.
-- KAPSAM:
--  (1) ders.odev: oturum basina en cok bir satir (metin, istege bagli son tarih). Kaldirma yumusaktir (silindi_at).
--  (2) ders.odev_durumu: ogrencinin "yaptim" isareti. Not ya da puan YOK.
--  (3) Bildirim 'odev.verildi': ders basina aliciya bir kez (0026 tekrar anahtari); metin degisince yeniden gitmez.
-- GUVENLIK: Iki tabloya da uygulama rolunun HIC yetkisi yok; okuma ve yazma sahipligi denetleyen DEFINER islevlerden gecer.
--   Yazan: dersin ogretmeni (taslak ve iptal disinda) ya da takvim.duzenle. Isaretleyen: ogrencinin kendisi ya da 13 yas alti cocugun velisi. Gorme: ogrenci, bagli veli (18 yas alti).
--   Metin ogrenciye bildirimde gonderilmez, yalniz ders adi gider.
-- VERI ETKISI: Mevcut veri degismez; yeni tablolar bos. Para ve hak etkisi yok.
-- Geri alma (down): odevler ve isaretler KAYBOLUR. Once yedek alin.
-- Bagimlilik: 0013, 0014, 0019, 0026, 0028, 0032. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE TABLE ders.odev (
  oturum_id     uuid PRIMARY KEY REFERENCES ders.ders_oturumu (id),
  metin         text NOT NULL CHECK (length(btrim(metin)) BETWEEN 1 AND 2000),
  son_tarih     date,
  ekleyen_id    uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  guncelleme_at timestamptz NOT NULL DEFAULT now(),
  silindi_at    timestamptz
);
CREATE TABLE ders.odev_durumu (
  oturum_id     uuid NOT NULL REFERENCES ders.odev (oturum_id),
  ogrenci_id    uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  isaretleyen_id uuid NOT NULL REFERENCES kimlik.kullanici (id),
  yapildi_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (oturum_id, ogrenci_id)
);
CREATE INDEX odev_durumu_ogrenci_idx ON ders.odev_durumu (ogrenci_id);
-- Yetki verilmese de ikinci kilit: politika yok = hicbir satir.
ALTER TABLE ders.odev ENABLE ROW LEVEL SECURITY;
ALTER TABLE ders.odev_durumu ENABLE ROW LEVEL SECURITY;

-- Odev yazma: ders basina tek satir. Donus: true = yeni odev (ilk kez ya da kaldirildiktan sonra), false = metin/tarih degisti.
CREATE FUNCTION ders.odev_yaz(p_oturum uuid, p_metin text, p_son_tarih date) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  o ders.ders_oturumu%ROWTYPE;
  eski ders.odev%ROWTYPE;
  yeni boolean;
  kurs_ad text;
  k record;
BEGIN
  SELECT * INTO o FROM ders.ders_oturumu WHERE id = p_oturum FOR SHARE;
  IF NOT FOUND OR ders.rls_aktor() IS NULL OR NOT ((ders.rls_oturum_ogretmeni(p_oturum) AND o.durum <> 'taslak') OR ders.rls_izinli(ARRAY['takvim.duzenle'])) THEN
    RAISE EXCEPTION 'ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odev_bulunamadi';
  END IF;
  IF o.durum NOT IN ('yayinda', 'tamamlandi') THEN
    RAISE EXCEPTION 'bu derse odev verilemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'odev_uygun_degil';
  END IF;
  IF p_son_tarih IS NOT NULL AND (p_son_tarih < (o.baslangic_at AT TIME ZONE 'Europe/Istanbul')::date OR p_son_tarih > (o.baslangic_at AT TIME ZONE 'Europe/Istanbul')::date + 365) THEN
    RAISE EXCEPTION 'son tarih gecersiz' USING ERRCODE = 'check_violation', CONSTRAINT = 'odev_son_tarih';
  END IF;
  SELECT * INTO eski FROM ders.odev WHERE oturum_id = p_oturum FOR UPDATE;
  yeni := eski.oturum_id IS NULL OR eski.silindi_at IS NOT NULL;
  -- Kaldirilip yeniden verilen odev baska bir odevdir: eski isaretler tasinmaz.
  IF eski.silindi_at IS NOT NULL THEN DELETE FROM ders.odev_durumu WHERE oturum_id = p_oturum; END IF;
  INSERT INTO ders.odev (oturum_id, metin, son_tarih, ekleyen_id) VALUES (p_oturum, btrim(p_metin), p_son_tarih, ders.rls_aktor())
  ON CONFLICT (oturum_id) DO UPDATE SET metin = EXCLUDED.metin, son_tarih = EXCLUDED.son_tarih, ekleyen_id = EXCLUDED.ekleyen_id, guncelleme_at = now(), silindi_at = NULL;
  IF yeni THEN
    SELECT ku.ad INTO kurs_ad FROM ders.kurs ku WHERE ku.id = o.kurs_id;
    FOR k IN
      SELECT a.kullanici_id, a.veli, a.cocuk_ad, r.ogrenci_id FROM ders.randevu r CROSS JOIN LATERAL bildirim.ogrenci_alicilari(r.ogrenci_id) a
       WHERE r.oturum_id = p_oturum AND r.durum IN ('onaylandi', 'tamamlandi', 'katilmadi')
    LOOP
      PERFORM bildirim.gonder(k.kullanici_id, 'odev.verildi', 'Yeni ödev',
        CASE WHEN k.veli THEN left(k.cocuk_ad, 100) || ': ' ELSE '' END || left(kurs_ad, 200) || ' dersinin ödevi eklendi.'
          || CASE WHEN p_son_tarih IS NULL THEN '' ELSE ' Son tarih: ' || to_char(p_son_tarih, 'DD.MM.YYYY') || '.' END,
        CASE WHEN k.veli THEN '/cocuk-odevler' ELSE '/odevlerim' END,
        'oturum:' || p_oturum::text || CASE WHEN k.veli THEN ':' || k.ogrenci_id::text ELSE '' END);
    END LOOP;
  END IF;
  RETURN yeni;
END $$;

CREATE FUNCTION ders.odev_kaldir(p_oturum uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NULL OR NOT (ders.rls_oturum_ogretmeni(p_oturum) OR ders.rls_izinli(ARRAY['takvim.duzenle'])) THEN
    RAISE EXCEPTION 'ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odev_bulunamadi';
  END IF;
  UPDATE ders.odev SET silindi_at = clock_timestamp() WHERE oturum_id = p_oturum AND silindi_at IS NULL;
  RETURN FOUND;
END $$;

-- Ogretmen/yonetim gorunumu. Yetkisiz ya da olmayan ders: satir yok. Odev yoksa metin NULL.
CREATE FUNCTION ders.odev_oku(p_oturum uuid) RETURNS TABLE (verilebilir boolean, metin text, son_tarih date, guncelleme_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT o.durum IN ('yayinda', 'tamamlandi'), d.metin, d.son_tarih, d.guncelleme_at
    FROM ders.ders_oturumu o LEFT JOIN ders.odev d ON d.oturum_id = o.id AND d.silindi_at IS NULL
   WHERE o.id = p_oturum AND ((ders.rls_oturum_ogretmeni(p_oturum) AND o.durum <> 'taslak') OR ders.rls_izinli(ARRAY['takvim.goruntule']))
$$;
-- Kim yapti: yalniz dersin ogretmeni ve takvimi goren yonetim.
CREATE FUNCTION ders.odev_yapanlar(p_oturum uuid) RETURNS TABLE (ogrenci_id uuid, ad text, yapildi_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.ogrenci_id, btrim(op.ad || ' ' || op.soyad), od.yapildi_at
    FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
    LEFT JOIN ders.odev_durumu od ON od.oturum_id = r.oturum_id AND od.ogrenci_id = r.ogrenci_id
   WHERE r.oturum_id = p_oturum AND r.durum IN ('onaylandi', 'tamamlandi', 'katilmadi')
     AND (ders.rls_oturum_ogretmeni(p_oturum) OR ders.rls_izinli(ARRAY['randevu.goruntule']))
   ORDER BY op.ad, op.soyad, r.ogrenci_id
$$;

-- Ogrencinin odevleri: kendisi ya da 18 yas alti cocugun velisi. Son 180 gunun dersleri.
CREATE FUNCTION ders.ogrenci_odevleri(p_ogrenci uuid) RETURNS TABLE (oturum_id uuid, metin text, son_tarih date, yapildi_at timestamptz, isaretlenebilir boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.oturum_id, d.metin, d.son_tarih, od.yapildi_at, ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_randevu(p_ogrenci)
    FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id AND o.durum IN ('yayinda', 'tamamlandi')
    JOIN ders.odev d ON d.oturum_id = r.oturum_id AND d.silindi_at IS NULL
    LEFT JOIN ders.odev_durumu od ON od.oturum_id = d.oturum_id AND od.ogrenci_id = r.ogrenci_id
   WHERE r.ogrenci_id = p_ogrenci AND r.durum IN ('onaylandi', 'tamamlandi', 'katilmadi')
     AND o.baslangic_at > clock_timestamp() - interval '180 days'
     AND (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_baglisi(p_ogrenci))
$$;

CREATE FUNCTION ders.odev_isaretle(p_oturum uuid, p_ogrenci uuid, p_yapildi boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- FOR SHARE: kaldirma ile yarista silinmis odeve isaret kalmaz.
  PERFORM 1 FROM ders.odev WHERE oturum_id = p_oturum AND silindi_at IS NULL FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM ders.ogrenci_odevleri(p_ogrenci) x WHERE x.oturum_id = p_oturum AND x.isaretlenebilir) THEN
    RAISE EXCEPTION 'odev yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odev_bulunamadi';
  END IF;
  IF p_yapildi THEN
    INSERT INTO ders.odev_durumu (oturum_id, ogrenci_id, isaretleyen_id) VALUES (p_oturum, p_ogrenci, ders.rls_aktor()) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM ders.odev_durumu WHERE oturum_id = p_oturum AND ogrenci_id = p_ogrenci;
  END IF;
END $$;

REVOKE ALL ON FUNCTION ders.odev_yaz(uuid, text, date), ders.odev_kaldir(uuid), ders.odev_oku(uuid), ders.odev_yapanlar(uuid), ders.ogrenci_odevleri(uuid),
  ders.odev_isaretle(uuid, uuid, boolean) FROM PUBLIC;
