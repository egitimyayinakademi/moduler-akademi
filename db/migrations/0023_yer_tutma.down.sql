-- 0023_yer_tutma (down)
-- VERI ETKISI: ders.yer_tutma ve kayitlari SILINIR; odeme_onayla/odeme_reddet 0021 surumune doner (yer tutma islemez); iptal_olayi.kaynak kumesi daralir
-- (yer_tutma_suresi/odeme_reddi kaydi varsa geri alma BASARISIZ olur); onaylanmis yer tutmalarin randevu ve defter satirlari kalir. Acik yer tutma randevulari onay_bekliyor kalir.
-- Canlida yer tutma varsa asla calistirma.
DROP POLICY yer_tutma_guncelle ON ders.yer_tutma;
DROP POLICY yer_tutma_ekle ON ders.yer_tutma;
DROP POLICY yer_tutma_oku ON ders.yer_tutma;
DROP FUNCTION ders.yer_tutma_sureleri_kapat();
DROP FUNCTION ders.yer_tutma_odemesi(uuid, text, uuid);
CREATE OR REPLACE FUNCTION paket.odeme_onayla(p_odeme uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  s paket.satis%ROWTYPE;
  dort_goz integer;
  yeni_paket uuid;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['finans.duzenle']) THEN
    RAISE EXCEPTION 'odeme onayi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  SELECT * INTO o FROM paket.odeme WHERE id = p_odeme FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'odeme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  IF o.durum NOT IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap') THEN
    RAISE EXCEPTION 'odeme onaylanabilir durumda degil (%)', o.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_durum_gecis';
  END IF;
  SELECT * INTO s FROM paket.satis WHERE id = o.satis_id FOR UPDATE;
  SELECT deger INTO dort_goz FROM paket.finans_ayar WHERE anahtar = 'odeme.dort_goz';
  IF COALESCE(dort_goz, 1) = 1 AND s.olusturan_id = aktor THEN
    RAISE EXCEPTION 'satisi kaydeden ayni odemeyi onaylayamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_dort_goz';
  END IF;

  -- Baslangic = odeme onayi (PLAN 5 varsayilani). Gecerlilik gun olarak eklenir.
  INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, durum, ders_turu, brans_id)
  VALUES (s.ogrenci_id, s.paket_tanimi_id, s.ders_sayisi_anlik, s.net_kurus, simdi, simdi + make_interval(days => s.gecerlilik_gun_anlik), 'aktif', s.ders_turu, s.brans_id)
  RETURNING id INTO yeni_paket;

  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, neden, odeme_id, gecerlilik_bitis, olusturan_id, idem_anahtari)
  VALUES (yeni_paket, 'verildi', s.ders_sayisi_anlik, s.net_kurus, NULL, o.id, simdi + make_interval(days => s.gecerlilik_gun_anlik), aktor, 'odeme:' || o.id::text);

  UPDATE paket.odeme SET durum = 'basarili', karar_veren_id = aktor, karar_at = simdi, ogrenci_paketi_id = yeni_paket, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.satis SET durum = 'odendi', guncelleme_at = simdi WHERE id = s.id;
  RETURN yeni_paket;
END $$;

-- Ret: odeme reddedildi, satis iptal. Hak YAZILMAZ. ----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION paket.odeme_reddet(p_odeme uuid, p_neden text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['finans.duzenle']) THEN
    RAISE EXCEPTION 'odeme reddi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  SELECT * INTO o FROM paket.odeme WHERE id = p_odeme FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'odeme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  IF o.durum NOT IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap') THEN
    RAISE EXCEPTION 'odeme reddedilebilir durumda degil (%)', o.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_durum_gecis';
  END IF;
  PERFORM 1 FROM paket.satis WHERE id = o.satis_id FOR UPDATE;
  UPDATE paket.odeme SET durum = 'reddedildi', ret_nedeni = p_neden, karar_veren_id = aktor, karar_at = simdi, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.satis SET durum = 'iptal', guncelleme_at = simdi WHERE id = o.satis_id;
END $$;


-- 0021 surumunde GRANT/REVOKE degismedi (CREATE OR REPLACE izinleri korur).
DROP FUNCTION ders.yer_tutma_kapat(uuid, text, text, text);
DROP VIEW ders.yer_tutma_durumu;
DROP TRIGGER randevu_a_onay_kilidi ON ders.randevu;
DROP FUNCTION ders.randevu_onay_kilidi();
DROP TABLE ders.yer_tutma;
DROP FUNCTION ders.yer_tutma_azami_denetle();
DROP FUNCTION ders.yer_tutma_app_kilidi();

CREATE OR REPLACE VIEW ders.katilim_gorunumu AS
SELECT r.id AS randevu_id, r.oturum_id, r.ogrenci_id, r.durum AS randevu_durum,
  CASE
    WHEN r.durum IN ('iptal','telafi_bekliyor') AND io.kaynak IS NOT NULL THEN
      CASE io.kaynak WHEN 'ogrenci' THEN 'ogrenci_iptal' WHEN 'ogretmen_yapamadi' THEN 'ogretmen_yapamadi' WHEN 'istisna' THEN 'istisna' ELSE 'akademi_iptal' END
    ELSE y.durum
  END AS katilim,
  y.surum AS yoklama_surum
FROM ders.randevu r
LEFT JOIN LATERAL (SELECT i.kaynak FROM ders.iptal_olayi i WHERE i.randevu_id = r.id ORDER BY i.olusma_at DESC, i.id DESC LIMIT 1) io ON true
LEFT JOIN LATERAL (SELECT yy.durum, yy.surum FROM ders.yoklama yy WHERE yy.randevu_id = r.id ORDER BY yy.surum DESC LIMIT 1) y ON true;

ALTER TABLE ders.iptal_olayi DROP CONSTRAINT iptal_olayi_kaynak;
ALTER TABLE ders.iptal_olayi ADD CONSTRAINT iptal_olayi_kaynak
  CHECK (kaynak IN ('ogrenci','yonetim','istisna','akademi','ogretmen_yapamadi','plan_itirazi','min_katilimci'));
