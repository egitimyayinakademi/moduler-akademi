-- 0009_ayar_ice_aktarim (down)
-- VERI ETKISI: sistem.ayar ve sistem.ice_aktarim_kaydi tablolari SILINIR: degistirilmis ayar degerleri ve on izleme sayilari
-- kaybolur (degisikliklerin izi denetim kaydinda kalir). Denetim dizinleri kalkar, denetim satirlari degismez.
DROP INDEX sistem.denetim_kaydi_eylem_idx;
DROP INDEX sistem.denetim_kaydi_zaman_idx;
DROP TABLE sistem.ice_aktarim_kaydi;
DROP TABLE sistem.ayar;
