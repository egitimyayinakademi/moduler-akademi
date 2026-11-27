-- 0025_ice_aktarim (up)
-- Faz 2 dilim 6 (G11, kararlar/04 madde 39): mevcut ogrenci + paket + kalan hak aktarimi. Tasarim: ekip/faz2/04_ice_aktarim.md.
-- VERI ETKISI: sistem.ice_aktarim_kaydi tur/asama kumesi genisler, kaynak_id kolonu eklenir (mevcut satirlar gecerli kalir). Yeni tablo
--   sistem.ice_aktarim_nesne (bos): yalniz KIMLIK tutar (ogrenci_id, ogrenci_paketi_id); ad/telefon/e-posta hicbir yere yazilmaz (KVKK, 0009 ilkesi).
-- FINANS ETKISI: kalan hak 'acilis' satiridir (net tutar 0; iade tabanina girmez, 0024). 'acilis' ve 'duzeltme' hala uygulama rolunden dogrudan
--   yazilamaz (tur kilidi AYNEN): iki yeni SECURITY DEFINER islev (ice_aktar_paket, ice_aktarim_iptal) yazar. DEFINER kumesi 2 artar.
--   Islevler: aktor app.aktor_id (istemci parametresi degil), izin 'ogrenci.duzenle' VE 'finans.duzenle', sabit search_path, PUBLIC'e kapali.
--   Iptal: yalniz hic harcanmamis (defterde tek 'acilis' satiri olan) paketlerde, ters 'duzeltme' satiri; paket durumu 'iptal', ogrenci arsive.
-- Tekrar engeli: ayni dosya ozeti ikinci kez 'uygulandi' olamaz (kismi tekil indeks).
-- Geri alma (down): islevler ve nesne tablosu silinir; defter satirlari KALIR (silinemez). Canlida asla.
-- Bagimlilik: 0004, 0009, 0015, 0021, 0024. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

ALTER TABLE sistem.ice_aktarim_kaydi DROP CONSTRAINT ice_aktarim_kaydi_tur_check;
ALTER TABLE sistem.ice_aktarim_kaydi ADD CONSTRAINT ice_aktarim_kaydi_tur_check CHECK (tur IN ('ogrenci', 'ogrenci_paket'));
ALTER TABLE sistem.ice_aktarim_kaydi DROP CONSTRAINT ice_aktarim_kaydi_asama_check;
ALTER TABLE sistem.ice_aktarim_kaydi ADD CONSTRAINT ice_aktarim_kaydi_asama_check CHECK (asama IN ('on_izleme', 'uygulandi', 'iptal'));
ALTER TABLE sistem.ice_aktarim_kaydi ADD COLUMN kaynak_id uuid REFERENCES sistem.ice_aktarim_kaydi (id);
ALTER TABLE sistem.ice_aktarim_kaydi ADD CONSTRAINT ice_aktarim_iptal_kaynak CHECK ((asama = 'iptal') = (kaynak_id IS NOT NULL));
CREATE UNIQUE INDEX ice_aktarim_uygulandi_uq ON sistem.ice_aktarim_kaydi (dosya_ozet) WHERE asama = 'uygulandi';
CREATE UNIQUE INDEX ice_aktarim_iptal_uq ON sistem.ice_aktarim_kaydi (kaynak_id) WHERE asama = 'iptal';

CREATE TABLE sistem.ice_aktarim_nesne (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kayit_id           uuid NOT NULL REFERENCES sistem.ice_aktarim_kaydi (id),
  ogrenci_id         uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  ogrenci_paketi_id  uuid REFERENCES paket.ogrenci_paketi (id),
  CONSTRAINT ice_aktarim_nesne_uq UNIQUE (kayit_id, ogrenci_id)
);
CREATE INDEX ice_aktarim_nesne_ogrenci_idx ON sistem.ice_aktarim_nesne (ogrenci_id);

-- Paket + 'acilis' hak: yalniz bu aktarimin olusturdugu ogrenciye; TEK islem (cagiran transaction) ---------------------------------------------------
CREATE FUNCTION paket.ice_aktar_paket(p_kayit uuid, p_ogrenci uuid, p_tanim uuid, p_kalan integer, p_bitis timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  k sistem.ice_aktarim_kaydi%ROWTYPE;
  t paket.paket_tanimi%ROWTYPE;
  yeni uuid;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['ogrenci.duzenle']) OR NOT ders.rls_izinli(ARRAY['finans.duzenle']) THEN
    RAISE EXCEPTION 'ice aktarim yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_yetki';
  END IF;
  SELECT * INTO k FROM sistem.ice_aktarim_kaydi WHERE id = p_kayit AND asama = 'uygulandi' AND olusturan_id = aktor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'aktarim kaydi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_bulunamadi';
  END IF;
  PERFORM 1 FROM sistem.ice_aktarim_nesne WHERE kayit_id = p_kayit AND ogrenci_id = p_ogrenci AND ogrenci_paketi_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ogrenci bu aktarimin nesnesi degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_bulunamadi';
  END IF;
  SELECT * INTO t FROM paket.paket_tanimi WHERE id = p_tanim;
  IF NOT FOUND OR NOT t.aktif OR t.brans_id IS NULL THEN
    RAISE EXCEPTION 'paket tanimi uygun degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_paket_tanimi';
  END IF;
  IF p_kalan < 1 OR p_kalan > t.ders_sayisi OR p_bitis <= simdi THEN
    RAISE EXCEPTION 'kalan hak veya bitis gecersiz' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_hak_gecersiz';
  END IF;

  INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, durum, ders_turu, brans_id)
  VALUES (p_ogrenci, t.id, t.ders_sayisi, 0, simdi, p_bitis, 'aktif', t.tur, t.brans_id) RETURNING id INTO yeni;
  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, gecerlilik_bitis, olusturan_id, idem_anahtari)
  VALUES (yeni, 'acilis', p_kalan, 'ice_aktarim', p_bitis, aktor, 'ice:' || p_kayit::text || ':' || p_ogrenci::text);
  UPDATE sistem.ice_aktarim_nesne SET ogrenci_paketi_id = yeni WHERE kayit_id = p_kayit AND ogrenci_id = p_ogrenci;
  RETURN yeni;
