-- 0010_on_izleme_siniri_idempotency_temizlik (down)
-- VERI ETKISI: 'on_izleme_kullanici' sayac satirlari SILINIR (en cok 15 dakikalik hiz sayaci; kalici veri degil). Idempotency satirlarina dokunmaz.
DROP FUNCTION sistem.idempotency_temizle(integer);
DELETE FROM kimlik.giris_siniri WHERE kapsam = 'on_izleme_kullanici';
ALTER TABLE kimlik.giris_siniri DROP CONSTRAINT giris_siniri_kapsam_check;
ALTER TABLE kimlik.giris_siniri ADD CONSTRAINT giris_siniri_kapsam_check
  CHECK (kapsam IN ('giris_hesap','giris_hesap_ip','giris_ip','kod_ip','yeniden_hesap'));
