-- 0035_bekleme_listesi (up)
-- Dolu ders icin bekleme listesi. Tasarim: ekip/kararlar/18_tamamlama.md.
-- KAPSAM: ders.bekleme (ders + ogrenci basina tek satir, gecici kayit); gir/cik/oku islevleri; worker'in cagirdigi bildirim.bekleme_bildir.
--   Yer acilinca bekleyenlerin HEPSINE bildirim gider, yeri ilk alan alir. Randevu OTOMATIK alinmaz, hak DUSMEZ. Ders yeniden dolarsa bildirim durumu sifirlanir; sonraki
--   bosalmada yine haber verilir. Randevu alan ogrencinin satiri tetikleyiciyle silinir; kapanisi gecen ya da iptal olan dersin satirlarini worker siler.
-- GUVENLIK: Tabloya uygulama rolunun HIC yetkisi yok. Giren: ogrencinin kendisi ya da 13 yas alti cocugun velisi (0032). Bildirim yalniz ekleyen kisiye gider ve
--   o anda hala alici ise (0028 ogrenci_alicilari). Bekleyenlerin adini yalniz randevu.goruntule gorur; ogrenci sayi bile gormez.
-- VERI ETKISI: Mevcut veri degismez; yeni tablo bos. Para ve hak etkisi yok.
-- Geri alma (down): bekleme kayitlari KAYBOLUR.
-- Bagimlilik: 0013, 0014, 0019, 0026, 0028, 0032. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE TABLE ders.bekleme (
  oturum_id     uuid NOT NULL REFERENCES ders.ders_oturumu (id),
  ogrenci_id    uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  ekleyen_id    uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at     timestamptz NOT NULL DEFAULT now(),
  bildirildi_at timestamptz,
  PRIMARY KEY (oturum_id, ogrenci_id)
);
CREATE INDEX bekleme_ogrenci_idx ON ders.bekleme (ogrenci_id);
ALTER TABLE ders.bekleme ENABLE ROW LEVEL SECURITY; -- politika yok = hicbir satir

