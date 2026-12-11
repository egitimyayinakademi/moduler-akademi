-- 0030_kart_odeme (up)
-- Faz 3: iyzico ile kartla odeme (kullanici karari 2026-11-27: iyzico; hesap yok, sandbox ile kodlanir, canli anahtari kullanici girer). Tasarim: ekip/faz3/06_kart_odeme.md.
-- KAPSAM: (1) paket.odeme.yontem 'kart' alir; (2) paket.kart_odeme_denemesi (iyzico Checkout Form oturumu; kart verisi SAKLANMAZ, yalniz iyzico odeme no);
--   (3) DEFINER islevler: kart_odeme_baslat, kart_odeme_token_yaz, kart_odeme_sonuclandir; ortak onay govdesi paket.odeme_onay_uygula (kimseye EXECUTE yok);
--   (4) odeme_onayla/odeme_reddet: kart denemesi surerken (30 dk) elle onay/ret REDDEDILIR (cift tahsilat riski); (5) odeme durumu degisince ogrenciye ve
--   18 yas alti ise velilerine uygulama ici bildirim; kart cakismasinda finans personeline bildirim.
-- FINANS ETKISI: Hak yazimi ayni govdeden (odeme_onayla'nin 0023 hali birebir) gecer: paket + 'verildi' + bagli yer tutmalar. Kartla onayda aktor SISTEM hesabidir,
--   dort goz uygulanmaz (onay insan degil, iyzico'nun sunucudan sunucuya dogrulanmis sonucudur: API imzayi ve tutari dogrular, DB tutari yeniden karsilastirir).
--   Odenen tutar satis net tutarina esit degilse odeme ONAYLANMAZ (deneme 'tutar_uyusmazligi', finans elle bakar). Odeme bu arada kapanmissa (elle onay/ret, baska
--   deneme) para alinmis olsa da hak yazilmaz: deneme 'cakisma' olur ve finansa bildirim gider (iyzico panelinden iade gerekir). Para hicbir durumda sessizce kaybolmaz.
-- GUVENLIK: Baslatma yalniz odemenin sahibi ogrenci (ders.rls_ogrenci_kendisi) ve yalniz 'bekleniyor' durumundaki havale/kart odemesi icin; saatte en cok 10 deneme.
--   Sonuclandirma yalniz sistem aktoruyle (API geri donus ucu) ve yalniz bilinen token ile. Tekrar gelen geri donus ayni sonucu dondurur (idempotent).
-- VERI ETKISI: Mevcut veri degismez; yontem CHECK genisler. Yeni tablo bos.
-- Geri alma (down): islevler 0023 haline doner, tablo ve bildirim tetikleyicisi silinir. 'kart' odemesi varsa down BASARISIZ olur (yontem CHECK geri kurulamaz).
-- Bagimlilik: 0021, 0022, 0023, 0026, 0027, 0028. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- 1) Yontem ----------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE paket.odeme DROP CONSTRAINT odeme_yontem_check;
ALTER TABLE paket.odeme ADD CONSTRAINT odeme_yontem_check CHECK (yontem IN ('havale', 'elden', 'kart'));

-- 2) Deneme tablosu ----------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE paket.kart_odeme_denemesi (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),     -- iyzico conversationId ve basketId
  odeme_id         uuid   NOT NULL REFERENCES paket.odeme (id),
  ogrenci_id       uuid   NOT NULL REFERENCES kisi.ogrenci_profili (id),
  baslatan_id      uuid   NOT NULL REFERENCES kimlik.kullanici (id),
  tutar_kurus      bigint NOT NULL CHECK (tutar_kurus > 0),
  token            text   UNIQUE CHECK (token IS NULL OR (length(token) BETWEEN 8 AND 200 AND token ~ '^[A-Za-z0-9_-]+$')),
  durum            text   NOT NULL DEFAULT 'basladi' CHECK (durum IN ('basladi', 'basarili', 'basarisiz', 'tutar_uyusmazligi', 'cakisma')),
  odenen_kurus     bigint CHECK (odenen_kurus IS NULL OR odenen_kurus >= 0),
  iyzico_odeme_no  text   CHECK (iyzico_odeme_no IS NULL OR length(iyzico_odeme_no) <= 64),
  hata             text   CHECK (hata IS NULL OR length(hata) <= 300),
  olusma_at        timestamptz NOT NULL DEFAULT now(),
  sonuc_at         timestamptz,
  CONSTRAINT kart_deneme_sonuc CHECK (durum = 'basladi' OR sonuc_at IS NOT NULL),
  CONSTRAINT kart_deneme_basarili CHECK (durum NOT IN ('basarili', 'cakisma', 'tutar_uyusmazligi') OR (iyzico_odeme_no IS NOT NULL AND odenen_kurus IS NOT NULL))
);
CREATE INDEX kart_odeme_denemesi_odeme_idx ON paket.kart_odeme_denemesi (odeme_id, olusma_at DESC);
CREATE UNIQUE INDEX kart_odeme_denemesi_basarili_uq ON paket.kart_odeme_denemesi (odeme_id) WHERE durum = 'basarili';
-- Sonuc yazildiktan sonra satir degismez (kayit). Yalniz DEFINER islevler yazar; uygulama rolunun tablo yetkisi yalniz SELECT.
CREATE FUNCTION paket.kart_deneme_degistirilemez() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- 'basarisiz' -> basarili/cakisma/tutar_uyusmazligi: ilk sonuc (mutabakat ya da erken donus) basarisiz derken iyzico sonradan odemeyi tamamlamis olabilir.
  IF TG_OP <> 'UPDATE' OR OLD.durum NOT IN ('basladi', 'basarisiz') OR (OLD.durum = 'basarisiz' AND NEW.durum = 'basarisiz')
     OR (NEW.id, NEW.odeme_id, NEW.ogrenci_id, NEW.baslatan_id, NEW.tutar_kurus, NEW.olusma_at) IS DISTINCT FROM (OLD.id, OLD.odeme_id, OLD.ogrenci_id, OLD.baslatan_id, OLD.tutar_kurus, OLD.olusma_at)
     OR (OLD.token IS NOT NULL AND NEW.token IS DISTINCT FROM OLD.token) THEN
    RAISE EXCEPTION 'kart odeme denemesi degistirilemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_deneme_degistirilemez';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kart_deneme_degistirilemez BEFORE UPDATE OR DELETE ON paket.kart_odeme_denemesi FOR EACH ROW EXECUTE FUNCTION paket.kart_deneme_degistirilemez();