END $$;

-- Toplu iptal: harcanmamis paketlerde ters satir; kullanilmis olan tek ogrenci bile varsa HICBIR SEY yapilmaz ----------------------------------------
CREATE FUNCTION paket.ice_aktarim_iptal(p_kayit uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  k sistem.ice_aktarim_kaydi%ROWTYPE;
  n record;
  yeni uuid;
  adet integer;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['ogrenci.duzenle']) OR NOT ders.rls_izinli(ARRAY['finans.duzenle']) THEN
    RAISE EXCEPTION 'ice aktarim yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_yetki';
  END IF;
  SELECT * INTO k FROM sistem.ice_aktarim_kaydi WHERE id = p_kayit AND asama = 'uygulandi' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'aktarim kaydi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_bulunamadi';
  END IF;
  IF EXISTS (SELECT 1 FROM sistem.ice_aktarim_kaydi WHERE asama = 'iptal' AND kaynak_id = p_kayit) THEN
    RAISE EXCEPTION 'aktarim zaten iptal edildi' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_iptal_edildi';
  END IF;
  FOR n IN SELECT * FROM sistem.ice_aktarim_nesne WHERE kayit_id = p_kayit ORDER BY id LOOP
    IF EXISTS (SELECT 1 FROM ders.randevu r WHERE r.ogrenci_id = n.ogrenci_id)
       OR EXISTS (SELECT 1 FROM paket.ogrenci_paketi p WHERE p.ogrenci_id = n.ogrenci_id AND p.id IS DISTINCT FROM n.ogrenci_paketi_id) THEN
      RAISE EXCEPTION 'ogrenci aktarimdan sonra kullanilmis' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_kullanilmis';
    END IF;
    IF n.ogrenci_paketi_id IS NOT NULL THEN
      PERFORM 1 FROM paket.ogrenci_paketi WHERE id = n.ogrenci_paketi_id FOR UPDATE;
      SELECT sum(h.adet)::integer INTO adet FROM paket.hak_defteri h WHERE h.ogrenci_paketi_id = n.ogrenci_paketi_id;
      IF (SELECT count(*) FROM paket.hak_defteri h WHERE h.ogrenci_paketi_id = n.ogrenci_paketi_id) <> 1 THEN
        RAISE EXCEPTION 'paket aktarimdan sonra kullanilmis' USING ERRCODE = 'check_violation', CONSTRAINT = 'ice_aktarim_kullanilmis';
      END IF;
      INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, olusturan_id, idem_anahtari)
      VALUES (n.ogrenci_paketi_id, 'duzeltme', -adet, 'ice_aktarim_iptal', aktor, 'ice-iptal:' || p_kayit::text || ':' || n.ogrenci_id::text);
      UPDATE paket.ogrenci_paketi SET durum = 'iptal' WHERE id = n.ogrenci_paketi_id;
    END IF;
    UPDATE kisi.veli_ogrenci SET bitis_at = simdi WHERE ogrenci_id = n.ogrenci_id AND bitis_at IS NULL;
    UPDATE kisi.ogrenci_profili SET hesap_durumu = 'arsiv', silindi_at = simdi, guncelleme_at = simdi WHERE id = n.ogrenci_id;
  END LOOP;
  INSERT INTO sistem.ice_aktarim_kaydi (tur, asama, dosya_ozet, dosya_bayt, toplam, gecerli, hatali, olusturan_id, kaynak_id)
  VALUES (k.tur, 'iptal', k.dosya_ozet, k.dosya_bayt, k.toplam, k.gecerli, 0, aktor, k.id) RETURNING id INTO yeni;
  RETURN yeni;
END $$;

REVOKE ALL ON FUNCTION paket.ice_aktar_paket(uuid, uuid, uuid, integer, timestamptz), paket.ice_aktarim_iptal(uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION paket.ice_aktar_paket(uuid, uuid, uuid, integer, timestamptz), paket.ice_aktarim_iptal(uuid) TO akademi_app;
    GRANT SELECT, INSERT ON sistem.ice_aktarim_nesne TO akademi_app;
  END IF;
END $$;
