-- 0040_dis_bildirim (up)
-- Tasarim ve gerekce: ekip/kararlar/22_arge_isleri.md.
-- KAPSAM: uygulama ici bildirimin (0026) telefona/tarayiciya (web push) ve e-postaya da iletilmesi. Bildirim uretimi DEGISMEZ; bu migrasyon yalniz iletimi ekler:
--   (a) bildirim.abonelik: tarayicinin verdigi iletim adresi ve sifreleme anahtarlari. OTURUMA baglidir: cikis yapan, oturumu kapatilan ya da hesabi pasiflenen kisiye iletilmez.
--   (b) bildirim.tercih: e-posta istemeyen kapatir (satir yoksa acik).
--   (c) bildirim.teslimat: kanal basina durum; ayni bildirim ayni kanala iki kez gitmez, en cok 3 deneme.
-- GUVENLIK: Uc tabloya da uygulama rolunun HIC yetkisi yok. Kullanici islevleri yalniz AKTORUN kendi satirina dokunur ve oturumun aktore ait oldugunu denetler.
--   Worker islevleri (teslim_*, abonelik_oldu) yalniz AKTORSUZ baglantida calisir: bir kullanici istegi icinden cagrilirsa bos doner / hata verir, adres sizmaz.
--   Iletim adresi https olmak zorunda; izinli sunucu listesi API ve worker'dadir (sunucudan istenen adrese istek attirma riski).
-- FINANS/HAK ETKISI: YOK.
-- VERI ETKISI: Mevcut veri degismez, tablolar bos baslar. Abonelikten ve son 2 saatten eski bildirim iletilmez (ilk acilista eski bildirim yagmaz).
-- Geri alma (down): abonelikler, tercihler ve iletim gecmisi SILINIR; uygulama ici bildirimler kalir.
-- Bagimlilik: 0007, 0016, 0019, 0026. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

CREATE TABLE bildirim.abonelik (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id uuid NOT NULL REFERENCES kimlik.kullanici (id),
  oturum_id    uuid NOT NULL REFERENCES kimlik.oturum (id) ON DELETE CASCADE,
  adres        text NOT NULL UNIQUE CHECK (adres ~ '^https://[^\s]+$' AND length(adres) <= 1000),
  acik_anahtar text NOT NULL CHECK (acik_anahtar ~ '^[A-Za-z0-9_-]{87}$'),
  gizli        text NOT NULL CHECK (gizli ~ '^[A-Za-z0-9_-]{22}$'),
  olusma_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX abonelik_kullanici_idx ON bildirim.abonelik (kullanici_id);
CREATE INDEX abonelik_oturum_idx ON bildirim.abonelik (oturum_id);
ALTER TABLE bildirim.abonelik ENABLE ROW LEVEL SECURITY; -- politika yok = hicbir satir

CREATE TABLE bildirim.tercih (
  kullanici_id  uuid PRIMARY KEY REFERENCES kimlik.kullanici (id),
  eposta        boolean NOT NULL,
  guncelleme_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bildirim.tercih ENABLE ROW LEVEL SECURITY;

CREATE TABLE bildirim.teslimat (
  bildirim_id uuid NOT NULL REFERENCES bildirim.bildirim (id),
  kanal       text NOT NULL CHECK (kanal IN ('push', 'eposta')),
  durum       text NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'gonderildi', 'basarisiz')),
  deneme      integer NOT NULL DEFAULT 1 CHECK (deneme BETWEEN 1 AND 3),
  sonraki_at  timestamptz NOT NULL,
  PRIMARY KEY (bildirim_id, kanal)
);
ALTER TABLE bildirim.teslimat ENABLE ROW LEVEL SECURITY;
CREATE INDEX bildirim_olusma_idx ON bildirim.bildirim (olusma_at);

