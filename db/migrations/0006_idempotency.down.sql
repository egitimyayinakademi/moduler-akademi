-- 0006_idempotency (down)
-- VERI ETKISI: sistem.idempotency_kaydi tablosu ve icindeki tum anahtar/yanit kayitlari SILINIR
-- (istemciler ayni anahtarla yeniden denerse cift islem riski dogar; canlida yalniz bakim penceresinde).
DROP TABLE sistem.idempotency_kaydi;
