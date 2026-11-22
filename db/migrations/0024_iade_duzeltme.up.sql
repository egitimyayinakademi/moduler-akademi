-- 0024_iade_duzeltme (up)
-- Faz 2 dilim 4 (ekip/faz2/03_iade_duzeltme.md; PLAN 3, 4/9; kararlar/04 madde 4, 7, 15, 21, 22, 29). Kapi: P3, P7-P11, P15, Y16, Y17.
-- KAPSAM: hak defterine yeni tur 'para_iade' (adet < 0, tutar zorunlu); paket.iade_talebi ve paket.hak_duzeltme_talebi; IKI KISI ONAYI veritabaninda
--   (CHECK + islev ici denetim); formul SQL'de (paket.iade_hesapla; shared/iade.ts ile birebir, sinama: apps/api/test/iade-pg.test.ts);
--   BES yeni SECURITY DEFINER islev: iade_talep_et, iade_karar_ver, iade_tamamla, hak_duzeltme_talep_et, hak_duzeltme_karar_ver.
-- FINANS ETKISI: Yeni hak/para yazan yollar YALNIZ bu islevlerdir ('para_iade' ve 'duzeltme' turleri uygulama rolunden dogrudan yazilamaz: tur kilidi genisler).
--   iade tabani = odenen NET tutar (liste degil); telafi ve acilis haklari tabana girmez; yuvarlama farki son iadeye duser (kumulatif taban); toplam iade
--   odenen net tutari ASAMAZ (tetikleyici, ikinci kilit). Iade parayi hesaptan CIKARMAZ: banka islemi disarida, burada KAYIT tutulur (iade_tamamla: banka referansi).
--   odeme.durum: basarili/kismi_iade -> iade_bekliyor -> kismi_iade | tam_iade (0021 gecis tetikleyicisi). Defter satiri degismez/silinmez.
-- DEFINER GEREKCESI: aktor istemci parametresi degil app.aktor_id'dir (ders.rls_aktor); izin, durum, talep eden != onaylayan, hesap yeniden hesaplanir, hepsi islevde.
--   Sabit search_path, PUBLIC'e kapali. Talep tablolari uygulama rolunden yalniz OKUNUR (yazma yok).
-- VERI ETKISI: Mevcut veri degismez. Yeni tablolar bos. hak_defteri tur/yon CHECK'leri genisler (mevcut satirlar gecerli kalir).
-- Geri alma (down): talep tablolari ve islevler silinir; 'para_iade' satiri varsa geri alma BASARISIZ olur (defter silinemez); canlida asla.
-- Bagimlilik: 0004, 0005, 0015, 0021, 0022, 0023. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

-- Hak defteri: yeni tur -------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_tur_check;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_tur_check CHECK (tur IN (
  'verildi','kullanildi','iade','telafi','aktarim_cikis','aktarim_giris','fark','duzeltme','acilis','sure_sonu','para_iade'));
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_yon;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_yon CHECK (
  (tur IN ('verildi','iade','telafi','aktarim_giris','acilis') AND adet > 0) OR
  (tur IN ('kullanildi','aktarim_cikis','sure_sonu','para_iade') AND adet < 0) OR
  (tur IN ('fark','duzeltme'))
);
-- Para iadesi: odemeye bagli, pozitif tutar, randevusuz.
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_para_iade_tutar CHECK (
  tur <> 'para_iade' OR (tutar_kurus IS NOT NULL AND tutar_kurus > 0 AND odeme_id IS NOT NULL AND randevu_id IS NULL)
) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_para_iade_tutar;

-- Tur kilidi: para_iade de uygulama rolunden dogrudan yazilamaz (0021 listesi + para_iade).
CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('verildi', 'acilis', 'duzeltme', 'fark', 'aktarim_giris', 'para_iade') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;

