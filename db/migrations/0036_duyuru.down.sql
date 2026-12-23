-- 0036_duyuru (down)
-- VERI ETKISI: duyuru gecmisi SILINIR. Alicilara gitmis bildirimler ve denetim kayitlari KALIR.
DROP FUNCTION bildirim.duyuru_gonder(text, text, text, uuid);
DROP FUNCTION bildirim.duyuru_alici_sayisi(text, uuid);
DROP FUNCTION bildirim.duyuru_alicilari(text, uuid);
DROP TABLE bildirim.duyuru;