CREATE TRIGGER kart_deneme_bosaltilamaz BEFORE TRUNCATE ON paket.kart_odeme_denemesi FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();

ALTER TABLE paket.kart_odeme_denemesi ENABLE ROW LEVEL SECURITY;
CREATE POLICY kart_deneme_oku ON paket.kart_odeme_denemesi FOR SELECT
  USING (ders.rls_izinli(ARRAY['finans.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));

-- Kart denemesi suruyor mu (elle onay/ret engeli). Pencere: iyzico odeme formu oturumu ~30 dk.
CREATE FUNCTION paket.kart_denemesi_suruyor(p_odeme uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM paket.kart_odeme_denemesi WHERE odeme_id = p_odeme AND durum = 'basladi' AND token IS NOT NULL
                                                    AND olusma_at > clock_timestamp() - interval '30 minutes')
$$;

-- 3) Ortak onay govdesi (0023 odeme_onayla'nin yetki/dort goz SONRASI kismi, birebir). Kimseye EXECUTE yok: yalniz sahip rolun DEFINER islevleri cagirir. ---------
CREATE FUNCTION paket.odeme_onay_uygula(p_odeme uuid, p_aktor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  o paket.odeme%ROWTYPE;
  s paket.satis%ROWTYPE;
  yeni_paket uuid;
  yeni_bitis timestamptz;
  simdi timestamptz := clock_timestamp();
  bas timestamptz := now();
  kalan integer;
  h record;
BEGIN
  SELECT * INTO o FROM paket.odeme WHERE id = p_odeme FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'odeme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  IF o.durum NOT IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap') THEN
    RAISE EXCEPTION 'odeme onaylanabilir durumda degil (%)', o.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_durum_gecis';
  END IF;
  SELECT * INTO s FROM paket.satis WHERE id = o.satis_id FOR UPDATE;

  yeni_bitis := bas + make_interval(days => s.gecerlilik_gun_anlik);
  INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, durum, ders_turu, brans_id)
  VALUES (s.ogrenci_id, s.paket_tanimi_id, s.ders_sayisi_anlik, s.net_kurus, bas, yeni_bitis, 'aktif', s.ders_turu, s.brans_id)
  RETURNING id INTO yeni_paket;

  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, neden, odeme_id, gecerlilik_bitis, olusturan_id, idem_anahtari)
  VALUES (yeni_paket, 'verildi', s.ders_sayisi_anlik, s.net_kurus, NULL, o.id, yeni_bitis, p_aktor, 'odeme:' || o.id::text);

  UPDATE paket.odeme SET durum = 'basarili', karar_veren_id = p_aktor, karar_at = simdi, ogrenci_paketi_id = yeni_paket, guncelleme_at = simdi WHERE id = o.id;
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
    INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id, olusturan_id) VALUES (yeni_paket, 'kullanildi', -1, h.randevu_id, p_aktor);
    UPDATE ders.yer_tutma SET durum = 'onaylandi', kapanma_at = simdi WHERE randevu_id = h.randevu_id;
    kalan := kalan - 1;
  END LOOP;
  RETURN yeni_paket;
