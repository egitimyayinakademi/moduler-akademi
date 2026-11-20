-- 0019_rls_ders (up)
-- K-D3 / L-3 / karar 03 A-6: ders.randevu, ders.yoklama, ders.iptal_olayi icin satir duzeyi guvenlik. Tasarim: ekip/faz1/02_veri_modeli.md bolum 11.
-- VERI ETKISI: yok (veri degismez). DAVRANIS ETKISI: akademi_app rolu bu uc tabloda yalniz kendi gorebildigi satirlari okur/yazar.
--   Aktor `app.aktor_id` (aktorIslemi, SET LOCAL) ile verilir; yoksa ya da gecersizse HICBIR satir gorunmez, yazma reddedilir.
--   Tablo sahibi (akademi_migrate) ve SECURITY DEFINER tetikleyiciler RLS'yi atlar (FORCE yok): tetikleyicilerin gorunurlugu bozulmaz.
--   Korur: unutulan WHERE ve sahiplik hatasi. KORUMAZ: ele gecirilmis uygulama (aktoru uygulama yazar). Servis kurallari birincil kalir.
-- Okuma: personel (randevu.goruntule) VEYA ogrenci kendisi VEYA aktif ve yasca gecerli (18 alti) veli baglisi VEYA dersin ogretmeni.
-- Yazma: personel (randevu.duzenle, yoklama.duzenle, takvim.duzenle, randevu.istisna) VEYA ogrenci kendisi (randevu, iptal) VEYA dersin ogretmeni. Veli yazamaz.
-- Sayim: yer tutan randevu sayisi DEFINER islevden okunur (ogrenci baskalarinin randevusunu goremez ama doluluk gorunur).
-- Bagimlilik: 0002, 0007, 0014, 0016. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir (EXECUTE yetkileri).

CREATE FUNCTION ders.rls_aktor() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN current_setting('app.aktor_id', true) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN current_setting('app.aktor_id', true)::uuid END
$$;

-- Aktorun belirtilen izinlerden birine sahip personel olup olmadigi.
CREATE FUNCTION ders.rls_izinli(p_izinler text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM kimlik.kullanici_yetki y WHERE y.kullanici_id = ders.rls_aktor() AND y.izinler && p_izinler)
$$;

CREATE FUNCTION ders.rls_ogrenci_kendisi(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM kisi.ogrenci_profili o WHERE o.id = p_ogrenci AND o.kullanici_id = ders.rls_aktor() AND o.silindi_at IS NULL)
$$;

-- Veli yetkisi her istekte yastan hesaplanir (PLAN 4): 18 ve ustu ogrencide baglanti acik olsa da yetki yok.
CREATE FUNCTION ders.rls_veli_baglisi(p_ogrenci uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM kisi.veli_ogrenci vo
      JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
      JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id AND o.silindi_at IS NULL
     WHERE vo.ogrenci_id = p_ogrenci AND vo.bitis_at IS NULL AND v.kullanici_id = ders.rls_aktor()
       AND kisi.yas_sinifi(o.dogum_tarihi) <> 'yas_18_ustu')
$$;

CREATE FUNCTION ders.rls_oturum_ogretmeni(p_oturum uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM ders.ders_oturumu d JOIN kisi.ogretmen_profili p ON p.id = d.ogretmen_id
                  WHERE d.id = p_oturum AND p.kullanici_id = ders.rls_aktor())
$$;

