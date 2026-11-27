-- 0025_ice_aktarim (down)
-- VERI ETKISI: iki DEFINER islev ve sistem.ice_aktarim_nesne silinir; uygulanmis/iptal aktarim kayitlari SILINIR. Defter satirlari ('acilis', 'duzeltme') ve
-- olusan ogrenci/paket kayitlari KALIR (silinemez). Uygulanmis aktarim varsa geri alma BASARISIZ olur. Canlida asla.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sistem.ice_aktarim_kaydi WHERE asama IN ('uygulandi', 'iptal')) THEN
    RAISE EXCEPTION '0025 geri alinamaz: uygulanmis aktarim kaydi var';
  END IF;
END $$;
DROP FUNCTION paket.ice_aktarim_iptal(uuid);
DROP FUNCTION paket.ice_aktar_paket(uuid, uuid, uuid, integer, timestamptz);
DROP TABLE sistem.ice_aktarim_nesne;
DROP INDEX sistem.ice_aktarim_iptal_uq;
DROP INDEX sistem.ice_aktarim_uygulandi_uq;
ALTER TABLE sistem.ice_aktarim_kaydi DROP CONSTRAINT ice_aktarim_iptal_kaynak;
ALTER TABLE sistem.ice_aktarim_kaydi DROP COLUMN kaynak_id;
ALTER TABLE sistem.ice_aktarim_kaydi DROP CONSTRAINT ice_aktarim_kaydi_asama_check;
ALTER TABLE sistem.ice_aktarim_kaydi ADD CONSTRAINT ice_aktarim_kaydi_asama_check CHECK (asama IN ('on_izleme'));
ALTER TABLE sistem.ice_aktarim_kaydi DROP CONSTRAINT ice_aktarim_kaydi_tur_check;
ALTER TABLE sistem.ice_aktarim_kaydi ADD CONSTRAINT ice_aktarim_kaydi_tur_check CHECK (tur IN ('ogrenci'));
