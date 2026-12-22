-- 0032_veli_islemleri (down)
-- VERI ETKISI: veri silinmez. Veli artik randevu alamaz/iptal edemez ve odeme yapamaz; daha once yaptiklari kalir.
DELETE FROM kimlik.rol_izin WHERE izin_kod IN ('cocuk.randevu.olustur', 'cocuk.randevu.iptal');
DELETE FROM kimlik.izin WHERE kod IN ('cocuk.randevu.olustur', 'cocuk.randevu.iptal');

CREATE OR REPLACE FUNCTION paket.kart_odeme_baslat(p_odeme uuid)
RETURNS TABLE (deneme_id uuid, tutar_kurus bigint, satis_id uuid, paket_ad text, ad text, soyad text, eposta text, telefon text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  yeni uuid;
BEGIN
  SELECT * INTO o FROM paket.odeme WHERE id = p_odeme FOR UPDATE;
  IF NOT FOUND OR aktor IS NULL OR NOT ders.rls_ogrenci_kendisi(o.ogrenci_id) THEN
    RAISE EXCEPTION 'odeme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  IF o.durum <> 'bekleniyor' OR o.yontem NOT IN ('havale', 'kart') THEN
    RAISE EXCEPTION 'odeme kartla odenebilir durumda degil (%)', o.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_odeme_uygun_degil';
  END IF;
  IF (SELECT count(*) FROM paket.kart_odeme_denemesi k WHERE k.odeme_id = o.id AND k.olusma_at > clock_timestamp() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'cok fazla kart odeme denemesi' USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_odeme_sinir';
  END IF;
  INSERT INTO paket.kart_odeme_denemesi (odeme_id, ogrenci_id, baslatan_id, tutar_kurus) VALUES (o.id, o.ogrenci_id, aktor, o.tutar_kurus) RETURNING id INTO yeni;
  RETURN QUERY
    SELECT yeni, o.tutar_kurus, o.satis_id, t.ad, op.ad, op.soyad, ku.eposta, ku.telefon
      FROM paket.satis s JOIN paket.paket_tanimi t ON t.id = s.paket_tanimi_id
      JOIN kisi.ogrenci_profili op ON op.id = s.ogrenci_id
      LEFT JOIN kimlik.kullanici ku ON ku.id = op.kullanici_id
     WHERE s.id = o.satis_id;
END $$;

DROP POLICY odeme_guncelle ON paket.odeme;
CREATE POLICY odeme_guncelle ON paket.odeme FOR UPDATE
  USING (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id))
  WITH CHECK (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));
DROP POLICY dekont_ekle ON paket.dekont;
CREATE POLICY dekont_ekle ON paket.dekont FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));

CREATE OR REPLACE FUNCTION ders.yer_tutma_odemesi(p_ogrenci uuid, p_tur text, p_brans uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE sonuc uuid;
BEGIN
  IF NOT (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_izinli(ARRAY['randevu.duzenle'])) THEN
    RETURN NULL;
  END IF;
  SELECT o.id INTO sonuc
    FROM paket.odeme o JOIN paket.satis s ON s.id = o.satis_id
   WHERE s.ogrenci_id = p_ogrenci AND s.ders_turu = p_tur AND s.brans_id = p_brans
     AND o.durum IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap')
     AND (SELECT count(*) FROM ders.yer_tutma y WHERE y.odeme_id = o.id AND y.durum = 'acik') < s.ders_sayisi_anlik
   ORDER BY o.olusma_at, o.id LIMIT 1;
  RETURN sonuc;
END $$;

DROP POLICY yer_tutma_ekle ON ders.yer_tutma;
CREATE POLICY yer_tutma_ekle ON ders.yer_tutma FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['randevu.duzenle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));

CREATE OR REPLACE FUNCTION ders.rls_randevu_yaz(p_ogrenci uuid, p_oturum uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT ders.rls_izinli(ARRAY['randevu.duzenle','yoklama.duzenle','takvim.duzenle','randevu.istisna']) OR ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_oturum_ogretmeni(p_oturum)
$$;

DROP FUNCTION ders.rls_veli_odeme(uuid);
DROP FUNCTION ders.rls_veli_randevu(uuid);
