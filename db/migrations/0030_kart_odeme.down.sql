-- 0030_kart_odeme (down)
-- VERI ETKISI: kart denemesi tablosu ve kayitlari SILINIR; odeme onay/ret islevleri 0023 haline doner; odeme durumu bildirimi durur (uretilmis bildirimler kalir).
-- 'kart' yontemli odeme varsa yontem CHECK geri kurulamaz ve down BASARISIZ olur (veri korunur). Canlida kullanilmaz.
DROP TRIGGER odeme_z_durum_bildirim ON paket.odeme;
DROP FUNCTION bildirim.odeme_durumu();
DROP FUNCTION paket.kart_odeme_sonuclandir(text, boolean, bigint, text, text);
DROP FUNCTION paket.kart_finansa_bildir(uuid, text);
DROP FUNCTION paket.kart_odeme_bul(text);
DROP FUNCTION paket.kart_belirsizleri_bildir();
DROP FUNCTION paket.kart_mutabakat_adaylari();
DROP FUNCTION paket.kart_odeme_token_yaz(uuid, text);
DROP FUNCTION paket.kart_odeme_baslat(uuid);

CREATE OR REPLACE FUNCTION paket.odeme_onayla(p_odeme uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  s paket.satis%ROWTYPE;
  dort_goz integer;
  yeni_paket uuid;
  yeni_bitis timestamptz;
  simdi timestamptz := clock_timestamp();
  bas timestamptz := now();
  kalan integer;
  h record;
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

  yeni_bitis := bas + make_interval(days => s.gecerlilik_gun_anlik);
  INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, durum, ders_turu, brans_id)
  VALUES (s.ogrenci_id, s.paket_tanimi_id, s.ders_sayisi_anlik, s.net_kurus, bas, yeni_bitis, 'aktif', s.ders_turu, s.brans_id)
  RETURNING id INTO yeni_paket;

  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, neden, odeme_id, gecerlilik_bitis, olusturan_id, idem_anahtari)
  VALUES (yeni_paket, 'verildi', s.ders_sayisi_anlik, s.net_kurus, NULL, o.id, yeni_bitis, aktor, 'odeme:' || o.id::text);

  UPDATE paket.odeme SET durum = 'basarili', karar_veren_id = aktor, karar_at = simdi, ogrenci_paketi_id = yeni_paket, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.satis SET durum = 'odendi', guncelleme_at = simdi WHERE id = s.id;

  kalan := s.ders_sayisi_anlik;
  FOR h IN
    SELECT y.randevu_id, lower(r.zaman_araligi) AS bas
      FROM ders.yer_tutma y
      JOIN ders.randevu r ON r.id = y.randevu_id
      JOIN ders.ders_oturumu d ON d.id = r.oturum_id
      JOIN ders.kurs k ON k.id = d.kurs_id
     WHERE y.odeme_id = o.id AND y.durum = 'acik' AND r.durum = 'onay_bekliyor'
       AND d.tur = s.ders_turu AND k.brans_id = s.brans_id AND lower(r.zaman_araligi) > simdi AND lower(r.zaman_araligi) < yeni_bitis
     ORDER BY lower(r.zaman_araligi), r.id
       FOR UPDATE OF y, r
  LOOP
    EXIT WHEN kalan < 1;
    UPDATE ders.randevu SET durum = 'onaylandi', guncelleme_at = now() WHERE id = h.randevu_id;
    INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id, olusturan_id) VALUES (yeni_paket, 'kullanildi', -1, h.randevu_id, aktor);
    UPDATE ders.yer_tutma SET durum = 'onaylandi', kapanma_at = simdi WHERE randevu_id = h.randevu_id;
    kalan := kalan - 1;
  END LOOP;
  RETURN yeni_paket;
END $$;

CREATE OR REPLACE FUNCTION paket.odeme_reddet(p_odeme uuid, p_neden text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  simdi timestamptz := clock_timestamp();
  h record;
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
  FOR h IN SELECT randevu_id FROM ders.yer_tutma WHERE odeme_id = o.id AND durum = 'acik' ORDER BY randevu_id FOR UPDATE LOOP
    PERFORM ders.yer_tutma_kapat(h.randevu_id, 'odeme_reddedildi', 'odeme_reddi', 'Odeme reddedildi');
  END LOOP;
END $$;

DROP FUNCTION paket.odeme_onay_uygula(uuid, uuid);
DROP FUNCTION paket.kart_denemesi_suruyor(uuid);
DROP TABLE paket.kart_odeme_denemesi;
DROP FUNCTION paket.kart_deneme_degistirilemez();

ALTER TABLE paket.odeme DROP CONSTRAINT odeme_yontem_check;
ALTER TABLE paket.odeme ADD CONSTRAINT odeme_yontem_check CHECK (yontem IN ('havale', 'elden'));
