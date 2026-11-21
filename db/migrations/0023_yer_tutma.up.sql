-- 0023_yer_tutma (up)
-- Faz 2 dilim 3 (ekip/faz2/02_yer_tutma.md; kararlar/04 madde 34). Kapi: P12-P14, P17, Y18-Y19.
-- KAPSAM: ders.yer_tutma (odemeden once tutulan randevu); iptal_olayi.kaynak'a 'yer_tutma_suresi' ve 'odeme_reddi'; katilim gorunumu esler (ogrenci_iptal);
--   paket.odeme_onayla / odeme_reddet GENISLER (yer tutmalari onaylar/iptal eder); yeni DEFINER ders.yer_tutma_sureleri_kapat (supurucu, aktorsuz calisir) ve ders.yer_tutma_odemesi (uygun acik odemenin KIMLIGI; Planlama odeme tablosunu goremez);
--   uygulama rolunun onay_bekliyor -> onaylandi gecisi KAPALI (yalniz DEFINER islevler onaylar).
-- FINANS ETKISI: Yer tutma hak HARCAMAZ (kullanildi satiri yok); suresi dolan/reddedilen/iptal edilen yer tutmada hak iadesi YAZILMAZ. Onayda yeni paketten
--   'kullanildi' -1 yazilir (odeme_onayla icinde, DEFINER; 0015 tur kilidi ve tum defter tetikleyicileri aynen gecerli). Bakiye yetmezse kalan yer tutma acik kalir.
-- DEFINER KUMESI: odeme_onayla, odeme_reddet (var, genisler) + ders.yer_tutma_sureleri_kapat ve ders.yer_tutma_odemesi (yeni). ders.yer_tutma_kapat INVOKER ve app'e kapali (yalniz DEFINER islevler cagirir).
-- GUVENLIK: app rolu onay_bekliyor randevuyu dogrudan onaylandi yapabiliyordu (odemesiz bedava ders); bu gecis artik tetikleyiciyle reddedilir.
-- VERI ETKISI: Mevcut veri degismez (Faz 1 onay_bekliyor uretmedi). Yeni tablo bos. Katilim gorunumu ayni kolonlarla yeniden tanimlanir.
-- Sure: bitis = LEAST(ders baslangici, GREATEST(yer tutma olusma, odeme son guncelleme) + 24 saat); odeme 'kontrol' iken SAYAC DONAR (dolmaz). Hesap gorunumdedir (bitis kolonu saklanmaz).
-- Geri alma (down): yer_tutma tablosu ve kayitlari silinir; onaylanmis yer tutmalarin randevu/hak satirlari KALIR (defter silinemez); acik yer tutma randevulari onay_bekliyor kalir.
-- Bagimlilik: 0014, 0015, 0019, 0021, 0022. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- Iptal kaynaklari ve katilim esleme -------------------------------------------------------------------------------------------------------------
ALTER TABLE ders.iptal_olayi DROP CONSTRAINT iptal_olayi_kaynak;
ALTER TABLE ders.iptal_olayi ADD CONSTRAINT iptal_olayi_kaynak
  CHECK (kaynak IN ('ogrenci','yonetim','istisna','akademi','ogretmen_yapamadi','plan_itirazi','min_katilimci','yer_tutma_suresi','odeme_reddi'));

CREATE OR REPLACE VIEW ders.katilim_gorunumu AS
SELECT r.id AS randevu_id, r.oturum_id, r.ogrenci_id, r.durum AS randevu_durum,
  CASE
    WHEN r.durum IN ('iptal','telafi_bekliyor') AND io.kaynak IS NOT NULL THEN
      CASE io.kaynak WHEN 'ogrenci' THEN 'ogrenci_iptal' WHEN 'ogretmen_yapamadi' THEN 'ogretmen_yapamadi' WHEN 'istisna' THEN 'istisna'
                     WHEN 'yer_tutma_suresi' THEN 'ogrenci_iptal' WHEN 'odeme_reddi' THEN 'ogrenci_iptal' ELSE 'akademi_iptal' END
    ELSE y.durum
  END AS katilim,
  y.surum AS yoklama_surum
FROM ders.randevu r
LEFT JOIN LATERAL (SELECT i.kaynak FROM ders.iptal_olayi i WHERE i.randevu_id = r.id ORDER BY i.olusma_at DESC, i.id DESC LIMIT 1) io ON true
LEFT JOIN LATERAL (SELECT yy.durum, yy.surum FROM ders.yoklama yy WHERE yy.randevu_id = r.id ORDER BY yy.surum DESC LIMIT 1) y ON true;

