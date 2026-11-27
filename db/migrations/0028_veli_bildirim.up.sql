-- 0028_veli_bildirim (up)
-- Faz 3 dilim 4 (ekip/faz3/04_veli_paneli.md; kullanici karari 2026-11-27: veli ders programi, devam ve odeme durumunu gorur). KAPSAM: ogrencinin ders bildirimleri
--   (plan degisti, hatirlatma, iptal, hak bitis uyarisi) 18 yas alti ogrencinin AKTIF velilerine de gider; hesabi olmayan (13 yas alti) ogrencide veli tek aliciydir.
-- GUVENLIK: Alici kumesi tek DEFINER yardimcidan gelir (bildirim.ogrenci_alicilari; EXECUTE kimseye verilmez, yalniz DEFINER islevler cagirir). Veli yetkisi her
--   seferinde yastan hesaplanir (18 ve ustunde baglanti acik olsa da bildirim gitmez), silinmis/pasif veli ve biten baglanti dislanir. Veli metni yalniz
--   cocugun ADINI (soyadsiz) ve ders bilgisini tasir; not, yoklama notu ve odeme ayrintisi yok. Ayni veli ayni dersteki iki cocuk icin ayri bildirim alir (anahtar cocuk kimligi icerir).
-- FINANS/HAK ETKISI: Hak defteri, odeme tablolari ve DEFINER para kumesine DOKUNMAZ; yalniz bildirim uretimi. Odeme durumu bildirimi bu dilimde YOK (ayri odeme isi).
-- VERI ETKISI: Mevcut veri degismez. Geri alma (down): islevler 0026/0027 hallerine doner, yardimci silinir; uretilmis bildirimler kalir.
-- Bagimlilik: 0002, 0026, 0027.

CREATE FUNCTION bildirim.ogrenci_alicilari(p_ogrenci uuid) RETURNS TABLE (kullanici_id uuid, veli boolean, cocuk_ad text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT op.kullanici_id, false, op.ad FROM kisi.ogrenci_profili op
   WHERE op.id = p_ogrenci AND op.silindi_at IS NULL AND op.kullanici_id IS NOT NULL
  UNION ALL
  SELECT v.kullanici_id, true, op.ad
    FROM kisi.veli_ogrenci vo
    JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
    JOIN kimlik.kullanici ku ON ku.id = v.kullanici_id AND ku.durum = 'aktif'
    JOIN kisi.ogrenci_profili op ON op.id = vo.ogrenci_id AND op.silindi_at IS NULL
   WHERE vo.ogrenci_id = p_ogrenci AND vo.bitis_at IS NULL AND kisi.yas_sinifi(op.dogum_tarihi) <> 'yas_18_ustu'
$$;
REVOKE ALL ON FUNCTION bildirim.ogrenci_alicilari(uuid) FROM PUBLIC;

-- 1) Ders plani degisti: randevulu ogrenciye ve velilerine; ogretmene.
CREATE OR REPLACE FUNCTION bildirim.ders_plani_degisti() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kurs_ad text; metin text; tekrar text; k record;
BEGIN
  SELECT ku.ad INTO kurs_ad FROM ders.kurs ku WHERE ku.id = NEW.kurs_id;
  metin := left(kurs_ad, 200) || ' dersi ' || to_char(NEW.baslangic_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' için güncellendi.';
  tekrar := NEW.id::text || ':' || (extract(epoch FROM NEW.plan_degisti_at) * 1000)::bigint::text;
  FOR k IN
    SELECT a.kullanici_id, a.veli, a.cocuk_ad, r.ogrenci_id FROM ders.randevu r CROSS JOIN LATERAL bildirim.ogrenci_alicilari(r.ogrenci_id) a
     WHERE r.oturum_id = NEW.id AND r.durum IN ('onay_bekliyor', 'onaylandi')
  LOOP
    PERFORM bildirim.gonder(k.kullanici_id, 'ders.plan_degisti', 'Ders saati değişti',
      CASE WHEN k.veli THEN k.cocuk_ad || ': ' || metin ELSE metin END,
      CASE WHEN k.veli THEN '/cocuk-program' ELSE '/randevularim' END,
      CASE WHEN k.veli THEN tekrar || ':' || k.ogrenci_id::text ELSE tekrar END);
  END LOOP;
  FOR k IN SELECT p.kullanici_id FROM kisi.ogretmen_profili p WHERE p.id = NEW.ogretmen_id LOOP
    PERFORM bildirim.gonder(k.kullanici_id, 'ders.plan_degisti', 'Ders planı değişti', metin, '/program', tekrar);
  END LOOP;
  RETURN NEW;
END $$;

-- 2) Ders hatirlatmasi (24 sa / 1 sa): ogrenci + veli + (dolu derste) ogretmen.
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
        SELECT a.kullanici_id, a.veli, a.cocuk_ad, r.ogrenci_id FROM ders.randevu r CROSS JOIN LATERAL bildirim.ogrenci_alicilari(r.ogrenci_id) a
         WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor', 'onaylandi') AND r.olusma_at <= o.baslangic_at - make_interval(hours => h)
      LOOP
        yeni := bildirim.gonder(k.kullanici_id, 'ders.hatirlatma', 'Ders hatırlatması',
          CASE WHEN k.veli THEN k.cocuk_ad || ': ' || metin ELSE metin END,
          CASE WHEN k.veli THEN '/cocuk-program' ELSE '/randevularim' END,
          CASE WHEN k.veli THEN tekrar || ':' || k.ogrenci_id::text ELSE tekrar END);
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

