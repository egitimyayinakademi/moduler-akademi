-- 0021_paket_satis_odeme (up)
-- Faz 2 dilim 1 (ekip/faz2/01_gereksinim_tasarim.md G1, G2, G3, G5; kararlar/04 madde 34-41). Tasarim: ekip/tartisma/faz2_qa-kapi-taslagi.md P1-P6.
-- KAPSAM: paket tanimi genisler (brans, surum, pasif neden); yeni paket.satis, paket.odeme, paket.finans_ayar; ODEME ONAYI ve RETTI icin iki
--   SECURITY DEFINER islev (paket.odeme_onayla, paket.odeme_reddet): hak yazmanin TEK kontrollu yolu (0015 yorumundaki "Faz 2'de ayri yetkili islev").
-- FINANS ETKISI: hak_defteri'nde hicbir satir degismez/silinmez; 0015 tur kilidi ve tum kilitler AYNEN kalir (uygulama rolu dogrudan 'verildi' yine
--   yazamaz: islev sahip rolle calisir). Yeni hak yazan yol yalniz bu islevlerdir; baska hak turu (duzeltme, acilis, para_iade) sonraki dilimlerin migrasyonlarinda.
-- DEFINER GEREKCESI (kararlar/04 madde 41): paket semasindaki "DEFINER yok" kurali dar ve bilincli bir istisna alir. Islev icinde yetki GERCEGI dogrulanir:
--   aktor istemci parametresi degil, aktorIslemi'nin yazdigi app.aktor_id'dir (ders.rls_aktor); finans.duzenle izni, odeme durumu, dort goz, hepsi islevde.
--   Sabit search_path, PUBLIC'e kapali, tek kullanimlik (odeme basina bir hak: 0005 UNIQUE + durum gecisi + idem anahtari uc katman).
-- VERI ETKISI: Mevcut veri degismez. paket_tanimi.brans_id NULL izinli (Faz 1 fikstur ve eski tanimlar); yeni tanimda zorunluluk servis semasindadir, satis.brans_id NOT NULL oldugundan branssiz tanim SATILAMAZ.
-- RLS: satis ve odeme icin ikinci kilit (yazma yolu DEFINER islevdir; tablo sahibi RLS'yi atlar, FORCE yok). Okuma: finans/paket goruntuleyen personel,
--   ogrenci kendisi, bagli 18 alti veli. Ekleme (yalniz satis ve odeme): paket.duzenle. Guncelleme ve silme politikasi YOK (yetki de yok).
-- Bagimlilik: 0004, 0005, 0007, 0012, 0014, 0015, 0019. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.
-- Geri alma (down): satis, odeme, finans_ayar ve iki islevi siler; canlida satis/odeme veya 'verildi' hak satiri varsa YASAK (defter silinemez; down basarisiz olur).

-- Paket tanimi ----------------------------------------------------------------------------------------------------------------------
ALTER TABLE paket.paket_tanimi ADD COLUMN brans_id uuid REFERENCES ders.brans (id);
ALTER TABLE paket.paket_tanimi ADD COLUMN pasif_neden text;
ALTER TABLE paket.paket_tanimi ADD COLUMN surum integer NOT NULL DEFAULT 1 CHECK (surum >= 1);
ALTER TABLE paket.paket_tanimi ADD COLUMN guncelleme_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE paket.paket_tanimi ALTER COLUMN kod SET DEFAULT 'PKT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
ALTER TABLE paket.paket_tanimi ADD CONSTRAINT paket_tanimi_pasif_neden CHECK (aktif OR (pasif_neden IS NOT NULL AND length(btrim(pasif_neden)) >= 3)) NOT VALID;
-- Yalniz branli (servisle acilan) tanimlarda: Faz 1 fiksturleri ayni adi tekrar kullanir.
CREATE UNIQUE INDEX paket_tanimi_ad_uq ON paket.paket_tanimi (lower(btrim(ad))) WHERE aktif AND brans_id IS NOT NULL;

-- Finans ayari: tamsayi, kucuk, sabit anahtar kumesi. sistem.ayar'in (saat/gun) birim kumesine dokunmamak icin ayri tablo. ----------------------
CREATE TABLE paket.finans_ayar (
  anahtar         text PRIMARY KEY CHECK (anahtar IN ('odeme.dort_goz', 'satis.indirim_tavan_yuzde')),
  deger           integer NOT NULL,
  surum           integer NOT NULL DEFAULT 1 CHECK (surum >= 1),
  guncelleyen_id  uuid REFERENCES kimlik.kullanici (id),
  guncelleme_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finans_ayar_aralik CHECK (
    (anahtar = 'odeme.dort_goz' AND deger IN (0, 1)) OR (anahtar = 'satis.indirim_tavan_yuzde' AND deger BETWEEN 0 AND 100))
);
INSERT INTO paket.finans_ayar (anahtar, deger) VALUES ('odeme.dort_goz', 1), ('satis.indirim_tavan_yuzde', 20);

-- Satis: tanimdan degerler KOPYALANIR (sonraki fiyat/ders sayisi degisikligi gecmisi etkilemez). -----------------------------------------
CREATE TABLE paket.satis (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ogrenci_id            uuid NOT NULL REFERENCES kisi.ogrenci_profili (id),
  paket_tanimi_id       uuid NOT NULL REFERENCES paket.paket_tanimi (id),
  ders_sayisi_anlik     integer NOT NULL CHECK (ders_sayisi_anlik > 0),
  gecerlilik_gun_anlik  integer NOT NULL CHECK (gecerlilik_gun_anlik > 0),
  ders_turu             text    NOT NULL CHECK (ders_turu IN ('bireysel', 'grup')),
  brans_id              uuid    NOT NULL REFERENCES ders.brans (id),
  liste_kurus           bigint  NOT NULL CHECK (liste_kurus > 0),
  indirim_kurus         bigint  NOT NULL DEFAULT 0 CHECK (indirim_kurus >= 0),
  indirim_gerekce       text,
  net_kurus             bigint  GENERATED ALWAYS AS (liste_kurus - indirim_kurus) STORED,
  durum                 text    NOT NULL DEFAULT 'odeme_bekliyor' CHECK (durum IN ('odeme_bekliyor', 'odendi', 'iptal')),
  olusturan_id          uuid    NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at             timestamptz NOT NULL DEFAULT now(),
  guncelleme_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT satis_net_pozitif CHECK (indirim_kurus < liste_kurus),
  CONSTRAINT satis_indirim_gerekce CHECK (indirim_kurus = 0 OR (indirim_gerekce IS NOT NULL AND length(btrim(indirim_gerekce)) >= 3)),
  CONSTRAINT satis_id_ogrenci_uq UNIQUE (id, ogrenci_id),
  CONSTRAINT satis_id_net_uq UNIQUE (id, net_kurus)
);
CREATE INDEX satis_ogrenci_idx ON paket.satis (ogrenci_id, olusma_at DESC);
CREATE INDEX satis_durum_idx ON paket.satis (durum, olusma_at);

-- Odeme: bir satisa tek tam odeme (kismi/taksit yok, karar PLAN 5). tutar = satis net tutari (bilesik FK). -------------------------------
CREATE TABLE paket.odeme (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  satis_id           uuid   NOT NULL,
  ogrenci_id         uuid   NOT NULL,
  yontem             text   NOT NULL CHECK (yontem IN ('havale', 'elden')),
  tutar_kurus        bigint NOT NULL CHECK (tutar_kurus > 0),
  durum              text   NOT NULL DEFAULT 'bekleniyor' CHECK (durum IN (
                       'bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap',
                       'basarili', 'reddedildi', 'iade_bekliyor', 'kismi_iade', 'tam_iade')),
  eslestirme_kodu    text   NOT NULL CHECK (eslestirme_kodu ~ '^AKD-[A-Z2-9]{8}$'),
  referans           text,            -- elden: makbuz notu (zorunlu); havale: banka referansi (istege bagli)
  not_metni          text,            -- odeyen kisi vb. (pilotta veli adina yonetim kaydeder)
  ret_nedeni         text,
  karar_veren_id     uuid REFERENCES kimlik.kullanici (id),
  karar_at           timestamptz,
  ogrenci_paketi_id  uuid REFERENCES paket.ogrenci_paketi (id),
  olusturan_id       uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at          timestamptz NOT NULL DEFAULT now(),
  guncelleme_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT odeme_satis_tutar_fk    FOREIGN KEY (satis_id, tutar_kurus) REFERENCES paket.satis (id, net_kurus),
  CONSTRAINT odeme_satis_ogrenci_fk  FOREIGN KEY (satis_id, ogrenci_id)  REFERENCES paket.satis (id, ogrenci_id),
  CONSTRAINT odeme_kodu_uq UNIQUE (eslestirme_kodu),
  CONSTRAINT odeme_elden_referans CHECK (yontem <> 'elden' OR (referans IS NOT NULL AND length(btrim(referans)) >= 3)),
  CONSTRAINT odeme_ret_nedeni CHECK (durum <> 'reddedildi' OR (ret_nedeni IS NOT NULL AND length(btrim(ret_nedeni)) >= 3)),
  CONSTRAINT odeme_karar CHECK (durum NOT IN ('basarili', 'reddedildi', 'iade_bekliyor', 'kismi_iade', 'tam_iade') OR (karar_veren_id IS NOT NULL AND karar_at IS NOT NULL)),
  CONSTRAINT odeme_basarili_paket CHECK (durum NOT IN ('basarili', 'iade_bekliyor', 'kismi_iade', 'tam_iade') OR ogrenci_paketi_id IS NOT NULL)
);
-- Bir satisin reddedilmemis tek odemesi olur (sonraki dilimlerde "yeniden dene" yeni satis ister).
CREATE UNIQUE INDEX odeme_satis_uq ON paket.odeme (satis_id) WHERE durum <> 'reddedildi';
CREATE UNIQUE INDEX odeme_paket_uq ON paket.odeme (ogrenci_paketi_id) WHERE ogrenci_paketi_id IS NOT NULL;
CREATE INDEX odeme_ogrenci_idx ON paket.odeme (ogrenci_id, olusma_at DESC);
CREATE INDEX odeme_acik_idx ON paket.odeme (olusma_at) WHERE durum IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap');

-- Durum gecisleri (INVOKER; kimse atlatamaz). Reddedilen ve tam iade son durumdur. -------------------------------------------------------
CREATE FUNCTION paket.odeme_durum_gecis_denetle() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE acik text[] := ARRAY['bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap'];
BEGIN
  IF NOT (
    (OLD.durum = ANY (acik) AND NEW.durum IN ('bekleniyor', 'kontrol', 'eksik_bilgi', 'tutar_uyusmazligi', 'yanlis_hesap', 'basarili', 'reddedildi')) OR
    (OLD.durum = 'basarili'      AND NEW.durum = 'iade_bekliyor') OR
    (OLD.durum = 'iade_bekliyor' AND NEW.durum IN ('basarili', 'kismi_iade', 'tam_iade')) OR
    (OLD.durum = 'kismi_iade'    AND NEW.durum IN ('iade_bekliyor', 'tam_iade'))
  ) THEN
    RAISE EXCEPTION 'gecersiz odeme durum gecisi (% -> %)', OLD.durum, NEW.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'odeme_durum_gecis';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER odeme_gecis_denetle BEFORE UPDATE OF durum ON paket.odeme
  FOR EACH ROW WHEN (OLD.durum IS DISTINCT FROM NEW.durum) EXECUTE FUNCTION paket.odeme_durum_gecis_denetle();

CREATE FUNCTION paket.satis_durum_gecis_denetle() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.durum <> 'odeme_bekliyor' THEN
    RAISE EXCEPTION 'satis durumu son durumdur (%)', OLD.durum USING ERRCODE = 'check_violation', CONSTRAINT = 'satis_durum_gecis';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER satis_gecis_denetle BEFORE UPDATE OF durum ON paket.satis
  FOR EACH ROW WHEN (OLD.durum IS DISTINCT FROM NEW.durum) EXECUTE FUNCTION paket.satis_durum_gecis_denetle();

-- Onay: odeme basarili + paket + 'verildi' hak, TEK transaction ----------------------------------------------------------------------------
-- Donus: olusan ogrenci_paketi kimligi. Hata kodlari CONSTRAINT adiyla (api/src/db/pg-hata.ts tablosu): yetki, durum, dort goz, bulunamadi.
CREATE FUNCTION paket.odeme_onayla(p_odeme uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
CREATE FUNCTION paket.odeme_reddet(p_odeme uuid, p_neden text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

REVOKE ALL ON FUNCTION paket.odeme_onayla(uuid), paket.odeme_reddet(uuid, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akademi_app') THEN
    GRANT EXECUTE ON FUNCTION paket.odeme_onayla(uuid), paket.odeme_reddet(uuid, text) TO akademi_app;
  END IF;
END $$;

-- 'verildi' artik uygulama rolunden dogrudan yazilamaz: 0015 listesi (acilis/duzeltme/fark/aktarim_giris) 'verildi' icermiyordu, yani DEFINER yolu
-- atlanabilirdi (odeme_id FK'siz). Islev sahip rolle calisir (current_user akademi_app degil) ve gecerli kalir. ETKI: yalniz yazilabilecek satir kumesi daralir.
CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('verildi', 'acilis', 'duzeltme', 'fark', 'aktarim_giris') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;

-- RLS ---------------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE paket.satis ENABLE ROW LEVEL SECURITY;
ALTER TABLE paket.odeme ENABLE ROW LEVEL SECURITY;

CREATE POLICY satis_oku ON paket.satis FOR SELECT
  USING (ders.rls_izinli(ARRAY['finans.goruntule', 'paket.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));
CREATE POLICY satis_ekle ON paket.satis FOR INSERT WITH CHECK (ders.rls_izinli(ARRAY['paket.duzenle']));

CREATE POLICY odeme_oku ON paket.odeme FOR SELECT
  USING (ders.rls_izinli(ARRAY['finans.goruntule']) OR ders.rls_ogrenci_kendisi(ogrenci_id) OR ders.rls_veli_baglisi(ogrenci_id));
CREATE POLICY odeme_ekle ON paket.odeme FOR INSERT WITH CHECK (ders.rls_izinli(ARRAY['paket.duzenle']));
