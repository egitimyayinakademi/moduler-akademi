-- 0039_aranacaklar_paket_istegi (up)
-- Tasarim ve gerekce: ekip/kararlar/20_gemini_tartismasi.md.
-- KAPSAM: (a) kisi.aranacaklar: personelin bugun aramasi gereken ogrenciler, SORGUDUR (worker ve bildirim yok): suresi 10 gun icinde dolacak kullanilmamis hakki olan;
--       hakki son 60 gunde bitmis, yeni paketi olmayan; hakki oldugu halde 14 gundur derse girmeyen ve ileri randevusu olmayan. Arama sonucu isareti gizler (kisi.arama_takibi): gorusuldu 3 gun, ulasilamadi ertesi gune kadar.
--   (b) paket.paket_istegi: ogrenci ya da odeme yetkili veli "Paket iste" der, istek yonetimin is listesine duser. Satisi yine PERSONEL acar.
-- GUVENLIK: Iki tabloya da uygulama rolunun HIC yetkisi yok; her sey aktoru denetleyen DEFINER islevlerden gecer. aranacaklar ve isaretleme ogrenci.duzenle; istek listesi ve
--   kapatma paket.duzenle; istek gonderme ogrencinin kendisi ya da 0032 rls_veli_odeme. Hicbir islev telefon ya da e-posta dondurmez (numara denetimli uclardan acilir).
-- FINANS/HAK ETKISI: YOK. Satis, odeme ve hak defterine yalniz OKUMA; o tablolara tetikleyici eklenmez. Istek, sonrasinda satis acilinca okumada kendiliginden kapanir.
-- VERI ETKISI: Mevcut veri degismez; iki yeni tablo bos. Geri alma (down): arama isaretleri ve istekler KAYBOLUR.
-- Bagimlilik: 0014, 0019, 0021, 0026, 0028, 0032. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE TABLE kisi.arama_takibi (
  ogrenci_id  uuid PRIMARY KEY REFERENCES kisi.ogrenci_profili (id),
  arayan_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  arandi_at   timestamptz NOT NULL DEFAULT now(),
  hatirlat_at timestamptz NOT NULL,
  sonuc       text NOT NULL CHECK (sonuc IN ('gorusuldu', 'ulasilamadi')),
  CONSTRAINT arama_takibi_sira CHECK (hatirlat_at > arandi_at)
);
ALTER TABLE kisi.arama_takibi ENABLE ROW LEVEL SECURITY; -- politika yok = hicbir satir

CREATE TABLE paket.paket_istegi (
  ogrenci_id uuid PRIMARY KEY REFERENCES kisi.ogrenci_profili (id),
  isteyen_id uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at  timestamptz NOT NULL DEFAULT now(),
  kapanma_at timestamptz,
  kapatan_id uuid REFERENCES kimlik.kullanici (id),
  CONSTRAINT paket_istegi_kapanis CHECK ((kapanma_at IS NULL) = (kapatan_id IS NULL))
);
ALTER TABLE paket.paket_istegi ENABLE ROW LEVEL SECURITY; -- politika yok = hicbir satir

