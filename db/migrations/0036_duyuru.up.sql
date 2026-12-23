-- 0036_duyuru (up)
-- Yonetimin toplu duyurusu: uygulama ici bildirim olarak gider. Tasarim: ekip/kararlar/18_tamamlama.md.
-- KAPSAM: bildirim.duyuru (yalniz ekleme, gonderim gecmisi) ve gonderim islevi. Alicilar gonderim aninda hesaplanir; sonradan katilan almaz. SMS/WhatsApp/e-posta YOK.
-- GUVENLIK: Gonderme bildirim.duzenle, gecmisi gorme bildirim.goruntule (yeni izin yok). Yetki islevde de aranir. Alici kimlikleri donmez, yalniz sayi doner.
--   Metin duz metindir; bildirimde baglanti olarak yorumlanmaz.
-- VERI ETKISI: Mevcut veri degismez; yeni tablo bos. Para ve hak etkisi yok.
-- Geri alma (down): duyuru gecmisi KAYBOLUR; alicilara giden bildirimler KALIR.
-- Bagimlilik: 0003, 0013, 0014, 0019, 0026. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE TABLE bildirim.duyuru (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baslik       text NOT NULL CHECK (length(btrim(baslik)) BETWEEN 3 AND 120),
  metin        text NOT NULL CHECK (length(btrim(metin)) BETWEEN 3 AND 500),
  hedef        text NOT NULL CHECK (hedef IN ('herkes', 'ogrenciler', 'veliler', 'ogretmenler', 'kurs')),
  kurs_id      uuid REFERENCES ders.kurs (id),
  alici_sayisi integer NOT NULL CHECK (alici_sayisi >= 1),
  gonderen_id  uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duyuru_kurs CHECK ((hedef = 'kurs') = (kurs_id IS NOT NULL))
);
CREATE INDEX duyuru_olusma_idx ON bildirim.duyuru (olusma_at DESC, id);
CREATE TRIGGER duyuru_degistirilemez BEFORE UPDATE OR DELETE ON bildirim.duyuru FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER duyuru_bosaltilamaz BEFORE TRUNCATE ON bildirim.duyuru FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
ALTER TABLE bildirim.duyuru ENABLE ROW LEVEL SECURITY;
CREATE POLICY duyuru_oku ON bildirim.duyuru FOR SELECT USING (ders.rls_izinli(ARRAY['bildirim.goruntule']));

-- Ic islev (uygulama rolune kapali). Yalniz aktif hesaplar; veli yalniz 18 yas alti cocugu varsa. Kurs: son 30 gunde ya da gelecekte bu kursta yer tutan randevusu olanlar ve velileri.
CREATE FUNCTION bildirim.duyuru_alicilari(p_hedef text, p_kurs uuid) RETURNS TABLE (kullanici_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH ogr AS (
    SELECT op.id, op.kullanici_id, op.dogum_tarihi FROM kisi.ogrenci_profili op
     WHERE op.silindi_at IS NULL AND op.hesap_durumu IN ('aktif', 'girissiz')
       AND (p_hedef <> 'kurs' OR EXISTS (
         SELECT 1 FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id
          WHERE r.ogrenci_id = op.id AND o.kurs_id = p_kurs AND o.durum IN ('yayinda', 'tamamlandi') AND o.bitis_at > clock_timestamp() - interval '30 days'
            AND r.durum IN ('onay_bekliyor', 'onaylandi', 'tamamlandi', 'katilmadi')))
  ), kisiler AS (
    SELECT ogr.kullanici_id FROM ogr WHERE p_hedef IN ('herkes', 'ogrenciler', 'kurs')
    UNION
    SELECT v.kullanici_id FROM ogr JOIN kisi.veli_ogrenci vo ON vo.ogrenci_id = ogr.id AND vo.bitis_at IS NULL JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
     WHERE p_hedef IN ('herkes', 'veliler', 'kurs') AND kisi.yas_sinifi(ogr.dogum_tarihi) <> 'yas_18_ustu'
    UNION
    SELECT p.kullanici_id FROM kisi.ogretmen_profili p WHERE p_hedef IN ('herkes', 'ogretmenler')
  )
  SELECT k.id FROM kisiler x JOIN kimlik.kullanici k ON k.id = x.kullanici_id AND k.durum = 'aktif'
$$;

CREATE FUNCTION bildirim.duyuru_alici_sayisi(p_hedef text, p_kurs uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN ders.rls_izinli(ARRAY['bildirim.duzenle']) THEN (SELECT count(*)::integer FROM bildirim.duyuru_alicilari(p_hedef, p_kurs)) END
$$;

CREATE FUNCTION bildirim.duyuru_gonder(p_baslik text, p_metin text, p_hedef text, p_kurs uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE yeni uuid; alicilar uuid[]; k uuid;
BEGIN
  IF NOT ders.rls_izinli(ARRAY['bildirim.duzenle']) THEN
    RAISE EXCEPTION 'yetki yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'duyuru_yetki';
  END IF;
  SELECT array_agg(a.kullanici_id) INTO alicilar FROM bildirim.duyuru_alicilari(p_hedef, p_kurs) a;
  IF alicilar IS NULL THEN
    RAISE EXCEPTION 'alici yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'duyuru_alici_yok';
  END IF;
  INSERT INTO bildirim.duyuru (baslik, metin, hedef, kurs_id, alici_sayisi, gonderen_id)
  VALUES (btrim(p_baslik), btrim(p_metin), p_hedef, p_kurs, array_length(alicilar, 1), ders.rls_aktor()) RETURNING id INTO yeni;
  FOREACH k IN ARRAY alicilar LOOP
    PERFORM bildirim.gonder(k, 'duyuru', btrim(p_baslik), btrim(p_metin), NULL, yeni::text);
  END LOOP;
  RETURN yeni;
END $$;

REVOKE ALL ON FUNCTION bildirim.duyuru_alicilari(text, uuid), bildirim.duyuru_alici_sayisi(text, uuid), bildirim.duyuru_gonder(text, text, text, uuid) FROM PUBLIC;