-- Toplam para iadesi odenen net tutari ve paketin ders sayisini asamaz (ikinci kilit; bakiye tetikleyicisi paket satirini kilitledikten sonra calisir: c_ > bakiye).
CREATE FUNCTION paket.hak_defteri_para_iade_toplam() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE net bigint; dsayi integer; onceki_k bigint; onceki_d bigint;
BEGIN
  IF NEW.tur = 'para_iade' THEN
    SELECT net_tutar_kurus, ders_sayisi_anlik INTO net, dsayi FROM paket.ogrenci_paketi WHERE id = NEW.ogrenci_paketi_id;
    SELECT COALESCE(sum(tutar_kurus), 0), COALESCE(-sum(adet), 0) INTO onceki_k, onceki_d
      FROM paket.hak_defteri WHERE ogrenci_paketi_id = NEW.ogrenci_paketi_id AND tur = 'para_iade';
    IF onceki_k + NEW.tutar_kurus > net OR onceki_d - NEW.adet > dsayi THEN
      RAISE EXCEPTION 'para iadesi odenen tutari/ders sayisini asamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'para_iade_toplam';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hak_defteri_c_para_iade_toplam BEFORE INSERT ON paket.hak_defteri FOR EACH ROW EXECUTE FUNCTION paket.hak_defteri_para_iade_toplam();

-- Iade formulu (shared/iade.ts, surum 1). INVOKER: yalniz okur; hesap hem onizlemede hem DEFINER islevlerde ayni kaynaktan gelir. --------------------------
CREATE FUNCTION paket.iade_hesapla(p_paket uuid, p_istenen integer DEFAULT NULL)
RETURNS TABLE (iade_ders integer, iade_kurus bigint, kalan_iade_ders integer, kalan_kurus bigint) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE net bigint; dsayi integer; bak integer; taban integer; onceki_d integer; onceki_k bigint; kul integer; kalan integer; ist integer; toplam integer; hedef bigint;
BEGIN
  SELECT p.net_tutar_kurus, p.ders_sayisi_anlik INTO net, dsayi FROM paket.ogrenci_paketi p WHERE p.id = p_paket;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT COALESCE(sum(h.adet), 0)::integer,
         COALESCE(sum(h.adet) FILTER (WHERE h.tur IN ('telafi', 'acilis')), 0)::integer,
         COALESCE(-sum(h.adet) FILTER (WHERE h.tur = 'para_iade'), 0)::integer,
         COALESCE(sum(h.tutar_kurus) FILTER (WHERE h.tur = 'para_iade'), 0)
    INTO bak, taban, onceki_d, onceki_k FROM paket.hak_defteri h WHERE h.ogrenci_paketi_id = p_paket;
  kul := greatest(0, bak - taban);
  kalan := greatest(0, least(kul, dsayi - onceki_d));
  ist := COALESCE(p_istenen, kalan);
  IF ist < 0 OR ist > kalan THEN
    RAISE EXCEPTION 'istenen ders iade edilebilir dersi asiyor' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_ders_asimi';
  END IF;
  toplam := onceki_d + ist;
  hedef := (net * toplam) / dsayi;                      -- kumulatif taban: yuvarlama farki kendiliginden son iadeye duser
  RETURN QUERY SELECT ist, hedef - onceki_k, kalan - ist, net - onceki_k - (hedef - onceki_k);
END $$;