CREATE FUNCTION ders.bekleme_gir(p_oturum uuid, p_ogrenci uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE o ders.ders_oturumu%ROWTYPE;
BEGIN
  IF ders.rls_aktor() IS NULL OR NOT (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_randevu(p_ogrenci)) THEN
    RAISE EXCEPTION 'ogrenci yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_bulunamadi';
  END IF;
  -- Profil kilidi: 10 kaydi asmayan sinir paralel istekte de tutar.
  PERFORM 1 FROM kisi.ogrenci_profili WHERE id = p_ogrenci FOR NO KEY UPDATE;
  SELECT * INTO o FROM ders.ders_oturumu WHERE id = p_oturum FOR SHARE;
  IF NOT FOUND OR o.durum = 'taslak' THEN
    RAISE EXCEPTION 'ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_bulunamadi';
  END IF;
  IF o.durum <> 'yayinda' OR o.rezervasyon_kapanis_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'ders randevuya kapali' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_kapali';
  END IF;
  IF EXISTS (SELECT 1 FROM ders.randevu r WHERE r.oturum_id = p_oturum AND r.ogrenci_id = p_ogrenci AND r.durum IN ('onay_bekliyor', 'onaylandi', 'tamamlandi', 'katilmadi')) THEN
    RAISE EXCEPTION 'zaten randevu var' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_randevu_var';
  END IF;
  IF ders.yer_tutan_sayisi(p_oturum) < o.max_kontenjan THEN
    RAISE EXCEPTION 'derste yer var' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_yer_var';
  END IF;
  IF (SELECT count(*) FROM ders.bekleme b WHERE b.ogrenci_id = p_ogrenci AND b.oturum_id <> p_oturum) >= 10 THEN
    RAISE EXCEPTION 'bekleme siniri' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_sinir';
  END IF;
  INSERT INTO ders.bekleme (oturum_id, ogrenci_id, ekleyen_id) VALUES (p_oturum, p_ogrenci, ders.rls_aktor()) ON CONFLICT DO NOTHING;
END $$;

CREATE FUNCTION ders.bekleme_cik(p_oturum uuid, p_ogrenci uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NULL OR NOT (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_randevu(p_ogrenci)) THEN
    RAISE EXCEPTION 'ogrenci yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'bekleme_bulunamadi';
  END IF;
  DELETE FROM ders.bekleme WHERE oturum_id = p_oturum AND ogrenci_id = p_ogrenci;
  RETURN FOUND;
END $$;

-- Ders Bul listesi icin: ogrencinin bekledigi dersler.
CREATE FUNCTION ders.beklenen_dersler(p_ogrenci uuid) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.oturum_id FROM ders.bekleme b WHERE b.ogrenci_id = p_ogrenci AND (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_randevu(p_ogrenci))
$$;
-- Yonetim: bekleyenler, giris sirasiyla.
CREATE FUNCTION ders.bekleyenler(p_oturum uuid) RETURNS TABLE (ogrenci_id uuid, ad text, olusma_at timestamptz, bildirildi_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.ogrenci_id, btrim(op.ad || ' ' || op.soyad), b.olusma_at, b.bildirildi_at
    FROM ders.bekleme b JOIN kisi.ogrenci_profili op ON op.id = b.ogrenci_id
   WHERE b.oturum_id = p_oturum AND ders.rls_izinli(ARRAY['randevu.goruntule']) ORDER BY b.olusma_at, b.ogrenci_id
$$;

-- Randevu alinca bekleme biter (ogrenci, veli ya da yonetim almis olabilir).
CREATE FUNCTION ders.bekleme_kapat() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  DELETE FROM ders.bekleme WHERE oturum_id = NEW.oturum_id AND ogrenci_id = NEW.ogrenci_id;
  RETURN NULL;
END $$;
CREATE TRIGGER randevu_z_bekleme AFTER INSERT ON ders.randevu FOR EACH ROW EXECUTE FUNCTION ders.bekleme_kapat();

-- Worker (dakikada bir, ders hatirlatma isiyle ayni turda). Argumansiz, idempotent. Donus: yeni bildirim sayisi.
CREATE FUNCTION bildirim.bekleme_bildir() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer := 0; b record; a record; an timestamptz := clock_timestamp();
BEGIN
  DELETE FROM ders.bekleme x USING ders.ders_oturumu o WHERE o.id = x.oturum_id AND (o.durum IN ('iptal', 'tamamlandi') OR o.rezervasyon_kapanis_at <= an
    -- Ayni anda hem listeye girip hem randevu alan ogrenci (tetikleyici o satiri goremez).
    OR EXISTS (SELECT 1 FROM ders.randevu r WHERE r.oturum_id = x.oturum_id AND r.ogrenci_id = x.ogrenci_id AND r.durum IN ('onay_bekliyor', 'onaylandi')));
  -- Yeniden dolan ders: sonraki bosalmada yine haber verilir.
  UPDATE ders.bekleme x SET bildirildi_at = NULL FROM ders.ders_oturumu o
   WHERE o.id = x.oturum_id AND x.bildirildi_at IS NOT NULL AND ders.yer_tutan_sayisi(o.id) >= o.max_kontenjan;
  FOR b IN
    SELECT x.oturum_id, x.ogrenci_id, x.ekleyen_id, o.baslangic_at, ku.ad AS kurs_ad
      FROM ders.bekleme x JOIN ders.ders_oturumu o ON o.id = x.oturum_id JOIN ders.kurs ku ON ku.id = o.kurs_id
     WHERE x.bildirildi_at IS NULL AND o.durum = 'yayinda' AND o.rezervasyon_kapanis_at > an AND ders.yer_tutan_sayisi(o.id) < o.max_kontenjan
     ORDER BY x.oturum_id, x.olusma_at FOR UPDATE OF x SKIP LOCKED
  LOOP
    UPDATE ders.bekleme SET bildirildi_at = an WHERE oturum_id = b.oturum_id AND ogrenci_id = b.ogrenci_id;
    FOR a IN SELECT * FROM bildirim.ogrenci_alicilari(b.ogrenci_id) s WHERE s.kullanici_id = b.ekleyen_id LOOP
      IF bildirim.gonder(a.kullanici_id, 'bekleme.yer_acildi', 'Beklediğiniz derste yer açıldı',
        CASE WHEN a.veli THEN left(a.cocuk_ad, 100) || ': ' ELSE '' END || left(b.kurs_ad, 200) || ', ' || to_char(b.baslangic_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI')
          || '. Yeri ilk alan kazanır, almak için Ders Bul ekranını açın.',
        CASE WHEN a.veli THEN '/cocuk-ders-bul' ELSE '/ders-bul' END,
        left(b.oturum_id::text || ':' || b.ogrenci_id::text || ':' || (extract(epoch FROM an) * 1000)::bigint::text, 120)) IS NOT NULL THEN n := n + 1; END IF;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION ders.bekleme_gir(uuid, uuid), ders.bekleme_cik(uuid, uuid), ders.beklenen_dersler(uuid), ders.bekleyenler(uuid), ders.bekleme_kapat(), bildirim.bekleme_bildir() FROM PUBLIC;
