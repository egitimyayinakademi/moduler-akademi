-- 0024_iade_duzeltme (down)
-- VERI ETKISI: paket.iade_talebi ve paket.hak_duzeltme_talebi ile tum talep kayitlari, bes DEFINER islev, iade_hesapla ve para_iade tur destegi SILINIR/geri alinir;
-- yeni izin ve rol bagi kalkar. 'para_iade' defter satiri varsa geri alma BASARISIZ olur (defter silinemez). 'duzeltme' satirlari kalir (tur 0004'te vardi).
-- Canlida iade veya talep varsa asla calistirma.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM paket.hak_defteri WHERE tur = 'para_iade') THEN
    RAISE EXCEPTION '0024 geri alinamaz: para_iade defter satiri var';
  END IF;
END $$;

DROP POLICY hak_duzeltme_oku ON paket.hak_duzeltme_talebi;
DROP POLICY iade_talebi_oku ON paket.iade_talebi;
DROP FUNCTION paket.hak_duzeltme_karar_ver(uuid, text, text);
DROP FUNCTION paket.hak_duzeltme_talep_et(uuid, integer, text);
DROP FUNCTION paket.iade_tamamla(uuid, text);
DROP FUNCTION paket.iade_karar_ver(uuid, text, text);
DROP FUNCTION paket.iade_talep_et(uuid, integer, text);
DROP TABLE paket.hak_duzeltme_talebi;
DROP TABLE paket.iade_talebi;
DROP FUNCTION paket.iade_hesapla(uuid, integer);
DELETE FROM kimlik.rol_izin WHERE izin_kod = 'iade.kendi.talep';
DELETE FROM kimlik.izin WHERE kod = 'iade.kendi.talep';

DROP TRIGGER hak_defteri_c_para_iade_toplam ON paket.hak_defteri;
DROP FUNCTION paket.hak_defteri_para_iade_toplam();
CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('verildi', 'acilis', 'duzeltme', 'fark', 'aktarim_giris') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_para_iade_tutar;
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_yon;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_yon CHECK (
  (tur IN ('verildi','iade','telafi','aktarim_giris','acilis') AND adet > 0) OR
  (tur IN ('kullanildi','aktarim_cikis','sure_sonu') AND adet < 0) OR
  (tur IN ('fark','duzeltme'))
);
ALTER TABLE paket.hak_defteri DROP CONSTRAINT hak_defteri_tur_check;
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_tur_check CHECK (tur IN (
  'verildi','kullanildi','iade','telafi','aktarim_cikis','aktarim_giris','fark','duzeltme','acilis','sure_sonu'));