-- 3) Hak bitis uyarisi: ogrenci + veli. Veliye ders sayisi ve tarih gider (cocugun adiyla); odeme/paket ayrintisi yok.
CREATE OR REPLACE FUNCTION bildirim.hak_bitis_uyarilari_uret() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE gunler integer[]; i integer; g integer; alt integer; n integer := 0; p record; k record; yeni uuid; tekrar text; metin text;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT e::integer ORDER BY e::integer DESC), ARRAY[7, 1]) INTO gunler
    FROM sistem.ayar a, jsonb_array_elements_text(a.deger) e
   WHERE a.anahtar = 'hak.bitis_bildirim_gun' AND jsonb_typeof(a.deger) = 'array' AND e ~ '^[0-9]{1,2}$' AND e::integer > 0;
  FOR i IN 1 .. COALESCE(array_length(gunler, 1), 0) LOOP
    g := gunler[i];
    alt := COALESCE(gunler[i + 1], 0);
    FOR p IN
      SELECT h.ogrenci_paketi_id, h.ogrenci_id, h.bakiye, h.bitis_at FROM paket.kullanilabilir_hak h
       WHERE now() >= h.bitis_at - make_interval(days => g) AND now() < h.bitis_at - make_interval(days => alt)
       ORDER BY h.bitis_at, h.ogrenci_paketi_id
    LOOP
      tekrar := 'paket:' || p.ogrenci_paketi_id::text || ':' || g::text;
      FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(p.ogrenci_id) a LOOP
        metin := CASE WHEN k.veli THEN k.cocuk_ad || ': ' || p.bakiye::text || ' ders hakkı ' ELSE p.bakiye::text || ' ders hakkınız ' END
                 || to_char(p.bitis_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY') || ' tarihinde sona erecek.';
        yeni := bildirim.gonder(k.kullanici_id, 'hak.bitiyor', CASE WHEN k.veli THEN 'Ders hakkının süresi doluyor' ELSE 'Ders hakkınızın süresi doluyor' END, metin,
          CASE WHEN k.veli THEN '/cocuk-odemeler' ELSE '/haklarim' END, tekrar);
        IF yeni IS NOT NULL THEN n := n + 1; END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

-- 4) Randevu basina iptal olayi: ogrenciye ve velilerine.
CREATE OR REPLACE FUNCTION bildirim.iptal_olayi_ogrenciye() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record; kurs_ad text; bas timestamptz; ogr uuid; metin text;
BEGIN
  SELECT r.ogrenci_id, ku.ad, d.baslangic_at INTO ogr, kurs_ad, bas
    FROM ders.randevu r JOIN ders.ders_oturumu d ON d.id = r.oturum_id JOIN ders.kurs ku ON ku.id = d.kurs_id
   WHERE r.id = NEW.randevu_id;
  metin := left(kurs_ad, 200) || ' dersi (' || to_char(bas AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ') iptal edildi.';
  FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(ogr) a LOOP
    IF k.veli THEN
      PERFORM bildirim.gonder(k.kullanici_id, 'ders.iptal', 'Ders iptal edildi', k.cocuk_ad || ': ' || metin, '/cocuk-program', 'iptal:' || NEW.id::text);
    ELSE
      PERFORM bildirim.gonder(k.kullanici_id, 'ders.iptal', 'Dersiniz iptal edildi', metin || ' Hakkınızla ilgili bilgiyi Paketlerim ekranında görebilirsiniz.', '/haklarim', 'iptal:' || NEW.id::text);
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
