-- 0032_veli_islemleri (up)
-- Veli, 13 yas alti cocugu adina randevu alir/iptal eder; 18 yas alti cocugunun odemesini yapar (kart, havale dekontu). PLAN 5 [KARAR]. Tasarim: ekip/kararlar/17_veli_kvkk_kayit.md.
-- KAPSAM:
--  (1) ders.rls_veli_randevu(ogrenci): aktif bagli veli + baglantinin randevu_yetkisi + cocuk 13 YAS ALTI. 13-17 yas kendi hesabiyla randevu alir, veli yalniz izler.
--  (2) ders.rls_veli_odeme(ogrenci): aktif bagli veli + baglantinin odeme_yetkisi + cocuk 18 yas alti.
--  (3) Randevu yazma (rls_randevu_yaz -> randevu, iptal_olayi, yer_tutma guncelleme), yer tutma ekleme ve yer_tutma_odemesi (1)'i; dekont ekleme, odeme guncelleme ve
--      kart_odeme_baslat (2)'yi de kabul eder.
--  (4) Izinler: cocuk.randevu.olustur, cocuk.randevu.iptal (yalniz veli rolu). Odeme icin 0007'deki odeme.cocuk.yap kullanilir.
-- FINANS ETKISI: Hak ve para YAZIM YOLU DEGISMEZ (hak defteri, odeme_onay_uygula ayni). Yalniz kimin baslatabildigi genisler. Veli odemeyi onaylayamaz: odeme_a_app_durum_kilidi
--   finans.duzenle olmayani yalniz 'kontrol'e gecirir. Kart odemesini veli baslatinca iyzico'ya VELININ ad, soyad, e-posta ve telefonu gider (cocugunki degil).
-- GUVENLIK: Yeni islevler DEFINER, sabit search_path, PUBLIC'e kapali. Yas her cagrida dogum tarihinden hesaplanir. Bagi biten veli aninda yetkisini yitirir.
-- VERI ETKISI: Mevcut satir degismez.
-- Geri alma (down): islevler ve politikalar 0019/0022/0023/0030 haline doner, izinler silinir. Velinin aldigi randevular ve yukledigi dekontlar kalir.
-- Bagimlilik: 0002, 0007, 0019, 0022, 0023, 0030. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE FUNCTION ders.rls_veli_randevu(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM kisi.veli_ogrenci vo
      JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
      JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id AND o.silindi_at IS NULL
     WHERE vo.ogrenci_id = p_ogrenci AND vo.bitis_at IS NULL AND vo.randevu_yetkisi AND v.kullanici_id = ders.rls_aktor()
       AND kisi.yas_sinifi(o.dogum_tarihi) = 'yas_13_alti')
$$;
CREATE FUNCTION ders.rls_veli_odeme(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM kisi.veli_ogrenci vo
      JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
      JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id AND o.silindi_at IS NULL
     WHERE vo.ogrenci_id = p_ogrenci AND vo.bitis_at IS NULL AND vo.odeme_yetkisi AND v.kullanici_id = ders.rls_aktor()
       AND kisi.yas_sinifi(o.dogum_tarihi) <> 'yas_18_ustu')
$$;
REVOKE ALL ON FUNCTION ders.rls_veli_randevu(uuid), ders.rls_veli_odeme(uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION ders.rls_veli_randevu(uuid), ders.rls_veli_odeme(uuid) TO akademi_app;
  END IF;
END $$;

-- Randevu ----------------------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION ders.rls_randevu_yaz(p_ogrenci uuid, p_oturum uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT ders.rls_izinli(ARRAY['randevu.duzenle','yoklama.duzenle','takvim.duzenle','randevu.istisna']) OR ders.rls_ogrenci_kendisi(p_ogrenci)
      OR ders.rls_oturum_ogretmeni(p_oturum) OR ders.rls_veli_randevu(p_ogrenci)
$$;

DROP POLICY yer_tutma_ekle ON ders.yer_tutma;
CREATE POLICY yer_tutma_ekle ON ders.yer_tutma FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['randevu.duzenle']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_randevu(ogrenci_id));

-- 0023'teki govde; yalniz aktor kosulu genisler.
CREATE OR REPLACE FUNCTION ders.yer_tutma_odemesi(p_ogrenci uuid, p_tur text, p_brans uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE sonuc uuid;
BEGIN
  IF NOT (ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_randevu(p_ogrenci) OR ders.rls_izinli(ARRAY['randevu.duzenle'])) THEN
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

-- Odeme ------------------------------------------------------------------------------------------------------------------------------------------------
DROP POLICY dekont_ekle ON paket.dekont;
CREATE POLICY dekont_ekle ON paket.dekont FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_odeme(ogrenci_id));
DROP POLICY odeme_guncelle ON paket.odeme;
CREATE POLICY odeme_guncelle ON paket.odeme FOR UPDATE
  USING (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_odeme(ogrenci_id))
  WITH CHECK (ders.rls_izinli(ARRAY['finans.duzenle', 'odeme.dekont.yukle']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_odeme(ogrenci_id));

-- 0030'daki govde; aktor kosulu genisler, alici bilgisi odemeyi BASLATAN kisinindir.
CREATE OR REPLACE FUNCTION paket.kart_odeme_baslat(p_odeme uuid)
RETURNS TABLE (deneme_id uuid, tutar_kurus bigint, satis_id uuid, paket_ad text, ad text, soyad text, eposta text, telefon text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  yeni uuid;
  kendisi boolean;
BEGIN
  SELECT * INTO o FROM paket.odeme WHERE id = p_odeme FOR UPDATE;
  IF NOT FOUND OR aktor IS NULL OR NOT (ders.rls_ogrenci_kendisi(o.ogrenci_id) OR ders.rls_veli_odeme(o.ogrenci_id)) THEN
    RAISE EXCEPTION 'odeme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  kendisi := ders.rls_ogrenci_kendisi(o.ogrenci_id);
  IF o.durum <> 'bekleniyor' OR o.yontem NOT IN ('havale', 'kart') THEN
    RAISE EXCEPTION 'odeme kartla odenebilir durumda degil (%)', o.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_odeme_uygun_degil';
  END IF;
  IF (SELECT count(*) FROM paket.kart_odeme_denemesi k WHERE k.odeme_id = o.id AND k.olusma_at > clock_timestamp() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'cok fazla kart odeme denemesi' USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_odeme_sinir';
  END IF;
  INSERT INTO paket.kart_odeme_denemesi (odeme_id, ogrenci_id, baslatan_id, tutar_kurus) VALUES (o.id, o.ogrenci_id, aktor, o.tutar_kurus) RETURNING id INTO yeni;
  RETURN QUERY
    SELECT yeni, o.tutar_kurus, o.satis_id, t.ad, CASE WHEN kendisi THEN op.ad ELSE ku.ad END, CASE WHEN kendisi THEN op.soyad ELSE ku.soyad END, ku.eposta, ku.telefon
      FROM paket.satis s JOIN paket.paket_tanimi t ON t.id = s.paket_tanimi_id
      JOIN kisi.ogrenci_profili op ON op.id = s.ogrenci_id
      LEFT JOIN kimlik.kullanici ku ON ku.id = aktor
     WHERE s.id = o.satis_id;
END $$;

INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('cocuk.randevu.olustur', 'Veli: 13 yaş altı çocuğu adına randevu alma'),
  ('cocuk.randevu.iptal',   'Veli: 13 yaş altı çocuğunun randevusunu iptal etme');
INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES ('veli', 'cocuk.randevu.olustur'), ('veli', 'cocuk.randevu.iptal');