-- Kullanici islevleri ------------------------------------------------------------------------------------------------------------------------------
-- Ayni tarayicida hesap degisirse adres yeni hesaba GECER (eskisine iletilmez). Kisi basina en cok 10 cihaz: en eskisi duser.
CREATE FUNCTION bildirim.abone_ol(p_oturum uuid, p_adres text, p_acik text, p_gizli text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k uuid := ders.rls_aktor();
BEGIN
  IF k IS NULL OR NOT EXISTS (SELECT 1 FROM kimlik.oturum o WHERE o.id = p_oturum AND o.kullanici_id = k AND o.iptal_at IS NULL AND o.bitis_at > now()) THEN
    RAISE EXCEPTION 'oturum yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'abonelik_oturum';
  END IF;
  INSERT INTO bildirim.abonelik (kullanici_id, oturum_id, adres, acik_anahtar, gizli) VALUES (k, p_oturum, p_adres, p_acik, p_gizli)
  ON CONFLICT (adres) DO UPDATE SET oturum_id = excluded.oturum_id, acik_anahtar = excluded.acik_anahtar, gizli = excluded.gizli,
    olusma_at = CASE WHEN bildirim.abonelik.kullanici_id = excluded.kullanici_id THEN bildirim.abonelik.olusma_at ELSE now() END, kullanici_id = excluded.kullanici_id;
  DELETE FROM bildirim.abonelik a WHERE a.kullanici_id = k AND a.adres <> p_adres
    AND a.id NOT IN (SELECT x.id FROM bildirim.abonelik x WHERE x.kullanici_id = k AND x.adres <> p_adres ORDER BY x.olusma_at DESC, x.id LIMIT 9);
END $$;

CREATE FUNCTION bildirim.abonelik_birak(p_adres text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  DELETE FROM bildirim.abonelik WHERE adres = p_adres AND kullanici_id = ders.rls_aktor();
  RETURN FOUND;
END $$;

CREATE FUNCTION bildirim.eposta_acik() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE((SELECT t.eposta FROM bildirim.tercih t WHERE t.kullanici_id = ders.rls_aktor()), true)
$$;

CREATE FUNCTION bildirim.eposta_yaz(p_acik boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NULL THEN RAISE EXCEPTION 'aktor yok' USING ERRCODE = 'check_violation', CONSTRAINT = 'abonelik_oturum'; END IF;
  INSERT INTO bildirim.tercih (kullanici_id, eposta) VALUES (ders.rls_aktor(), p_acik)
  ON CONFLICT (kullanici_id) DO UPDATE SET eposta = excluded.eposta, guncelleme_at = now();
END $$;

-- Worker islevleri ---------------------------------------------------------------------------------------------------------------------------------
-- Gecerli abonelik: API'nin oturum cozumuyle (pg-oturum.ts oturumCoz) ayni kosul; 18. yas gununde veliye kod giden oturum da duser.
CREATE FUNCTION bildirim.gecerli_abonelikler(p_kullanici uuid) RETURNS SETOF bildirim.abonelik LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.* FROM bildirim.abonelik a JOIN kimlik.oturum o ON o.id = a.oturum_id AND o.kullanici_id = a.kullanici_id JOIN kimlik.kullanici k ON k.id = a.kullanici_id
   WHERE a.kullanici_id = p_kullanici AND o.iptal_at IS NULL AND o.bitis_at > now() AND k.durum = 'aktif' AND k.silindi_at IS NULL
     AND (o.kod_kanali = 'kendi' OR EXISTS (SELECT 1 FROM kisi.ogrenci_profili p WHERE p.kullanici_id = k.id AND p.silindi_at IS NULL
            AND kisi.yas_sinifi(p.dogum_tarihi, (now() AT TIME ZONE 'Europe/Istanbul')::date) = 'yas_13_17'))
$$;

-- Bir tur is alir: satir "deneniyor" olarak isaretlenir ve 5 dakika baska tur almaz (iki worker ayni bildirimi gondermez). Okunmus bildirim iletilmez.
CREATE FUNCTION bildirim.teslim_al(p_kanal text, p_sinir integer) RETURNS TABLE (bildirim_id uuid, baslik text, metin text, hedef_yol text, eposta text, abonelikler jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NOT NULL OR p_kanal NOT IN ('push', 'eposta') THEN RETURN; END IF;
  RETURN QUERY
  WITH aday AS (
    SELECT b.id FROM bildirim.bildirim b LEFT JOIN bildirim.teslimat t ON t.bildirim_id = b.id AND t.kanal = p_kanal
     WHERE b.olusma_at > now() - interval '2 hours' AND b.okundu_at IS NULL
       AND (t.bildirim_id IS NULL OR (t.durum = 'bekliyor' AND t.sonraki_at <= now() AND t.deneme < 3))
       AND CASE p_kanal
         WHEN 'push' THEN EXISTS (SELECT 1 FROM bildirim.gecerli_abonelikler(b.alici_id) a WHERE a.olusma_at <= b.olusma_at)
         -- E-posta yalniz kisinin bir sey yapmasi ya da bilmesi gereken olaylarda; hatirlatma, odev ve duyuru e-posta olmaz.
         ELSE b.olay IN ('ders.iptal', 'ders.otomatik_iptal', 'ders.plan_degisti', 'randevu.iptal', 'randevu.alindi', 'bekleme.yer_acildi', 'hak.bitiyor', 'odeme.durum', 'hesap.sifre_degisti')
              AND EXISTS (SELECT 1 FROM kimlik.kullanici k WHERE k.id = b.alici_id AND k.durum = 'aktif' AND k.silindi_at IS NULL AND k.eposta IS NOT NULL)
              AND NOT EXISTS (SELECT 1 FROM bildirim.tercih c WHERE c.kullanici_id = b.alici_id AND NOT c.eposta)
       END
     ORDER BY b.olusma_at, b.id LIMIT greatest(1, least(p_sinir, 200))
  ), alinan AS (
    INSERT INTO bildirim.teslimat AS t (bildirim_id, kanal, sonraki_at) SELECT a.id, p_kanal, now() + interval '5 minutes' FROM aday a
    ON CONFLICT ON CONSTRAINT teslimat_pkey DO UPDATE SET deneme = t.deneme + 1, sonraki_at = excluded.sonraki_at
      WHERE t.durum = 'bekliyor' AND t.sonraki_at <= now() AND t.deneme < 3
    RETURNING t.bildirim_id
  )
  SELECT b.id, b.baslik, b.metin, b.hedef_yol,
         CASE WHEN p_kanal = 'eposta' THEN (SELECT k.eposta::text FROM kimlik.kullanici k WHERE k.id = b.alici_id) END,
         CASE WHEN p_kanal = 'push' THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'adres', a.adres, 'acikAnahtar', a.acik_anahtar, 'gizli', a.gizli) ORDER BY a.olusma_at, a.id), '[]'::jsonb)
                                            FROM bildirim.gecerli_abonelikler(b.alici_id) a WHERE a.olusma_at <= b.olusma_at) END
    FROM alinan x JOIN bildirim.bildirim b ON b.id = x.bildirim_id ORDER BY b.olusma_at, b.id;