CREATE FUNCTION kisi.aranacaklar() RETURNS TABLE (ogrenci_id uuid, ad text, neden text, hak integer, bitis_at timestamptz, son_ders_at timestamptz, son_arama_at timestamptz, son_arama_sonucu text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH k AS (
    SELECT op.id, btrim(op.ad || ' ' || op.soyad) AS ad, t.arandi_at, t.sonuc
      FROM kisi.ogrenci_profili op LEFT JOIN kisi.arama_takibi t ON t.ogrenci_id = op.id
     WHERE op.silindi_at IS NULL AND op.hesap_durumu IN ('aktif', 'girissiz') AND (t.hatirlat_at IS NULL OR t.hatirlat_at <= now())
       AND ders.rls_izinli(ARRAY['ogrenci.duzenle'])
  ), h AS (
    SELECT x.ogrenci_id, sum(x.bakiye)::int AS toplam,
           (sum(x.bakiye) FILTER (WHERE x.bitis_at < now() + interval '10 days'))::int AS yanacak, min(x.bitis_at) AS ilk_bitis
      FROM paket.kullanilabilir_hak x GROUP BY x.ogrenci_id
  ), s AS (
    SELECT k.id, k.ad, k.arandi_at, k.sonuc, h.toplam, h.yanacak, h.ilk_bitis,
           (SELECT max(o.baslangic_at) FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id
             WHERE r.ogrenci_id = k.id AND r.durum IN ('onaylandi', 'tamamlandi') AND o.baslangic_at <= now()) AS son_ders,
           EXISTS (SELECT 1 FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id
             WHERE r.ogrenci_id = k.id AND r.durum IN ('onay_bekliyor', 'onaylandi') AND o.baslangic_at > now()) AS ileri_ders,
           (SELECT min(p.baslangic_at) FROM paket.kullanilabilir_hak x JOIN paket.ogrenci_paketi p ON p.id = x.ogrenci_paketi_id WHERE x.ogrenci_id = k.id) AS paket_basi
      FROM k LEFT JOIN h ON h.ogrenci_id = k.id
  ), n AS (
    SELECT s.id, s.ad, 'sure_doluyor' AS neden, 1 AS sira, s.yanacak AS hak, s.ilk_bitis AS bitis, s.son_ders, s.arandi_at, s.sonuc, s.ilk_bitis AS olcut
      FROM s WHERE s.yanacak > 0
    UNION ALL
    SELECT s.id, s.ad, 'hak_bitti', 2, 0, NULL, s.son_ders, s.arandi_at, s.sonuc, d.olusma_at
      FROM s CROSS JOIN LATERAL (
        SELECT hd.tur, hd.olusma_at FROM paket.hak_defteri hd JOIN paket.ogrenci_paketi p ON p.id = hd.ogrenci_paketi_id
         WHERE p.ogrenci_id = s.id ORDER BY hd.olusma_at DESC, hd.id DESC LIMIT 1) d
     WHERE s.toplam IS NULL AND d.olusma_at > now() - interval '60 days' AND d.tur <> 'para_iade'
       -- Satis acilmis, odeme bekleyen ogrenci Finans > Bekleyenler'dedir; ileride baslayacak paketi olan da aranmaz.
       AND NOT EXISTS (SELECT 1 FROM paket.satis sa WHERE sa.ogrenci_id = s.id AND sa.durum = 'odeme_bekliyor')
       AND NOT EXISTS (SELECT 1 FROM paket.ogrenci_paketi p WHERE p.ogrenci_id = s.id AND p.durum = 'aktif' AND p.baslangic_at > now())
    UNION ALL
    SELECT s.id, s.ad, 'derse_gelmiyor', 3, s.toplam, s.ilk_bitis, s.son_ders, s.arandi_at, s.sonuc, COALESCE(s.son_ders, s.paket_basi)
      FROM s WHERE s.toplam > 0 AND COALESCE(s.yanacak, 0) = 0 AND NOT s.ileri_ders
       AND COALESCE(s.son_ders, s.paket_basi) < now() - interval '14 days'
  )
  SELECT n.id, n.ad, n.neden, n.hak, n.bitis, n.son_ders, n.arandi_at, n.sonuc FROM n ORDER BY n.sira, n.olcut, n.ad, n.id LIMIT 200
$$;

-- p_sonuc NULL isareti geri alir (yanlis dokunus). Donus: ogrenci var mi.
CREATE FUNCTION kisi.arama_isaretle(p_ogrenci uuid, p_sonuc text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT ders.rls_izinli(ARRAY['ogrenci.duzenle']) THEN
    RAISE EXCEPTION 'yetki yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'arama_yetki';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kisi.ogrenci_profili o WHERE o.id = p_ogrenci AND o.silindi_at IS NULL) THEN RETURN false; END IF;
  IF p_sonuc IS NOT NULL THEN
    INSERT INTO kisi.arama_takibi (ogrenci_id, arayan_id, arandi_at, hatirlat_at, sonuc) VALUES (p_ogrenci, ders.rls_aktor(), now(),
      CASE WHEN p_sonuc = 'ulasilamadi' THEN (date_trunc('day', now() AT TIME ZONE 'Europe/Istanbul') + interval '1 day') AT TIME ZONE 'Europe/Istanbul' ELSE now() + interval '3 days' END, p_sonuc)
    ON CONFLICT (ogrenci_id) DO UPDATE SET arayan_id = excluded.arayan_id, arandi_at = excluded.arandi_at, hatirlat_at = excluded.hatirlat_at, sonuc = excluded.sonuc;
  ELSE
    DELETE FROM kisi.arama_takibi WHERE ogrenci_id = p_ogrenci;
  END IF;
  RETURN true;
END $$;

-- Istek acik mi: kapatilmamis ve sonrasinda satis acilmamis.
CREATE FUNCTION paket.istek_acik(p_ogrenci uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT i.olusma_at FROM paket.paket_istegi i
   WHERE i.ogrenci_id = p_ogrenci AND i.kapanma_at IS NULL AND NOT EXISTS (SELECT 1 FROM paket.satis s WHERE s.ogrenci_id = i.ogrenci_id AND s.olusma_at >= i.olusma_at)
     AND (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_odeme(p_ogrenci) OR ders.rls_izinli(ARRAY['paket.duzenle']))
$$;

-- Donus: yeni istek mi (acik istek varken tekrar basmak bir sey degistirmez). Isteyen 18 yas alti ogrenciyse velisine haber gider.
CREATE FUNCTION paket.istek_gonder(p_ogrenci uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a record; an timestamptz := now(); kendisi boolean := ders.rls_ogrenci_kendisi(p_ogrenci);
BEGIN
  IF ders.rls_aktor() IS NULL OR NOT (kendisi OR ders.rls_veli_odeme(p_ogrenci)) THEN
    RAISE EXCEPTION 'ogrenci yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'paket_istegi_bulunamadi';
  END IF;
  -- Profil kilidi: cift dokunus tek istek, tek bildirim.
  PERFORM 1 FROM kisi.ogrenci_profili WHERE id = p_ogrenci FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM paket.satis s WHERE s.ogrenci_id = p_ogrenci AND s.durum = 'odeme_bekliyor') THEN
    RAISE EXCEPTION 'odeme bekleyen satis var' USING ERRCODE = 'check_violation', CONSTRAINT = 'paket_istegi_odeme_var';
  END IF;
  IF paket.istek_acik(p_ogrenci) IS NOT NULL THEN RETURN false; END IF;
  INSERT INTO paket.paket_istegi (ogrenci_id, isteyen_id, olusma_at) VALUES (p_ogrenci, ders.rls_aktor(), an)
  ON CONFLICT (ogrenci_id) DO UPDATE SET isteyen_id = excluded.isteyen_id, olusma_at = excluded.olusma_at, kapanma_at = NULL, kapatan_id = NULL;
  IF kendisi THEN
    FOR a IN SELECT * FROM bildirim.ogrenci_alicilari(p_ogrenci) x WHERE x.veli LOOP
      PERFORM bildirim.gonder(a.kullanici_id, 'paket.istendi', 'Yeni ders paketi istendi',
        left(a.cocuk_ad, 100) || ' akademiden yeni ders paketi istedi. Akademi sizinle görüşecek; onayınız olmadan ödeme alınmaz.',
        '/cocuk-odemeler', 'paket_istek:' || p_ogrenci::text || ':' || (extract(epoch FROM an) * 1000)::bigint::text);
    END LOOP;
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION paket.istekler() RETURNS TABLE (ogrenci_id uuid, ad text, olusma_at timestamptz, veli_istedi boolean, kalan_hak integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT i.ogrenci_id, btrim(op.ad || ' ' || op.soyad), i.olusma_at, op.kullanici_id IS DISTINCT FROM i.isteyen_id,
         (SELECT COALESCE(sum(h.bakiye), 0)::int FROM paket.kullanilabilir_hak h WHERE h.ogrenci_id = i.ogrenci_id)
    FROM paket.paket_istegi i JOIN kisi.ogrenci_profili op ON op.id = i.ogrenci_id AND op.silindi_at IS NULL
   WHERE ders.rls_izinli(ARRAY['paket.duzenle']) AND paket.istek_acik(i.ogrenci_id) IS NOT NULL
   ORDER BY i.olusma_at, i.ogrenci_id LIMIT 200
$$;

-- Satis acmadan kapatma (aile vazgecti vb.). Donus: acik istek kapandi mi.
CREATE FUNCTION paket.istek_kapat(p_ogrenci uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT ders.rls_izinli(ARRAY['paket.duzenle']) THEN
    RAISE EXCEPTION 'yetki yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'arama_yetki';
  END IF;
  UPDATE paket.paket_istegi SET kapanma_at = now(), kapatan_id = ders.rls_aktor() WHERE ogrenci_id = p_ogrenci AND kapanma_at IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION kisi.aranacaklar(), kisi.arama_isaretle(uuid, text), paket.istek_acik(uuid), paket.istek_gonder(uuid), paket.istekler(), paket.istek_kapat(uuid) FROM PUBLIC;
