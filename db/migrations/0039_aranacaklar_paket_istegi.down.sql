-- 0039_aranacaklar_paket_istegi (down)
-- VERI ETKISI: arama isaretleri ve paket istekleri SILINIR. Satis, odeme, hak ve gonderilmis bildirimler KALIR.
DROP FUNCTION paket.istek_kapat(uuid);
DROP FUNCTION paket.istekler();
DROP FUNCTION paket.istek_gonder(uuid);
DROP FUNCTION paket.istek_acik(uuid);
DROP FUNCTION kisi.arama_isaretle(uuid, boolean);
DROP FUNCTION kisi.aranacaklar();
DROP TABLE paket.paket_istegi;
DROP TABLE kisi.arama_takibi;