-- Yer tutma ---------------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE ders.yer_tutma (
  randevu_id   uuid PRIMARY KEY,
  odeme_id     uuid NOT NULL,
  ogrenci_id   uuid NOT NULL,
  durum        text NOT NULL DEFAULT 'acik' CHECK (durum IN ('acik', 'onaylandi', 'suresi_doldu', 'odeme_reddedildi', 'iptal')),
  olusma_at    timestamptz NOT NULL DEFAULT now(),
  kapanma_at   timestamptz,
  CONSTRAINT yer_tutma_randevu_fk FOREIGN KEY (randevu_id, ogrenci_id) REFERENCES ders.randevu (id, ogrenci_id),
  CONSTRAINT yer_tutma_odeme_fk   FOREIGN KEY (odeme_id, ogrenci_id)   REFERENCES paket.odeme (id, ogrenci_id),
  CONSTRAINT yer_tutma_kapanma CHECK ((durum = 'acik') = (kapanma_at IS NULL))
);
CREATE INDEX yer_tutma_odeme_idx ON ders.yer_tutma (odeme_id) WHERE durum = 'acik';
CREATE INDEX yer_tutma_ogrenci_idx ON ders.yer_tutma (ogrenci_id) WHERE durum = 'acik';

-- Ogrenci basina en cok 2 acik yer tutma (karar 34). Servis ogrenci profilini kilitler (L-8), sayim kilit altinda; bu ikinci kilittir.
CREATE FUNCTION ders.yer_tutma_azami_denetle() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM ders.yer_tutma WHERE ogrenci_id = NEW.ogrenci_id AND durum = 'acik') >= 2 THEN
    RAISE EXCEPTION 'ogrenci basina en cok 2 acik yer tutma' USING ERRCODE = 'check_violation', CONSTRAINT = 'yer_tutma_azami';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER yer_tutma_azami BEFORE INSERT ON ders.yer_tutma FOR EACH ROW EXECUTE FUNCTION ders.yer_tutma_azami_denetle();

-- Uygulama rolu yalniz 'acik' -> 'iptal' yapar (kendi/personel iptali); onaylandi/suresi_doldu/odeme_reddedildi yalniz DEFINER islevlerle.
CREATE FUNCTION ders.yer_tutma_app_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NOT (OLD.durum = 'acik' AND NEW.durum = 'iptal') THEN
    RAISE EXCEPTION 'yer tutma durumu uygulama rolunden yalniz acik -> iptal degisir' USING ERRCODE = 'check_violation', CONSTRAINT = 'yer_tutma_app_durum';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER yer_tutma_a_app_kilidi BEFORE UPDATE ON ders.yer_tutma FOR EACH ROW EXECUTE FUNCTION ders.yer_tutma_app_kilidi();

-- Odemesiz bedava ders yolu: app rolu onay_bekliyor randevuyu onaylandi yapamaz. Faz 1 onay_bekliyor uretmedi, mesru bir app yolu yok.
CREATE FUNCTION ders.randevu_onay_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND OLD.durum = 'onay_bekliyor' AND NEW.durum = 'onaylandi' THEN
    RAISE EXCEPTION 'onay bekleyen randevu uygulama rolunden onaylanamaz (yer tutma: odeme onayi)' USING ERRCODE = 'check_violation', CONSTRAINT = 'randevu_onay_kilitli';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER randevu_a_onay_kilidi BEFORE UPDATE OF durum ON ders.randevu
  FOR EACH ROW WHEN (OLD.durum IS DISTINCT FROM NEW.durum) EXECUTE FUNCTION ders.randevu_onay_kilidi();

-- Bitis ve donma: gorunum (saklanmaz). security_invoker: cagiranin RLS'i gecerli.
CREATE VIEW ders.yer_tutma_durumu WITH (security_invoker = true) AS
SELECT y.randevu_id, y.odeme_id, y.ogrenci_id, y.durum, y.olusma_at, y.kapanma_at, o.durum AS odeme_durum, (o.durum = 'kontrol') AS donuk,
       LEAST(lower(r.zaman_araligi), GREATEST(y.olusma_at, o.guncelleme_at) + interval '24 hours') AS bitis_at
FROM ders.yer_tutma y JOIN ders.randevu r ON r.id = y.randevu_id JOIN paket.odeme o ON o.id = y.odeme_id;