END $$;

CREATE FUNCTION bildirim.teslim_bitir(p_bildirim uuid, p_kanal text, p_tamam boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NOT NULL THEN RETURN; END IF;
  UPDATE bildirim.teslimat SET durum = CASE WHEN p_tamam THEN 'gonderildi' WHEN deneme >= 3 THEN 'basarisiz' ELSE 'bekliyor' END
   WHERE bildirim_id = p_bildirim AND kanal = p_kanal AND durum = 'bekliyor';
END $$;

-- Tarayici aboneligi kaldirmis (404/410): adres bir daha denenmez.
CREATE FUNCTION bildirim.abonelik_oldu(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF ders.rls_aktor() IS NULL THEN DELETE FROM bildirim.abonelik WHERE id = p_id; END IF;
END $$;

-- Gunluk temizlik: kapali oturumlarin abonelikleri ve 7 gunden eski iletim kayitlari (bildirimin kendisi kalir). Donus: silinen satir.
CREATE FUNCTION bildirim.teslim_temizle() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer; m integer;
BEGIN
  IF ders.rls_aktor() IS NOT NULL THEN RETURN 0; END IF;
  DELETE FROM bildirim.abonelik a USING kimlik.oturum o WHERE o.id = a.oturum_id AND (o.iptal_at IS NOT NULL OR o.bitis_at <= now());
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM bildirim.teslimat t USING bildirim.bildirim b WHERE b.id = t.bildirim_id AND b.olusma_at < now() - interval '7 days';
  GET DIAGNOSTICS m = ROW_COUNT;
  RETURN n + m;
END $$;

REVOKE ALL ON FUNCTION bildirim.abone_ol(uuid, text, text, text), bildirim.abonelik_birak(text), bildirim.eposta_acik(), bildirim.eposta_yaz(boolean), bildirim.gecerli_abonelikler(uuid),
  bildirim.teslim_al(text, integer), bildirim.teslim_bitir(uuid, text, boolean), bildirim.abonelik_oldu(uuid), bildirim.teslim_temizle() FROM PUBLIC;