-- Talep tablolari ------------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE paket.iade_talebi (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ogrenci_paketi_id  uuid   NOT NULL REFERENCES paket.ogrenci_paketi (id),
  odeme_id           uuid   NOT NULL REFERENCES paket.odeme (id),
  ogrenci_id         uuid   NOT NULL REFERENCES kisi.ogrenci_profili (id),
  talep_eden_id      uuid   NOT NULL REFERENCES kimlik.kullanici (id),
  kaynak             text   NOT NULL CHECK (kaynak IN ('ogrenci', 'personel')),
  istenen_ders       integer NOT NULL CHECK (istenen_ders > 0),
  hesap_kurus        bigint NOT NULL CHECK (hesap_kurus >= 0),     -- talep anindaki onizleme (donmus); onay ve tamamlamada yeniden hesaplanip karsilastirilir
  formul_surumu      integer NOT NULL CHECK (formul_surumu >= 1),
  gerekce            text,
  durum              text   NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'onaylandi', 'tamamlandi', 'reddedildi', 'iptal')),
  onaylayan_id       uuid REFERENCES kimlik.kullanici (id),
  onay_at            timestamptz,
  karar_veren_id     uuid REFERENCES kimlik.kullanici (id),         -- ret/iptal
  karar_at           timestamptz,
  ret_nedeni         text,
  banka_referansi    text,
  tamamlayan_id      uuid REFERENCES kimlik.kullanici (id),
  tamamlanma_at      timestamptz,
  olusma_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT iade_talebi_ikinci_kisi CHECK (onaylayan_id IS NULL OR onaylayan_id <> talep_eden_id),
  CONSTRAINT iade_talebi_karar_kisi  CHECK (karar_veren_id IS NULL OR durum = 'iptal' OR karar_veren_id <> talep_eden_id),
  CONSTRAINT iade_talebi_durum_alan CHECK (
    (durum NOT IN ('onaylandi', 'tamamlandi') OR (onaylayan_id IS NOT NULL AND onay_at IS NOT NULL))
    AND (durum <> 'tamamlandi' OR (banka_referansi IS NOT NULL AND length(btrim(banka_referansi)) >= 3 AND tamamlayan_id IS NOT NULL AND tamamlanma_at IS NOT NULL))
    AND (durum NOT IN ('reddedildi', 'iptal') OR (karar_veren_id IS NOT NULL AND karar_at IS NOT NULL))
    AND (durum <> 'reddedildi' OR (ret_nedeni IS NOT NULL AND length(btrim(ret_nedeni)) >= 3))
  )
);
CREATE UNIQUE INDEX iade_talebi_acik_uq ON paket.iade_talebi (ogrenci_paketi_id) WHERE durum IN ('bekliyor', 'onaylandi');
CREATE INDEX iade_talebi_durum_idx ON paket.iade_talebi (durum, olusma_at);
CREATE INDEX iade_talebi_ogrenci_idx ON paket.iade_talebi (ogrenci_id, olusma_at DESC);

CREATE TABLE paket.hak_duzeltme_talebi (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ogrenci_paketi_id  uuid   NOT NULL REFERENCES paket.ogrenci_paketi (id),
  ogrenci_id         uuid   NOT NULL REFERENCES kisi.ogrenci_profili (id),
  talep_eden_id      uuid   NOT NULL REFERENCES kimlik.kullanici (id),
  adet               integer NOT NULL CHECK (adet <> 0 AND adet BETWEEN -200 AND 200),
  gerekce            text   NOT NULL CHECK (length(btrim(gerekce)) >= 3),
  durum              text   NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'onaylandi', 'reddedildi', 'iptal')),
  onaylayan_id       uuid REFERENCES kimlik.kullanici (id),
  onay_at            timestamptz,
  karar_veren_id     uuid REFERENCES kimlik.kullanici (id),
  karar_at           timestamptz,
  ret_nedeni         text,
  olusma_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hak_duzeltme_ikinci_kisi CHECK (onaylayan_id IS NULL OR onaylayan_id <> talep_eden_id),
  CONSTRAINT hak_duzeltme_karar_kisi  CHECK (karar_veren_id IS NULL OR durum = 'iptal' OR karar_veren_id <> talep_eden_id),
  CONSTRAINT hak_duzeltme_durum_alan CHECK (
    (durum = 'onaylandi') = (onaylayan_id IS NOT NULL AND onay_at IS NOT NULL)
    AND (durum NOT IN ('reddedildi', 'iptal') OR (karar_veren_id IS NOT NULL AND karar_at IS NOT NULL))
    AND (durum <> 'reddedildi' OR (ret_nedeni IS NOT NULL AND length(btrim(ret_nedeni)) >= 3))
  )
);
CREATE INDEX hak_duzeltme_durum_idx ON paket.hak_duzeltme_talebi (durum, olusma_at);
CREATE INDEX hak_duzeltme_paket_idx ON paket.hak_duzeltme_talebi (ogrenci_paketi_id, olusma_at DESC);