END $$;
REVOKE ALL ON FUNCTION paket.odeme_onay_uygula(uuid, uuid) FROM PUBLIC;

-- 4) Elle onay ve ret: 0023 hali + kart denemesi engeli. Kart odemesi (yontem 'kart') elle onaylanamaz: yalniz iyzico sonucu onaylar. ------------------
CREATE OR REPLACE FUNCTION paket.odeme_onayla(p_odeme uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  o paket.odeme%ROWTYPE;
  s paket.satis%ROWTYPE;
  dort_goz integer;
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
  IF o.yontem = 'kart' OR paket.kart_denemesi_suruyor(o.id) THEN
    RAISE EXCEPTION 'kartla odeme suruyor ya da kart odemesi elle onaylanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_kart_suruyor';
  END IF;
  SELECT * INTO s FROM paket.satis WHERE id = o.satis_id FOR UPDATE;
  SELECT deger INTO dort_goz FROM paket.finans_ayar WHERE anahtar = 'odeme.dort_goz';
  IF COALESCE(dort_goz, 1) = 1 AND s.olusturan_id = aktor THEN
    RAISE EXCEPTION 'satisi kaydeden ayni odemeyi onaylayamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_dort_goz';
  END IF;
  RETURN paket.odeme_onay_uygula(o.id, aktor);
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
  IF paket.kart_denemesi_suruyor(o.id) THEN
    RAISE EXCEPTION 'kartla odeme suruyor' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_kart_suruyor';
  END IF;
  PERFORM 1 FROM paket.satis WHERE id = o.satis_id FOR UPDATE;
  UPDATE paket.odeme SET durum = 'reddedildi', ret_nedeni = p_neden, karar_veren_id = aktor, karar_at = simdi, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.satis SET durum = 'iptal', guncelleme_at = simdi WHERE id = o.satis_id;
  FOR h IN SELECT randevu_id FROM ders.yer_tutma WHERE odeme_id = o.id AND durum = 'acik' ORDER BY randevu_id FOR UPDATE LOOP
    PERFORM ders.yer_tutma_kapat(h.randevu_id, 'odeme_reddedildi', 'odeme_reddi', 'Odeme reddedildi');
  END LOOP;
END $$;

-- 5) Kartla odeme baslatma: aktor odemenin sahibi ogrenci. Donus: deneme ve iyzico formu icin alici bilgisi (yalniz ad, soyad, e-posta, telefon). ----------
CREATE FUNCTION paket.kart_odeme_baslat(p_odeme uuid)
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

