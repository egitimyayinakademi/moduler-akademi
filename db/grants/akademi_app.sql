-- Uygulama rolünün yetkileri. Migrasyonlardan sonra, akademi_migrate ile bağlıyken
-- her veritabanında (akademi_dev, akademi_test) çalıştırılır. Yeni tablo/şema eklendikçe güncellenir.
-- Hak defteri ve denetim kaydında yalnız INSERT/SELECT (tetikleyiciler ikinci kilittir).
GRANT USAGE ON SCHEMA kimlik, kisi, sistem, paket TO akademi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA kimlik, kisi, paket TO akademi_app;
REVOKE UPDATE, DELETE, TRUNCATE ON paket.hak_defteri, sistem.denetim_kaydi FROM akademi_app;
GRANT SELECT, INSERT ON paket.hak_defteri, sistem.denetim_kaydi TO akademi_app;
GRANT SELECT ON ALL TABLES IN SCHEMA sistem TO akademi_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sistem TO akademi_app;
-- Yetki katalogu uygulamadan degistirilemez (B-6): tohum/ayar yalniz migrasyonla. kullanici_rol yazimi uygulamanin isidir.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON kimlik.rol, kimlik.izin, kimlik.rol_izin FROM akademi_app;
GRANT SELECT ON kimlik.rol, kimlik.izin, kimlik.rol_izin TO akademi_app;
-- Idempotency kayitlari (0006): anahtari kapmak icin INSERT; tamamlaninca yaniti yazmak icin yalniz ilgili kolonlarda UPDATE.
-- DELETE yok (temizlik yonetim isi); anahtar/parmak_izi degistirilemez.
GRANT SELECT, INSERT ON sistem.idempotency_kaydi TO akademi_app;
GRANT UPDATE (durum, govde, icerik_turu, tamamlandi, bitis_at) ON sistem.idempotency_kaydi TO akademi_app;
