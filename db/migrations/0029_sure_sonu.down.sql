-- 0029_sure_sonu (down)
-- VERI ETKISI: islev silinir, tur kilidi 0024 haline doner. Yazilmis 'sure_sonu' defter satirlari, 'suresi_doldu' paket durumlari ve bildirimler KALIR (defter silinmez).
DROP FUNCTION paket.sure_sonu_isle();

CREATE OR REPLACE FUNCTION paket.hak_defteri_tur_kilidi() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'akademi_app' AND NEW.tur IN ('verildi', 'acilis', 'duzeltme', 'fark', 'aktarim_giris', 'para_iade') THEN
    RAISE EXCEPTION 'bu hak turu uygulama rolunden yazilamaz (tur=%)', NEW.tur USING ERRCODE = 'check_violation', CONSTRAINT = 'hak_defteri_tur_kilitli';
  END IF;
  RETURN NEW;
END $$;
