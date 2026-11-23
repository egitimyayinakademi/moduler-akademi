# Migrasyon 0016-0020 yerel prova (canlıya çıkmadan önce)

Tarih: 2026-11-23 · Dal: `yayin-faz1` · Sunucuya DOKUNULMADI (canlı: 0015, yedek yok, karar 45).

## Yöntem
`tests/prova/prova-db-kur.mjs` tek kullanımlık `akademi_prova` kurar: migrasyon 0001-0015 + `akademi_app.sql` (canlının durumu). `tests/prova/tohum-0015.sql` sentetik veri ekler (gerçek kişi verisi yok): 6 hesap (süper yönetici, öğretmen, yabancı +44 numara, `davet_bekliyor`, telefonsuz `pasif`, öğrenci; farklı telefon biçimleri), oturum, doğrulama kodu, sınır sayacı, roller. Sonra `migrate.mjs up` ve `akademi_app.sql` yeniden verildi. Veritabanı sonda silindi.

## Sonuç (çalıştırılıp görüldü)
| Kontrol | Sonuç |
|---|---|
| 0016-0020 uygulandı | Geçti, hata yok |
| Kullanıcı verisi (telefon, telefon anahtarı, durum) öncesi/sonrası | Birebir aynı (6/6) |
| Satır sayıları (kullanıcı, oturum, sınır, kod, rol) | Aynı |
| Mevcut oturum | `kod_kanali='kendi'` aldı |
| Yeni kural: telefonsuz yeni aktif hesap | `kullanici_aktif_telefon` reddetti (beklenen) |
| Eski telefonsuz `pasif` hesap `aktif`↔`pasif` güncellemesi | Engellenmedi (0011 kararı) |
| `giris_siniri_kapsam_check` | Yeni kapsamlar (`kod_telefon`, `veli_ara`, `veli_numara`) var, eski satır korundu |
| `migrate.mjs down --to 0015` sonra yeniden `up` | Veri aynı kaldı, ikinci `up` geçti |

## Sınırlar (doğrulanmadı)
- Canlı veri ya da yedeği yok; prova sentetik veridir. Canlıda gizli çakışma (aynı normalize anahtarına giden iki hesap) olursa 0016 indeks kurulumu hata verip işlemi geri alır (migrasyonlar işlemli çalışır); önce canlıda şu sorgu salt okunur çalıştırılabilir: telefon anahtarı yinelenen hesap var mı.
- PostgreSQL sürümü yerel ile canlı (18.6) farklı olabilir; `btree_gist` zaten 0012'den beri canlıda.
- Uygulama kodu (API) ile birlikte çalışma: `oturum-pg`, `oturum-k2-pg`, `ilk-yonetici-pg`, güvenlik 02/03/04/08/12_sms yerelde geçti (bkz. OZET). Tam e2e koşmadı.

## Canlıya uygularken (öneri, uygulama kullanıcı onayıyla)
1. Önce yedek kararı (karar 45): en azından tek seferlik, sunucu içinde `pg_dump`.
2. API'yi durdur, `migrate` ile 0016-0020, `akademi_app.sql`, yeni imajla API ve web.
3. Canlıda `migrate.mjs down` kullanılmaz; geri dönüş yolu yalnız yedek.
