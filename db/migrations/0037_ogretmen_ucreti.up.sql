-- 0037_ogretmen_ucreti (up)
-- Ogretmen hakedisi icin saat ucretleri. Tasarim: ekip/kararlar/18_tamamlama.md.
-- KAPSAM: kisi.ogretmen_ucreti (yalniz ekleme). Hakedis TUTULMAZ, tamamlanan derslerden her seferinde hesaplanir: ders gununde gecerli olan son ucret x sure / 60 (kurusa yuvarlanir).
--   Gecerli ucret: ayni ogretmen + ders turunde gecerli_bas <= ders gunu olan satirlardan en yeni gecerli_bas, esitlikte en son eklenen. Yanlis ucret ayni tarihle yeni satir eklenerek duzeltilir.
-- FINANS ETKISI: YOK. Yalniz hesap ve rapordur; odeme, satis, hak defteri ve tahsilat raporu degismez, ogretmene odeme kaydi tutulmaz.
-- GUVENLIK: Okuma rapor.finans.goruntule, ekleme finans.duzenle (RLS; yeni izin yok). Ogretmen ne kendi ne baskasinin ucretini gorur. Guncelleme ve silme yok (yetki + tetikleyici).
-- VERI ETKISI: Mevcut veri degismez; yeni tablo bos.
-- Geri alma (down): girilmis ucretler KAYBOLUR. Once yedek alin.
-- Bagimlilik: 0003, 0013, 0019. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.
CREATE TABLE kisi.ogretmen_ucreti (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ogretmen_id  uuid NOT NULL REFERENCES kisi.ogretmen_profili (id),
  ders_turu    text NOT NULL CHECK (ders_turu IN ('bireysel', 'grup')),
  -- Kurus. 0: bu tur ders icin ucret odenmez (bilincli giris). Ust sinir 100.000 TL: fazla sifir yazimina karsi.
  saat_kurus   integer NOT NULL CHECK (saat_kurus BETWEEN 0 AND 10000000),
  gecerli_bas  date NOT NULL CHECK (gecerli_bas BETWEEN DATE '2020-01-01' AND DATE '2100-01-01'),
  ekleyen_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  olusma_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ogretmen_ucreti_gecerli_idx ON kisi.ogretmen_ucreti (ogretmen_id, ders_turu, gecerli_bas DESC, id DESC);
CREATE TRIGGER ogretmen_ucreti_degistirilemez BEFORE UPDATE OR DELETE ON kisi.ogretmen_ucreti FOR EACH ROW EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
CREATE TRIGGER ogretmen_ucreti_bosaltilamaz BEFORE TRUNCATE ON kisi.ogretmen_ucreti FOR EACH STATEMENT EXECUTE FUNCTION sistem.yalniz_ekleme_koru();
ALTER TABLE kisi.ogretmen_ucreti ENABLE ROW LEVEL SECURITY;
CREATE POLICY ogretmen_ucreti_oku ON kisi.ogretmen_ucreti FOR SELECT USING (ders.rls_izinli(ARRAY['rapor.finans.goruntule']));
CREATE POLICY ogretmen_ucreti_ekle ON kisi.ogretmen_ucreti FOR INSERT WITH CHECK (ekleyen_id = ders.rls_aktor() AND ders.rls_izinli(ARRAY['finans.duzenle']));
