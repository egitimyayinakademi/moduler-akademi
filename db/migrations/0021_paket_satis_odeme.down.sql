-- 0021_paket_satis_odeme (down)
-- VERI ETKISI: paket.satis, paket.odeme, paket.finans_ayar ve iki DEFINER islev SILINIR; paket_tanimi ek kolonlari kalkar; hak_defteri tur kilidi 0015 haline doner. Odemeye bagli hak satiri varsa geri alma basarisiz olur.
-- UYARI: satis, odeme, finans_ayar ve iki islev silinir. 'verildi' satiri odeme_id ile bu odemelere bagliysa defter yalniz-ekleme oldugu icin
-- temizlenemez; once ogrenci_paketi/hak_defteri satirlari varsa geri alma basarisiz olmali (canlida asla). Bu dosya yalniz bos/gelistirme verisi icindir.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM paket.hak_defteri WHERE odeme_id IN (SELECT id FROM paket.odeme)) THEN
    RAISE EXCEPTION '0021 geri alinamaz: odemeye bagli hak defteri satiri var';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('acilis','duzeltme','fark','aktarim_giris') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;
DROP FUNCTION paket.odeme_onayla(uuid);
DROP FUNCTION paket.odeme_reddet(uuid, text);
DROP TABLE paket.odeme;
DROP FUNCTION paket.odeme_durum_gecis_denetle();
DROP TABLE paket.satis;
DROP FUNCTION paket.satis_durum_gecis_denetle();
DROP TABLE paket.finans_ayar;
DROP INDEX paket.paket_tanimi_ad_uq;
ALTER TABLE paket.paket_tanimi DROP CONSTRAINT paket_tanimi_pasif_neden;
ALTER TABLE paket.paket_tanimi ALTER COLUMN kod DROP DEFAULT;
ALTER TABLE paket.paket_tanimi DROP COLUMN guncelleme_at, DROP COLUMN surum, DROP COLUMN pasif_neden, DROP COLUMN brans_id;