-- Ortak kapatma (INVOKER; yalniz asagidaki DEFINER islevlerin sahip rolunden cagrilir). Hak iadesi YAZMAZ: harcama olmadi. ---------------------------
CREATE FUNCTION ders.yer_tutma_kapat(p_randevu uuid, p_durum text, p_kaynak text, p_gerekce text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r ders.randevu%ROWTYPE;
BEGIN
  SELECT * INTO r FROM ders.randevu WHERE id = p_randevu FOR NO KEY UPDATE;
  IF FOUND AND r.durum = 'onay_bekliyor' THEN
    INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, olusturan_id, kaynak, gerekce) VALUES (r.id, r.oturum_id, ders.rls_aktor(), p_kaynak, p_gerekce);
    UPDATE ders.randevu SET durum = 'iptal', iptal_at = clock_timestamp(), guncelleme_at = now() WHERE id = r.id;
  END IF;
  UPDATE ders.yer_tutma SET durum = p_durum, kapanma_at = clock_timestamp() WHERE randevu_id = p_randevu AND durum = 'acik';
END $$;

-- Supurucu: suresi dolmus, odemesi 'kontrol' olmayan acik yer tutmalari kapatir. Aktorsuz calisir (API sureci), idempotent, SKIP LOCKED. ----------------
CREATE FUNCTION ders.yer_tutma_sureleri_kapat() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE h record; n integer := 0;
BEGIN
  FOR h IN SELECT randevu_id FROM ders.yer_tutma_durumu WHERE durum = 'acik' AND NOT donuk AND bitis_at <= clock_timestamp() ORDER BY randevu_id LOOP
    PERFORM 1 FROM ders.yer_tutma WHERE randevu_id = h.randevu_id AND durum = 'acik' FOR UPDATE SKIP LOCKED;
    CONTINUE WHEN NOT FOUND;
    -- Kilit altinda yeniden dogrula (arada odeme kontrole alinmis olabilir).
    PERFORM 1 FROM ders.yer_tutma_durumu WHERE randevu_id = h.randevu_id AND durum = 'acik' AND NOT donuk AND bitis_at <= clock_timestamp();
    CONTINUE WHEN NOT FOUND;
    PERFORM ders.yer_tutma_kapat(h.randevu_id, 'suresi_doldu', 'yer_tutma_suresi', 'Yer tutma suresi doldu');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Yer tutmaya uygun acik odemeyi bulur (yalniz KIMLIK doner). Randevuyu alan aktor (ogrenci kendisi ya da randevu.duzenle'li personel) odeme tablosunu goremeyebilir
-- (Planlama finans goremez); satis/odeme RLS'sini genisletmek yerine dar bir DEFINER islev: baska hicbir alan, tutar, kod donmez. STABLE, sabit search_path.
CREATE FUNCTION ders.yer_tutma_odemesi(p_ogrenci uuid, p_tur text, p_brans uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

-- Odeme onayi: 0021'deki islev + yer tutma onayi (ayni islem). Fark yalniz FOR dongusudur. -----------------------------------------------------
CREATE OR REPLACE FUNCTION paket.odeme_onayla(p_odeme uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  s paket.satis%ROWTYPE;
  dort_goz integer;
  yeni_paket uuid;
  yeni_bitis timestamptz;
  simdi timestamptz := clock_timestamp();
  -- Paket baslangici ISLEM BASLANGICI (now): defter tetikleyicisi paketin "basladi mi" kontrolunu now() ile yapar; clock_timestamp() ile yazilan
  -- baslangic ayni islemde "henuz baslamadi" sayilirdi.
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

  -- Yer tutmalar: ders baslangicina gore sirayla, bakiye yettigi kadar; brans/tur/sure/durum uymayan ya da dersi baslamis olan acik kalir (supurucu kapatir).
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

-- Ret: 0021'deki islev + bagli yer tutmalarin iptali (hak iadesi yok). -------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION ders.yer_tutma_sureleri_kapat(), ders.yer_tutma_kapat(uuid, text, text, text), ders.yer_tutma_odemesi(uuid, text, uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION ders.yer_tutma_sureleri_kapat(), ders.yer_tutma_odemesi(uuid, text, uuid) TO akademi_app;
  END IF;
END $$;

-- RLS ---------------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE ders.yer_tutma ENABLE ROW LEVEL SECURITY;
CREATE POLICY yer_tutma_oku ON ders.yer_tutma FOR SELECT
  USING (ders.rls_izinli(ARRAY['randevu.goruntule', 'finans.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));
CREATE POLICY yer_tutma_ekle ON ders.yer_tutma FOR INSERT
  WITH CHECK (ders.rls_izinli(ARRAY['randevu.duzenle']) OR ders.rls_ogrenci_kendisi(ogrenci_id));
CREATE POLICY yer_tutma_guncelle ON ders.yer_tutma FOR UPDATE
  USING (ders.rls_iptal_yaz(randevu_id)) WITH CHECK (ders.rls_iptal_yaz(randevu_id));
