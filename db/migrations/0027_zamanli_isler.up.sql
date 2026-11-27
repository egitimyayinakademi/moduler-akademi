-- 0027_zamanli_isler (up)
-- Faz 3 dilim 2 (ekip/faz3/02_zamanli_isler.md; kullanici onayi 2026-11-27). Kapi: tekrar calisma guvenligi, hak iadesi/yer tutma etkisi, sahiplik.
-- KAPSAM: (1) sistem aktoru (pasif, girisi YOK, rol planlama) - otomatik ders iptalinin aktoru; (2) bildirim.ders_hatirlatmalari_uret ve
--   bildirim.hak_bitis_uyarilari_uret (DEFINER, argumansiz, idempotent; worker zamanlar); (3) iptal tetikleyicileri: ders iptali ogrenciye/ogretmene,
--   minimum katilimci iptali ayrica personele bildirim uretir (manuel iptal yolunu da kapsar, sira bagimsiz).
-- GUVENLIK: Islevler yalniz BELIRLI olay turunu uretir, alici ve metin veritabani durumundan gelir (arguman yok); tekrar_anahtari ile ayni olay iki kez gitmez
--   (0026 UNIQUE). EXECUTE yalniz bu iki zamanlayici islevi icin akademi_app'a verilir (db/grants). Sistem aktorunun parolasi/telefonu/e-postasi yok: oturum acamaz.
-- FINANS/HAK ETKISI: Bu migrasyon hak defteri, odeme ve DEFINER para kumesine DOKUNMAZ. Otomatik iptal hak yazimi TS tarafinda mevcut tek telafi yolundan
--   (randevulariTelafiyeAl) gecer; yer tutan (odenmemis) randevuda telafi dogmaz.
-- VERI ETKISI: Mevcut veri degismez; yalniz 1 kullanici + 1 rol satiri eklenir. Hatirlatma/uyari yalniz bu migrasyondan SONRAKI zamanlar icin uretilir.
-- Geri alma (down): tetikleyiciler, islevler, sistem aktoru kaldirilir (aktorun yazdigi denetim/iptal satiri varsa down BASARISIZ olur: kayit silinmez).
-- Bagimlilik: 0007, 0009, 0013, 0014, 0026. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- 1) Sistem aktoru -------------------------------------------------------------------------------------------------------------------------------
INSERT INTO kimlik.kullanici (id, ad, soyad, durum) VALUES ('00000000-0000-4000-8000-0000000000f1', 'Sistem', 'Otomatik', 'pasif');
INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ('00000000-0000-4000-8000-0000000000f1', 'planlama');

-- 2) Ders hatirlatmasi -----------------------------------------------------------------------------------------------------------------------------
-- Ayar hatirlatma.saat (varsayilan [24, 1]). Her ayar degeri icin pencere: baslangic - h <= simdi < baslangic - (siradaki kucuk deger | 0).
-- Pencerenin disinda kalan (gec kurulan ya da is gec calisan) hatirlatma BAYAT gonderilmez. Randevu, esik zamanindan ONCE alinmissa hatirlatilir (dersten
-- 20 saat once randevu alana "24 saat" hatirlatmasi gitmez). Anahtar baslangic zamanini icerir: saat degisirse yeni zamana yeni hatirlatma gider.
CREATE FUNCTION bildirim.ders_hatirlatmalari_uret() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

-- 3) Hak bitis uyarisi ------------------------------------------------------------------------------------------------------------------------------
-- Ayar hak.bitis_bildirim_gun (varsayilan [7, 1]). Kullanilabilir (aktif, suresi dolmamis, bakiyesi > 0) paketler; pencere ayni mantik (bayat uyari yok).
CREATE FUNCTION bildirim.hak_bitis_uyarilari_uret() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

REVOKE ALL ON FUNCTION bildirim.ders_hatirlatmalari_uret(), bildirim.hak_bitis_uyarilari_uret() FROM PUBLIC;

-- 4) Ders iptali bildirimleri ----------------------------------------------------------------------------------------------------------------------
-- (a) Randevu basina: akademi/ogretmen/min katilimci nedeniyle iptal olayi -> o ogrenciye. Ogrencinin kendi iptali ve yonetimin ogrenci adina iptali bildirim uretmez.
CREATE FUNCTION bildirim.iptal_olayi_ogrenciye() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
CREATE TRIGGER iptal_olayi_z_bildirim AFTER INSERT ON ders.iptal_olayi
  FOR EACH ROW WHEN (NEW.kaynak IN ('akademi', 'ogretmen_yapamadi', 'min_katilimci'))
  EXECUTE FUNCTION bildirim.iptal_olayi_ogrenciye();

-- (b) Ders basina: ogretmene (kendi iptali haric); min katilimci iptalinde ayrica takvim.duzenle izni olan personele (sistem aktoru haric).
CREATE FUNCTION bildirim.oturum_iptali() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kurs_ad text; metin text; k record; tekrar text;
BEGIN
  SELECT ku.ad INTO kurs_ad FROM ders.kurs ku WHERE ku.id = NEW.kurs_id;
  tekrar := 'oturum_iptal:' || NEW.id::text;
  metin := left(kurs_ad, 200) || ' dersi (' || to_char(NEW.baslangic_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ') iptal edildi';
  IF NEW.iptal_kaynak = 'min_katilimci' THEN metin := metin || ': asgari katılımcı sayısına ulaşılamadı.'; ELSE metin := metin || '.'; END IF;
  IF NEW.iptal_kaynak <> 'ogretmen' THEN
    FOR k IN SELECT p.kullanici_id FROM kisi.ogretmen_profili p WHERE p.id = NEW.ogretmen_id LOOP
      PERFORM bildirim.gonder(k.kullanici_id, 'ders.iptal', 'Dersiniz iptal edildi', metin, '/program', tekrar);
    END LOOP;
  END IF;
  IF NEW.iptal_kaynak = 'min_katilimci' THEN
    FOR k IN SELECT y.kullanici_id FROM kimlik.kullanici_yetki y
              WHERE 'takvim.duzenle' = ANY (y.izinler) AND y.kullanici_id <> '00000000-0000-4000-8000-0000000000f1'::uuid
                AND EXISTS (SELECT 1 FROM kimlik.kullanici u WHERE u.id = y.kullanici_id AND u.durum = 'aktif' AND u.silindi_at IS NULL)
    LOOP
      PERFORM bildirim.gonder(k.kullanici_id, 'ders.otomatik_iptal', 'Ders otomatik iptal edildi', metin, '/dersler', tekrar);
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ders_oturumu_z_iptal_bildirim AFTER UPDATE OF durum ON ders.ders_oturumu
  FOR EACH ROW WHEN (NEW.durum = 'iptal' AND OLD.durum IS DISTINCT FROM 'iptal')
  EXECUTE FUNCTION bildirim.oturum_iptali();
