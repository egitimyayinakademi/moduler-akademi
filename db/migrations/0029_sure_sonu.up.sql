-- 0029_sure_sonu (up)
-- Faz 3: sure sonu defter isi (kararlar/04 madde 40, K-7; ekip/faz3/05_sure_sonu.md). Suresi dolan paketin kalan hakki gunluk isle 'sure_sonu' satiriyla
--   defterden dusulur, paket 'suresi_doldu' olur, ogrenciye (ve 18 yas alti ise aktif velilerine) uygulama ici bildirim gider.
-- KAPSAM: (1) paket.sure_sonu_isle() DEFINER, argumansiz, idempotent (worker zamanlar); (2) 'sure_sonu' turu uygulama rolunden dogrudan yazilamaz (tur kilidi genisler).
-- FINANS ETKISI: Para tablolarina DOKUNMAZ. Yalniz hak sayisi duser (hak zaten kullanilamiyordu: paket.kullanilabilir_hak bitis_at'i dislar). Sure sonu paketine iade
--   yok (03_iade_duzeltme.md); iade talebi ACIK (bekliyor/onaylandi) paket ATLANIR (talep kapanana kadar hak yakilmaz). Defter satiri degismez/silinmez.
--   Suresi dolmus pakete sonradan donen hak (ogrencinin gec iptali -> 'iade' ayni pakete) bir sonraki turda yine dusulur (paket 'suresi_doldu' olsa da).
-- GUVENLIK: Arguman yok; hangi paketin ve ne kadarin dusulecegi veritabani durumundan gelir. Aktor sistem hesabidir (0027). Paket satiri kilitlenir (FOR UPDATE SKIP LOCKED):
--   eszamanli randevu/iade ile yaris yok, iki worker ayni paketi iki kez dusemez (idem_anahtari hak_surum icerir + kilit).
-- VERI ETKISI: Mevcut defter satirlari degismez. Ilk calismada suresi gecmis tum aktif paketler isaretlenir (tur basina en cok 500).
-- Geri alma (down): islev silinir, tur kilidi 0024 haline doner; yazilmis 'sure_sonu' satirlari ve paket durumlari KALIR.
-- Bagimlilik: 0004, 0005, 0015, 0024, 0026, 0027, 0028. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('verildi', 'acilis', 'duzeltme', 'fark', 'aktarim_giris', 'para_iade', 'sure_sonu') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION paket.sure_sonu_isle() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  sistem_aktor constant uuid := '00000000-0000-4000-8000-0000000000f1';
  p record; pk record; b bigint; n integer := 0; k record; metin text;
BEGIN
  FOR p IN
    SELECT op.id FROM paket.ogrenci_paketi op JOIN paket.hak_bakiye hb ON hb.ogrenci_paketi_id = op.id
     WHERE op.durum IN ('aktif', 'suresi_doldu') AND op.bitis_at <= clock_timestamp() AND hb.bakiye > 0
       AND NOT EXISTS (SELECT 1 FROM paket.iade_talebi it WHERE it.ogrenci_paketi_id = op.id AND it.durum IN ('bekliyor', 'onaylandi'))
     ORDER BY op.bitis_at, op.id
     LIMIT 500
  LOOP
    SELECT id, ogrenci_id, hak_surum, bitis_at INTO pk FROM paket.ogrenci_paketi
     WHERE id = p.id AND durum IN ('aktif', 'suresi_doldu') AND bitis_at <= clock_timestamp()
     FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;
    -- Kilit altinda yeniden dogrula (talep o arada acilmis olabilir).
    IF EXISTS (SELECT 1 FROM paket.iade_talebi it WHERE it.ogrenci_paketi_id = pk.id AND it.durum IN ('bekliyor', 'onaylandi')) THEN CONTINUE; END IF;
    SELECT COALESCE(sum(adet), 0) INTO b FROM paket.hak_defteri WHERE ogrenci_paketi_id = pk.id;
    IF b <= 0 THEN CONTINUE; END IF;
    INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, gecerlilik_bitis, olusturan_id, idem_anahtari)
    VALUES (pk.id, 'sure_sonu', -b::integer, 'Geçerlilik süresi doldu', pk.bitis_at, sistem_aktor, 'sure_sonu:' || pk.id::text || ':' || pk.hak_surum::text);
    UPDATE paket.ogrenci_paketi SET durum = 'suresi_doldu' WHERE id = pk.id AND durum = 'aktif';
    n := n + 1;
    FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(pk.ogrenci_id) a LOOP
      metin := CASE WHEN k.veli THEN k.cocuk_ad || ': kullanılmayan ' || b::text || ' ders hakkının' ELSE 'Kullanılmayan ' || b::text || ' ders hakkınızın' END
               || ' süresi ' || to_char(pk.bitis_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY') || ' tarihinde doldu.';
      PERFORM bildirim.gonder(k.kullanici_id, 'hak.suresi_doldu', CASE WHEN k.veli THEN 'Ders hakkının süresi doldu' ELSE 'Ders hakkınızın süresi doldu' END, metin,
        CASE WHEN k.veli THEN '/cocuk-odemeler' ELSE '/haklarim' END, 'sure_sonu:' || pk.id::text || ':' || pk.hak_surum::text);
    END LOOP;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION paket.sure_sonu_isle() FROM PUBLIC;