CREATE FUNCTION ders.rls_randevu_oku(p_ogrenci uuid, p_oturum uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT ders.rls_izinli(ARRAY['randevu.goruntule']) OR ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_veli_baglisi(p_ogrenci) OR ders.rls_oturum_ogretmeni(p_oturum)
$$;

CREATE FUNCTION ders.rls_randevu_yaz(p_ogrenci uuid, p_oturum uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT ders.rls_izinli(ARRAY['randevu.duzenle','yoklama.duzenle','takvim.duzenle','randevu.istisna']) OR ders.rls_ogrenci_kendisi(p_ogrenci) OR ders.rls_oturum_ogretmeni(p_oturum)
$$;

-- Yoklama ve iptal olayi randevu uzerinden okunur ve yazilir; randevu satirini RLS'siz (DEFINER) bulur.
CREATE FUNCTION ders.rls_randevu_id_oku(p_randevu uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM ders.randevu r WHERE r.id = p_randevu AND ders.rls_randevu_oku(r.ogrenci_id, r.oturum_id))
$$;

CREATE FUNCTION ders.rls_yoklama_yaz(p_randevu uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM ders.randevu r WHERE r.id = p_randevu
                   AND (ders.rls_izinli(ARRAY['yoklama.duzenle','randevu.istisna']) OR ders.rls_oturum_ogretmeni(r.oturum_id)))
$$;

CREATE FUNCTION ders.rls_iptal_yaz(p_randevu uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM ders.randevu r WHERE r.id = p_randevu AND ders.rls_randevu_yaz(r.ogrenci_id, r.oturum_id))
$$;

-- Doluluk: kisi verisi tasimaz, yalniz sayi. Yer tutan kume DB tetikleyicisi (kontenjan) ile ayni.
CREATE FUNCTION ders.yer_tutan_sayisi(p_oturum uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::int FROM ders.randevu WHERE oturum_id = p_oturum AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')
$$;

REVOKE ALL ON FUNCTION ders.rls_aktor(), ders.rls_izinli(text[]), ders.rls_ogrenci_kendisi(uuid), ders.rls_veli_baglisi(uuid), ders.rls_oturum_ogretmeni(uuid),
  ders.rls_randevu_oku(uuid, uuid), ders.rls_randevu_yaz(uuid, uuid), ders.rls_randevu_id_oku(uuid), ders.rls_yoklama_yaz(uuid), ders.rls_iptal_yaz(uuid),
  ders.yer_tutan_sayisi(uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION ders.rls_aktor(), ders.rls_izinli(text[]), ders.rls_ogrenci_kendisi(uuid), ders.rls_veli_baglisi(uuid), ders.rls_oturum_ogretmeni(uuid),
      ders.rls_randevu_oku(uuid, uuid), ders.rls_randevu_yaz(uuid, uuid), ders.rls_randevu_id_oku(uuid), ders.rls_yoklama_yaz(uuid), ders.rls_iptal_yaz(uuid),
      ders.yer_tutan_sayisi(uuid) TO akademi_app;
  END IF;
END $$;

ALTER TABLE ders.randevu ENABLE ROW LEVEL SECURITY;
ALTER TABLE ders.yoklama ENABLE ROW LEVEL SECURITY;
ALTER TABLE ders.iptal_olayi ENABLE ROW LEVEL SECURITY;

CREATE POLICY randevu_oku ON ders.randevu FOR SELECT USING (ders.rls_randevu_oku(ogrenci_id, oturum_id));
CREATE POLICY randevu_ekle ON ders.randevu FOR INSERT WITH CHECK (ders.rls_randevu_yaz(ogrenci_id, oturum_id));
CREATE POLICY randevu_guncelle ON ders.randevu FOR UPDATE USING (ders.rls_randevu_yaz(ogrenci_id, oturum_id)) WITH CHECK (ders.rls_randevu_yaz(ogrenci_id, oturum_id));

CREATE POLICY yoklama_oku ON ders.yoklama FOR SELECT USING (ders.rls_randevu_id_oku(randevu_id));
CREATE POLICY yoklama_ekle ON ders.yoklama FOR INSERT WITH CHECK (ders.rls_yoklama_yaz(randevu_id));

CREATE POLICY iptal_olayi_oku ON ders.iptal_olayi FOR SELECT USING (ders.rls_randevu_id_oku(randevu_id));
CREATE POLICY iptal_olayi_ekle ON ders.iptal_olayi FOR INSERT WITH CHECK (ders.rls_iptal_yaz(randevu_id));