-- iyzico formu acildiktan sonra token denemeye yazilir (yalniz baslatan, yalniz bir kez).
CREATE FUNCTION paket.kart_odeme_token_yaz(p_deneme uuid, p_token text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE aktor uuid := ders.rls_aktor();
BEGIN
  UPDATE paket.kart_odeme_denemesi SET token = p_token WHERE id = p_deneme AND baslatan_id = aktor AND token IS NULL AND durum = 'basladi';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deneme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
END $$;

-- Ozel: token'la denemeyi bulur (geri donus ucu kimliksizdir; yalniz bilinen token sonuca ulasir). Sistem aktoru disinda kimse cagiramaz.
CREATE FUNCTION paket.kart_odeme_bul(p_token text) RETURNS TABLE (deneme_id uuid, durum text, tutar_kurus bigint, odeme_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS DISTINCT FROM '00000000-0000-4000-8000-0000000000f1'::uuid THEN
    RAISE EXCEPTION 'yalniz sistem' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  RETURN QUERY SELECT k.id, k.durum, k.tutar_kurus, k.odeme_id FROM paket.kart_odeme_denemesi k WHERE k.token = p_token;
END $$;

-- Mutabakat adaylari: token'i olan, formu suresi gecmis (35 dk) ama sonucu yazilmamis denemeler (geri donus hic gelmediyse). Yalniz sistem.
CREATE FUNCTION paket.kart_mutabakat_adaylari() RETURNS TABLE (deneme_id uuid, token text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS DISTINCT FROM '00000000-0000-4000-8000-0000000000f1'::uuid THEN
    RAISE EXCEPTION 'yalniz sistem' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  RETURN QUERY SELECT k.id, k.token FROM paket.kart_odeme_denemesi k
    WHERE k.durum = 'basladi' AND k.token IS NOT NULL AND k.olusma_at < clock_timestamp() - interval '35 minutes' AND k.olusma_at > clock_timestamp() - interval '7 days'
    ORDER BY k.olusma_at LIMIT 50;
END $$;

-- Belirsiz kalan denemeler: 24 saattir sonucu alinamayan (iyzico gecici hata, geri donus yok) token'li denemeler finansa BIR KEZ bildirilir.
-- Deneme 'basladi' kalir (mutabakat 7 gun bakmayi surdurur); hata alani bildirim isareti olarak yazilir. Yalniz sistem. Donus: bildirilen sayisi.
CREATE FUNCTION paket.kart_belirsizleri_bildir() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record; n integer := 0;
BEGIN
  IF ders.rls_aktor() IS DISTINCT FROM '00000000-0000-4000-8000-0000000000f1'::uuid THEN
    RAISE EXCEPTION 'yalniz sistem' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  FOR k IN SELECT id FROM paket.kart_odeme_denemesi
            WHERE durum = 'basladi' AND token IS NOT NULL AND hata IS NULL AND olusma_at < clock_timestamp() - interval '24 hours'
            ORDER BY olusma_at LIMIT 50 FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE paket.kart_odeme_denemesi SET hata = 'Sonuc 24 saattir alinamadi; finansa bildirildi' WHERE id = k.id;
    PERFORM paket.kart_finansa_bildir(k.id, 'Kartla ödemenin sonucu 24 saattir iyzico''dan alınamadı; para çekilmiş olabilir. iyzico panelinden kontrol edin.');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- 6) Sonuclandirma: API iyzico'dan (sunucudan sunucuya, imza dogrulanmis) sonucu aldiktan sonra cagirir. Donus: denemenin son durumu. -----------------------
CREATE FUNCTION paket.kart_odeme_sonuclandir(p_token text, p_basarili boolean, p_odenen_kurus bigint, p_iyzico_odeme_no text, p_hata text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  sistem_aktor constant uuid := '00000000-0000-4000-8000-0000000000f1';
  d paket.kart_odeme_denemesi%ROWTYPE;
  o paket.odeme%ROWTYPE;
  simdi timestamptz := clock_timestamp();
  k record;
BEGIN
  IF ders.rls_aktor() IS DISTINCT FROM sistem_aktor THEN
    RAISE EXCEPTION 'yalniz sistem' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_yetki';
  END IF;
  SELECT * INTO d FROM paket.kart_odeme_denemesi WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deneme yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_bulunamadi';
  END IF;
  IF d.durum NOT IN ('basladi', 'basarisiz') THEN RETURN d.durum; END IF;   -- tekrar gelen geri donus
  IF d.durum = 'basarisiz' AND NOT p_basarili THEN RETURN 'basarisiz'; END IF;

  IF NOT p_basarili THEN
    UPDATE paket.kart_odeme_denemesi SET durum = 'basarisiz', hata = left(COALESCE(p_hata, 'Odeme tamamlanmadi'), 300), sonuc_at = simdi,
           iyzico_odeme_no = p_iyzico_odeme_no, odenen_kurus = p_odenen_kurus WHERE id = d.id;
    -- iyzico odeme numarasi varsa para cekilmis olabilir (inceleme, imza hatasi): finans iyzico panelinden bakar. Hak yazilmaz.
    IF p_iyzico_odeme_no IS NOT NULL THEN
      PERFORM paket.kart_finansa_bildir(d.id, 'Kartla ödeme sonucu doğrulanamadı ya da iyzico incelemesinde; ödeme onaylanmadı. iyzico panelinden kontrol edin.');
    END IF;
    RETURN 'basarisiz';
  END IF;
  IF p_iyzico_odeme_no IS NULL OR p_odenen_kurus IS NULL THEN
    RAISE EXCEPTION 'basarili sonucta odeme no ve tutar zorunlu' USING ERRCODE = 'check_violation', CONSTRAINT = 'kart_deneme_basarili';
  END IF;
  IF p_odenen_kurus <> d.tutar_kurus THEN
    UPDATE paket.kart_odeme_denemesi SET durum = 'tutar_uyusmazligi', odenen_kurus = p_odenen_kurus, iyzico_odeme_no = p_iyzico_odeme_no, sonuc_at = simdi,
           hata = 'Odenen tutar beklenenden farkli' WHERE id = d.id;
    PERFORM paket.kart_finansa_bildir(d.id, 'Kartla ödenen tutar beklenenden farklı; ödeme onaylanmadı, elle bakılmalı.');
    RETURN 'tutar_uyusmazligi';
  END IF;

  SELECT * INTO o FROM paket.odeme WHERE id = d.odeme_id FOR UPDATE;
  IF o.durum NOT IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap') THEN
    UPDATE paket.kart_odeme_denemesi SET durum = 'cakisma', odenen_kurus = p_odenen_kurus, iyzico_odeme_no = p_iyzico_odeme_no, sonuc_at = simdi,
           hata = 'Odeme kapanmisti; iade gerekir' WHERE id = d.id;
    PERFORM paket.kart_finansa_bildir(d.id, 'Kartla ödeme alındı ama ödeme kaydı zaten kapanmıştı; iyzico panelinden iade gerekir.');
    RETURN 'cakisma';
  END IF;
  UPDATE paket.odeme SET yontem = 'kart', referans = 'iyzico:' || p_iyzico_odeme_no, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.kart_odeme_denemesi SET durum = 'basarili', odenen_kurus = p_odenen_kurus, iyzico_odeme_no = p_iyzico_odeme_no, sonuc_at = simdi WHERE id = d.id;
  PERFORM paket.odeme_onay_uygula(o.id, sistem_aktor);
  RETURN 'basarili';
END $$;

-- Cakisma/tutar farki: finans.duzenle izinli aktif personele bildirim (sistem aktoru haric).
CREATE FUNCTION paket.kart_finansa_bildir(p_deneme uuid, p_metin text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record;
BEGIN
  FOR k IN SELECT y.kullanici_id FROM kimlik.kullanici_yetki y
            WHERE 'finans.duzenle' = ANY (y.izinler) AND y.kullanici_id <> '00000000-0000-4000-8000-0000000000f1'::uuid
              AND EXISTS (SELECT 1 FROM kimlik.kullanici u WHERE u.id = y.kullanici_id AND u.durum = 'aktif' AND u.silindi_at IS NULL)
  LOOP
    PERFORM bildirim.gonder(k.kullanici_id, 'odeme.kart_sorun', 'Kartla ödemede sorun', p_metin, '/finans', 'kart:' || p_deneme::text);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION paket.kart_odeme_baslat(uuid), paket.kart_odeme_token_yaz(uuid, text), paket.kart_odeme_bul(text), paket.kart_mutabakat_adaylari(), paket.kart_belirsizleri_bildir(),
  paket.kart_odeme_sonuclandir(text, boolean, bigint, text, text), paket.kart_finansa_bildir(uuid, text), paket.kart_denemesi_suruyor(uuid) FROM PUBLIC;

-- 7) Odeme durumu bildirimi (ogrenci + 18 alti aktif veli). Metin ic not/ret nedeni TASIMAZ. ------------------------------------------------------------
CREATE FUNCTION bildirim.odeme_durumu() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record; baslik text; metin text; ders integer;
BEGIN
  SELECT s.ders_sayisi_anlik INTO ders FROM paket.satis s WHERE s.id = NEW.satis_id;
  IF NEW.durum = 'basarili' AND OLD.durum <> 'iade_bekliyor' THEN
    baslik := 'Ödemeniz onaylandı'; metin := 'Ödemeniz onaylandı; ' || ders::text || ' ders hakkı tanımlandı.';
  ELSIF NEW.durum = 'reddedildi' THEN
    baslik := 'Ödemeniz onaylanmadı'; metin := 'Ödemeniz onaylanmadı. Ayrıntı için akademiyle iletişime geçebilirsiniz.';
  ELSIF NEW.durum IN ('eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap') THEN
    baslik := 'Ödemeniz için bilgi gerekiyor'; metin := 'Ödemenizle ilgili ek bilgi gerekiyor. Ödemelerim ekranından bakabilirsiniz.';
  ELSIF NEW.durum IN ('kismi_iade', 'tam_iade') THEN
    baslik := 'İadeniz tamamlandı'; metin := 'İade işleminiz tamamlandı.';
  ELSE
    RETURN NEW;
  END IF;
  FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(NEW.ogrenci_id) a LOOP
    PERFORM bildirim.gonder(k.kullanici_id, 'odeme.durum',
      CASE WHEN k.veli THEN replace(baslik, 'Ödemeniz', 'Ödeme') ELSE baslik END,
      CASE WHEN k.veli THEN k.cocuk_ad || ': ' || metin ELSE metin END,
      CASE WHEN k.veli THEN '/cocuk-odemeler' ELSE '/odemelerim' END,
      'odeme:' || NEW.id::text || ':' || NEW.durum || ':' || (extract(epoch FROM NEW.guncelleme_at) * 1000)::bigint::text);
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER odeme_z_durum_bildirim AFTER UPDATE OF durum ON paket.odeme
  FOR EACH ROW WHEN (OLD.durum IS DISTINCT FROM NEW.durum) EXECUTE FUNCTION bildirim.odeme_durumu();
