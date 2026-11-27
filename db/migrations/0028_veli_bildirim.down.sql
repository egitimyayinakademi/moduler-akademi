-- 0028_veli_bildirim (down)
-- VERI ETKISI: islevler 0026/0027 hallerine doner (veliye bildirim uretimi durur); uretilmis bildirimler KALIR. Yardimci islev silinir.
CREATE OR REPLACE FUNCTION bildirim.ders_plani_degisti() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

CREATE OR REPLACE FUNCTION bildirim.ders_hatirlatmalari_uret() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE saatler integer[]; i integer; h integer; alt integer; n integer := 0; o record; k record; yeni uuid; tekrar text; metin text;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT e::integer ORDER BY e::integer DESC), ARRAY[24, 1]) INTO saatler
    FROM sistem.ayar a, jsonb_array_elements_text(a.deger) e
   WHERE a.anahtar = 'hatirlatma.saat' AND jsonb_typeof(a.deger) = 'array' AND e ~ '^[0-9]{1,3}$' AND e::integer > 0;
  FOR i IN 1 .. COALESCE(array_length(saatler, 1), 0) LOOP
    h := saatler[i];
    alt := COALESCE(saatler[i + 1], 0);
    FOR o IN
      SELECT d.id, d.baslangic_at, d.ogretmen_id, ku.ad AS kurs_ad FROM ders.ders_oturumu d JOIN ders.kurs ku ON ku.id = d.kurs_id
       WHERE d.durum = 'yayinda'
         AND now() >= d.baslangic_at - make_interval(hours => h) AND now() < d.baslangic_at - make_interval(hours => alt)
       ORDER BY d.baslangic_at, d.id
    LOOP
      tekrar := 'oturum:' || o.id::text || ':' || h::text || ':' || (extract(epoch FROM o.baslangic_at))::bigint::text;
      metin := left(o.kurs_ad, 200) || ' dersi ' || to_char(o.baslangic_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' saatinde başlayacak.';
      FOR k IN
        SELECT DISTINCT op.kullanici_id FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
         WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor', 'onaylandi') AND op.kullanici_id IS NOT NULL
           AND r.olusma_at <= o.baslangic_at - make_interval(hours => h)
      LOOP
        yeni := bildirim.gonder(k.kullanici_id, 'ders.hatirlatma', 'Ders hatırlatması', metin, '/randevularim', tekrar);
        IF yeni IS NOT NULL THEN n := n + 1; END IF;
      END LOOP;
      -- Ogretmen: yalniz dolu derste (bos sinifa hatirlatma gitmez).
      IF EXISTS (SELECT 1 FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor', 'onaylandi')) THEN
        FOR k IN SELECT p.kullanici_id FROM kisi.ogretmen_profili p WHERE p.id = o.ogretmen_id LOOP
          yeni := bildirim.gonder(k.kullanici_id, 'ders.hatirlatma', 'Ders hatırlatması', metin, '/program', tekrar);
          IF yeni IS NOT NULL THEN n := n + 1; END IF;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION bildirim.hak_bitis_uyarilari_uret() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE gunler integer[]; i integer; g integer; alt integer; n integer := 0; p record; yeni uuid; tekrar text; metin text;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT e::integer ORDER BY e::integer DESC), ARRAY[7, 1]) INTO gunler
    FROM sistem.ayar a, jsonb_array_elements_text(a.deger) e
   WHERE a.anahtar = 'hak.bitis_bildirim_gun' AND jsonb_typeof(a.deger) = 'array' AND e ~ '^[0-9]{1,2}$' AND e::integer > 0;
  FOR i IN 1 .. COALESCE(array_length(gunler, 1), 0) LOOP
    g := gunler[i];
    alt := COALESCE(gunler[i + 1], 0);
    FOR p IN
      SELECT h.ogrenci_paketi_id, h.bakiye, h.bitis_at, op.kullanici_id FROM paket.kullanilabilir_hak h JOIN kisi.ogrenci_profili op ON op.id = h.ogrenci_id
       WHERE op.kullanici_id IS NOT NULL
         AND now() >= h.bitis_at - make_interval(days => g) AND now() < h.bitis_at - make_interval(days => alt)
       ORDER BY h.bitis_at, h.ogrenci_paketi_id
    LOOP
      tekrar := 'paket:' || p.ogrenci_paketi_id::text || ':' || g::text;
      metin := p.bakiye::text || ' ders hakkınız ' || to_char(p.bitis_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY') || ' tarihinde sona erecek.';
      yeni := bildirim.gonder(p.kullanici_id, 'hak.bitiyor', 'Ders hakkınızın süresi doluyor', metin, '/haklarim', tekrar);
      IF yeni IS NOT NULL THEN n := n + 1; END IF;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION bildirim.iptal_olayi_ogrenciye() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k uuid; kurs_ad text; bas timestamptz;
BEGIN
  SELECT op.kullanici_id, ku.ad, d.baslangic_at INTO k, kurs_ad, bas
    FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id JOIN ders.ders_oturumu d ON d.id = r.oturum_id JOIN ders.kurs ku ON ku.id = d.kurs_id
   WHERE r.id = NEW.randevu_id;
  IF k IS NOT NULL THEN
    PERFORM bildirim.gonder(k, 'ders.iptal', 'Dersiniz iptal edildi',
      left(kurs_ad, 200) || ' dersi (' || to_char(bas AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ') iptal edildi. Hakkınızla ilgili bilgiyi Paketlerim ekranında görebilirsiniz.',
      '/haklarim', 'iptal:' || NEW.id::text);
  END IF;
  RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS bildirim.ogrenci_alicilari(uuid);
