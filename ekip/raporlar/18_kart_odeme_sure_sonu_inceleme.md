# Bağımsız gözden geçirme: 0029 süre sonu ve 0030 kartla ödeme (11 Ara 2026)

Kapsam: migrasyon 0029/0030 (up/down), grants, `apps/api/src/odeme/iyzico.ts`, `servis/kart-odeme.ts`, `rota/kart-odeme.ts`, CSRF muafiyeti, worker işleri, veli/bildirim etkisi, compose.
Yöntem: ayrı tur, salt okunur, para/yetki/RLS odaklı (Opus). Kritik bulgu yok.

| # | Önem | Bulgu | Durum |
|---|---|---|---|
| 1 | Yüksek | iyzico'nun geçici hata yanıtı kesin "başarısız" sayılıyordu; para çekilmiş olabilirken ne hak ne finans bildirimi, mutabakat da bakmıyordu | **Düzeltildi:** yalnız token'ı eşleşen `paymentStatus=FAILURE` kesin başarısız; diğer hata yanıtı `IyzicoBelirsiz` -> deneme açık, "inceleniyor", mutabakat sorar; 24 saatte sonuçlanmayan finansa bir kez bildirilir (`paket.kart_belirsizleri_bildir`). Test: iyzico.test, kart-odeme-pg "belirsiz". |
| 2 | Orta | Form gövdesi ayrıştırıcısı kök uygulamaya kayıtlıydı; `/oturum/kod` siteler arası HTML formunu kabul ediyordu (giriş CSRF'i) | **Düzeltildi:** ayrıştırıcı ve geri dönüş rotası ayrı `register` kapsülünde. Test: `/oturum/kod` form isteği reddedilir. |
| 3 | Orta (belirsiz) | Detail imzasında fiyatlar `String(number)`; iyzico "150.0" imzalıyorsa tam TL ödemeler "güvenilmez" | **Açık, sandbox'ta doğrulanacak** (para kaybolmaz; hak yazılmaz, finansa bildirim). `ekip/faz3/06_kart_odeme.md` [DOĞRULA]. |
| 4 | Orta | Üretimde iyzico adresi varsayılan sandbox | **Düzeltildi:** üretimde `IYZICO_BASE_URL` zorunlu, sandbox adresi yalnız `IYZICO_SANDBOX=1` ile; compose varsayılanı boş. Test: iyzico.test. |
| 5 | Düşük | Veli yaş sınırı: API İstanbul günü, `rls_veli_baglisi`/`ogrenci_alicilari` UTC günü (18. doğum günü 00:00-03:00 penceresi) | **Geçersiz (22 Ara 2026):** `kisi.yas_sinifi` varsayılanı 0005'ten beri Türkiye günü; test eklendi, migrasyon gerekmedi (rapor 19). |
| 6 | Düşük | Geri dönüş ile mutabakat aynı anda çalışırsa aynı sonuç için iki denetim kaydı | Açık; para kaydı doğru (FOR UPDATE + kısmi tekil indeks). |
| 7 | Düşük | `/odemelerim?kart=basarili` adresle taklit edilebilir (yalnız mesaj) | Kabul edildi. |

Sorunsuz doğrulananlar: DEFINER işlevlerin `search_path`'i ve PUBLIC REVOKE'ları; `odeme_onay_uygula`/`kart_finansa_bildir` kimseye açık değil; çifte hak yazımı engeli (kilit + kısmi tekil indeks + idem anahtarı); tutar DB'de yeniden karşılaştırılıyor; elle onay ile kart yarışı sıralı; 0030 down 0023 işlevleriyle birebir; 0029 down tür kilidini geri kuruyor; süre sonu yarışları (SKIP LOCKED, iade talebi atlama); bildirim içerikleri iç not/ret nedeni taşımıyor; günlüklerde anahtar/token/kişi verisi yok.
