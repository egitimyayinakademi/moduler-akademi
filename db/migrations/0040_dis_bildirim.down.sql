-- 0040_dis_bildirim (down)
-- VERI ETKISI: abonelikler, e-posta tercihleri ve iletim gecmisi SILINIR. Uygulama ici bildirimler KALIR.
DROP FUNCTION bildirim.teslim_temizle();
DROP FUNCTION bildirim.abonelik_oldu(uuid);
DROP FUNCTION bildirim.teslim_bitir(uuid, text, boolean);
DROP FUNCTION bildirim.teslim_al(text, integer);
DROP FUNCTION bildirim.gecerli_abonelikler(uuid);
DROP FUNCTION bildirim.eposta_yaz(boolean);
DROP FUNCTION bildirim.eposta_acik();
DROP FUNCTION bildirim.abonelik_birak(text);
DROP FUNCTION bildirim.abone_ol(uuid, text, text, text);
DROP INDEX bildirim.bildirim_olusma_idx;
DROP TABLE bildirim.teslimat;
DROP TABLE bildirim.tercih;
DROP TABLE bildirim.abonelik;