-- Izin: ogrenci kendi paketinden iade talebi ------------------------------------------------------------------------------------------------------
INSERT INTO kimlik.izin (kod, aciklama) VALUES ('iade.kendi.talep', 'Ogrenci: kendi paketi icin para iadesi talebi');
INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES ('ogrenci', 'iade.kendi.talep');

-- DEFINER islevler ----------------------------------------------------------------------------------------------------------------------------------
-- Hata kodlari CONSTRAINT adiyla (api/src/db/pg-hata.ts): iade_yetki, iade_bulunamadi, iade_durum, iade_ikinci_onay, iade_hesap_degisti, iade_uygun_degil, iade_neden, iade_ders_asimi.

CREATE FUNCTION paket.iade_talep_et(p_paket uuid, p_istenen integer, p_gerekce text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  pk paket.ogrenci_paketi%ROWTYPE;
  o paket.odeme%ROWTYPE;
  h record;
  k text;
  yeni uuid;
BEGIN
  IF aktor IS NULL THEN
    RAISE EXCEPTION 'aktor yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  SELECT * INTO pk FROM paket.ogrenci_paketi WHERE id = p_paket FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'paket yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_bulunamadi';
  END IF;
  IF ders.rls_ogrenci_kendisi(pk.ogrenci_id) AND ders.rls_izinli(ARRAY['iade.kendi.talep']) THEN
    k := 'ogrenci';
  ELSIF ders.rls_izinli(ARRAY['iade.talep']) THEN
    k := 'personel';
  ELSE
    RAISE EXCEPTION 'iade talebi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  -- Yalniz odenmis (odeme basarili/kismi iade) ve telafi olmayan paket; suresi gecmis paketin hakki yandi.
  SELECT * INTO o FROM paket.odeme WHERE ogrenci_paketi_id = p_paket AND durum IN ('basarili', 'kismi_iade');
  IF NOT FOUND OR pk.kaynak_randevu_id IS NOT NULL OR pk.bitis_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'paket iadeye uygun degil' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_uygun_degil';
  END IF;
  IF p_gerekce IS NOT NULL AND length(btrim(p_gerekce)) < 3 THEN
    RAISE EXCEPTION 'gerekce kisa' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_neden';
  END IF;
  SELECT * INTO h FROM paket.iade_hesapla(p_paket, p_istenen);
  IF h.iade_ders IS NULL OR h.iade_ders < 1 THEN
    RAISE EXCEPTION 'iade edilebilir ders yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_uygun_degil';
  END IF;
  INSERT INTO paket.iade_talebi (ogrenci_paketi_id, odeme_id, ogrenci_id, talep_eden_id, kaynak, istenen_ders, hesap_kurus, formul_surumu, gerekce)
  VALUES (p_paket, o.id, pk.ogrenci_id, aktor, k, h.iade_ders, h.iade_kurus, 1, NULLIF(btrim(p_gerekce), ''))
  RETURNING id INTO yeni;
  RETURN yeni;
END $$;

-- p_karar: onayla | reddet | iptal. Onay ve ret iade.onayla ister ve talep edenden FARKLI kisi olmali; iptali talep eden ya da iade.onayla sahibi yapar.
CREATE FUNCTION paket.iade_karar_ver(p_talep uuid, p_karar text, p_neden text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  t paket.iade_talebi%ROWTYPE;
  h record;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL THEN
    RAISE EXCEPTION 'aktor yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  SELECT * INTO t FROM paket.iade_talebi WHERE id = p_talep FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'talep yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_bulunamadi';
  END IF;
  IF p_karar = 'iptal' THEN
    IF t.durum NOT IN ('bekliyor', 'onaylandi') THEN
      RAISE EXCEPTION 'talep iptal edilebilir durumda degil (%)', t.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
    END IF;
    IF aktor <> t.talep_eden_id AND NOT ders.rls_izinli(ARRAY['iade.onayla']) THEN
      RAISE EXCEPTION 'iptal yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
    END IF;
    UPDATE paket.iade_talebi SET durum = 'iptal', karar_veren_id = aktor, karar_at = simdi, ret_nedeni = NULLIF(btrim(p_neden), '') WHERE id = t.id;
    RETURN;
  END IF;
  IF p_karar NOT IN ('onayla', 'reddet') THEN
    RAISE EXCEPTION 'gecersiz karar' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
  END IF;
  IF NOT ders.rls_izinli(ARRAY['iade.onayla']) THEN
    RAISE EXCEPTION 'iade onayi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  IF t.durum <> 'bekliyor' THEN
    RAISE EXCEPTION 'talep karara uygun durumda degil (%)', t.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
  END IF;
  IF aktor = t.talep_eden_id THEN
    RAISE EXCEPTION 'talep eden ayni talebi onaylayamaz/reddedemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_ikinci_onay';
  END IF;
  IF p_karar = 'reddet' THEN
    IF p_neden IS NULL OR length(btrim(p_neden)) < 3 THEN
      RAISE EXCEPTION 'ret nedeni gerekli' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_neden';
    END IF;
    UPDATE paket.iade_talebi SET durum = 'reddedildi', karar_veren_id = aktor, karar_at = simdi, ret_nedeni = btrim(p_neden) WHERE id = t.id;
    RETURN;
  END IF;
  -- Onay: paket kilitlenir, hesap YENIDEN yapilir; talepteki donmus onizlemeden saparsa onay reddedilir (kayit az once degisti).
  PERFORM 1 FROM paket.ogrenci_paketi WHERE id = t.ogrenci_paketi_id FOR UPDATE;
  -- Istenen ders artik iade edilebilir dersi asiyorsa (kullanim arada degisti) hesap DEGISMIS demektir: ayni hata (iade_hesap_degisti).
  BEGIN
    SELECT * INTO h FROM paket.iade_hesapla(t.ogrenci_paketi_id, t.istenen_ders);
  EXCEPTION WHEN check_violation THEN
    RAISE EXCEPTION 'iade hesabi degisti' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_hesap_degisti';
  END;
  IF h.iade_ders IS DISTINCT FROM t.istenen_ders OR h.iade_kurus IS DISTINCT FROM t.hesap_kurus THEN
    RAISE EXCEPTION 'iade hesabi talepten sonra degisti' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_hesap_degisti';
  END IF;
  UPDATE paket.iade_talebi SET durum = 'onaylandi', onaylayan_id = aktor, onay_at = simdi WHERE id = t.id;
END $$;

-- Tamamlama: banka islemi yapildi, referans girildi -> para_iade defter satiri + odeme durumu. Aktor finans.duzenle.
CREATE FUNCTION paket.iade_tamamla(p_talep uuid, p_banka_referansi text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  t paket.iade_talebi%ROWTYPE;
  o paket.odeme%ROWTYPE;
  h record;
  toplam bigint;
  net bigint;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['finans.duzenle']) THEN
    RAISE EXCEPTION 'iade tamamlama yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  IF p_banka_referansi IS NULL OR length(btrim(p_banka_referansi)) < 3 THEN
    RAISE EXCEPTION 'banka referansi gerekli' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_neden';
  END IF;
  SELECT * INTO t FROM paket.iade_talebi WHERE id = p_talep FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'talep yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_bulunamadi';
  END IF;
  IF t.durum <> 'onaylandi' THEN
    RAISE EXCEPTION 'talep tamamlanabilir durumda degil (%)', t.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
  END IF;
  PERFORM 1 FROM paket.ogrenci_paketi WHERE id = t.ogrenci_paketi_id FOR UPDATE;
  SELECT * INTO o FROM paket.odeme WHERE id = t.odeme_id FOR UPDATE;
  -- Istenen ders artik iade edilebilir dersi asiyorsa (kullanim arada degisti) hesap DEGISMIS demektir: ayni hata (iade_hesap_degisti).
  BEGIN
    SELECT * INTO h FROM paket.iade_hesapla(t.ogrenci_paketi_id, t.istenen_ders);
  EXCEPTION WHEN check_violation THEN
    RAISE EXCEPTION 'iade hesabi degisti' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_hesap_degisti';
  END;
  IF h.iade_ders IS DISTINCT FROM t.istenen_ders OR h.iade_kurus IS DISTINCT FROM t.hesap_kurus THEN
    RAISE EXCEPTION 'iade hesabi onaydan sonra degisti' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_hesap_degisti';
  END IF;
  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, neden, odeme_id, olusturan_id, idem_anahtari)
  VALUES (t.ogrenci_paketi_id, 'para_iade', -h.iade_ders, h.iade_kurus, 'para_iadesi', o.id, aktor, 'iade:' || t.id::text);
  SELECT COALESCE(sum(tutar_kurus), 0) INTO toplam FROM paket.hak_defteri WHERE ogrenci_paketi_id = t.ogrenci_paketi_id AND tur = 'para_iade';
  SELECT net_tutar_kurus INTO net FROM paket.ogrenci_paketi WHERE id = t.ogrenci_paketi_id;
  -- 0021 gecis tetikleyicisi: basarili/kismi_iade -> iade_bekliyor -> kismi_iade | tam_iade
  UPDATE paket.odeme SET durum = 'iade_bekliyor', guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.odeme SET durum = CASE WHEN toplam >= net THEN 'tam_iade' ELSE 'kismi_iade' END, guncelleme_at = simdi WHERE id = o.id;
  UPDATE paket.iade_talebi SET durum = 'tamamlandi', banka_referansi = btrim(p_banka_referansi), tamamlayan_id = aktor, tamamlanma_at = simdi WHERE id = t.id;
END $$;

CREATE FUNCTION paket.hak_duzeltme_talep_et(p_paket uuid, p_adet integer, p_gerekce text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  pk paket.ogrenci_paketi%ROWTYPE;
  yeni uuid;
BEGIN
  IF aktor IS NULL OR NOT ders.rls_izinli(ARRAY['hak.duzelt']) THEN
    RAISE EXCEPTION 'hak duzeltme talebi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  SELECT * INTO pk FROM paket.ogrenci_paketi WHERE id = p_paket FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'paket yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_bulunamadi';
  END IF;
  IF p_gerekce IS NULL OR length(btrim(p_gerekce)) < 3 THEN
    RAISE EXCEPTION 'gerekce gerekli' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_neden';
  END IF;
  INSERT INTO paket.hak_duzeltme_talebi (ogrenci_paketi_id, ogrenci_id, talep_eden_id, adet, gerekce)
  VALUES (p_paket, pk.ogrenci_id, aktor, p_adet, btrim(p_gerekce)) RETURNING id INTO yeni;
  RETURN yeni;
END $$;

CREATE FUNCTION paket.hak_duzeltme_karar_ver(p_talep uuid, p_karar text, p_neden text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  aktor uuid := ders.rls_aktor();
  t paket.hak_duzeltme_talebi%ROWTYPE;
  simdi timestamptz := clock_timestamp();
BEGIN
  IF aktor IS NULL THEN
    RAISE EXCEPTION 'aktor yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  SELECT * INTO t FROM paket.hak_duzeltme_talebi WHERE id = p_talep FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'talep yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_bulunamadi';
  END IF;
  IF t.durum <> 'bekliyor' THEN
    RAISE EXCEPTION 'talep karara uygun durumda degil (%)', t.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
  END IF;
  IF p_karar = 'iptal' THEN
    IF aktor <> t.talep_eden_id AND NOT ders.rls_izinli(ARRAY['hak.duzelt.onayla']) THEN
      RAISE EXCEPTION 'iptal yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
    END IF;
    UPDATE paket.hak_duzeltme_talebi SET durum = 'iptal', karar_veren_id = aktor, karar_at = simdi, ret_nedeni = NULLIF(btrim(p_neden), '') WHERE id = t.id;
    RETURN;
  END IF;
  IF p_karar NOT IN ('onayla', 'reddet') THEN
    RAISE EXCEPTION 'gecersiz karar' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_durum';
  END IF;
  IF NOT ders.rls_izinli(ARRAY['hak.duzelt.onayla']) THEN
    RAISE EXCEPTION 'hak duzeltme onayi yetkisi yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_yetki';
  END IF;
  IF aktor = t.talep_eden_id THEN
    RAISE EXCEPTION 'talep eden ayni talebi onaylayamaz/reddedemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_ikinci_onay';
  END IF;
  IF p_karar = 'reddet' THEN
    IF p_neden IS NULL OR length(btrim(p_neden)) < 3 THEN
      RAISE EXCEPTION 'ret nedeni gerekli' USING ERRCODE = 'check_violation', CONSTRAINT = 'iade_neden';
    END IF;
    UPDATE paket.hak_duzeltme_talebi SET durum = 'reddedildi', karar_veren_id = aktor, karar_at = simdi, ret_nedeni = btrim(p_neden) WHERE id = t.id;
    RETURN;
  END IF;
  -- Onay: ters satir. Bakiye negatife dusemez (defter tetikleyicisi; paket satiri o tetikleyicide kilitlenir).
  INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, olusturan_id, idem_anahtari)
  VALUES (t.ogrenci_paketi_id, 'duzeltme', t.adet, t.gerekce, aktor, 'duzeltme:' || t.id::text);
  UPDATE paket.hak_duzeltme_talebi SET durum = 'onaylandi', onaylayan_id = aktor, onay_at = simdi WHERE id = t.id;
END $$;

REVOKE ALL ON FUNCTION paket.iade_talep_et(uuid, integer, text), paket.iade_karar_ver(uuid, text, text), paket.iade_tamamla(uuid, text),
  paket.hak_duzeltme_talep_et(uuid, integer, text), paket.hak_duzeltme_karar_ver(uuid, text, text), paket.iade_hesapla(uuid, integer) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION paket.iade_talep_et(uuid, integer, text), paket.iade_karar_ver(uuid, text, text), paket.iade_tamamla(uuid, text),
      paket.hak_duzeltme_talep_et(uuid, integer, text), paket.hak_duzeltme_karar_ver(uuid, text, text), paket.iade_hesapla(uuid, integer) TO akademi_app;
  END IF;
END $$;

-- RLS: talepler yalniz OKUNUR (yazma yolu DEFINER islevler; tablo sahibi RLS'yi atlar) -----------------------------------------------------------------
ALTER TABLE paket.iade_talebi ENABLE ROW LEVEL SECURITY;
ALTER TABLE paket.hak_duzeltme_talebi ENABLE ROW LEVEL SECURITY;
CREATE POLICY iade_talebi_oku ON paket.iade_talebi FOR SELECT
  USING (ders.rls_izinli(ARRAY['iade.talep', 'iade.onayla', 'finans.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id));
CREATE POLICY hak_duzeltme_oku ON paket.hak_duzeltme_talebi FOR SELECT
  USING (ders.rls_izinli(ARRAY['hak.duzelt', 'hak.duzelt.onayla']));
