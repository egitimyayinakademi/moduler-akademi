-- 0010_on_izleme_siniri_idempotency_temizlik (up)
-- VERI ETKISI: Satir eklemez, degistirmez, silmez.
--  (1) kimlik.giris_siniri.kapsam kumesine 'on_izleme_kullanici' eklenir (CSV on izleme hiz siniri, QA B-33). Mevcut satirlar degismez.
--  (2) Yeni islev sistem.idempotency_temizle: suresi dolmus idempotency satirlarini SILER, ama yalniz cagrilinca (QA B-19).
--      Bu migrasyon cagirmaz. Worker (pg-boss) henuz yok; karar 08: gelene kadar yonetim/migrate rolu elle ya da zamanlanmis isle calistirir.
-- YETKI: Islev SECURITY INVOKER; PUBLIC'ten EXECUTE geri alinir, akademi_app calistiramaz ve zaten DELETE yetkisi de yoktur.
-- KVKK: Tamamlanmis kayit 24 saat sonra (bitis_at) silinebilir olur. Saklama suresi [DOGRULA: KVKK danismani].
-- Bagimlilik: 0006, 0008. Bu migrasyondan sonra db/grants/akademi_app.sql yeniden calistirilir.

ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap','on_izleme_kullanici'));

-- Parti parti silmek uzun kilit tutmaz: donus degeri adet'e esitse yeniden cagrilir. Canli uçuş kilidi uzatildigi icin bitis_at gelecektedir,
-- silinmez. SKIP LOCKED: o an islenen satirda beklemez.
CREATE FUNCTION sistem.idempotency_temizle(adet integer DEFAULT 10000) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  silinen integer;
BEGIN
  IF adet IS NULL OR adet < 1 THEN
    RAISE EXCEPTION 'adet pozitif olmali';
  END IF;
  DELETE FROM sistem.idempotency_kaydi
  WHERE anahtar IN (
    SELECT anahtar FROM sistem.idempotency_kaydi
    WHERE bitis_at <= now()
    ORDER BY bitis_at
    LIMIT adet
    FOR UPDATE SKIP LOCKED
  );
  GET DIAGNOSTICS silinen = ROW_COUNT;
  RETURN silinen;
END;
$$;
REVOKE ALL ON FUNCTION sistem.idempotency_temizle(integer) FROM PUBLIC;
