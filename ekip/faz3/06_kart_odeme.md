# Faz 3: Kartla ödeme (iyzico)

Tarih: 2026-12-11. Onay: kullanıcı (2026-11-27): ödeme sağlayıcı iyzico; hesap yok, sandbox ile kodlanır, canlı anahtarı kullanıcı girer. Ödeme durumu değişince öğrenci ve veliye uygulama içi bildirim (koordinatör notu, veli paneli işi).

## Akış
1. Personel satışı her zamanki gibi açar (havale). Öğrenci **Ödemelerim**'de bekleyen havale ödemesinde **Kartla öde** düğmesini görür (iyzico anahtarları tanımlıysa).
2. `POST /odemelerim/:id/kart`: DB `paket.kart_odeme_baslat` denemeyi açar (yalnız ödemenin sahibi öğrenci, yalnız `bekleniyor` havale/kart ödemesi, saatte en çok 10 deneme). API iyzico Checkout Form'u açar (tek taksit, TRY), token denemeye yazılır, tarayıcı iyzico ödeme sayfasına gider. **Kart bilgisi bu sisteme hiç girmez.**
3. iyzico tarayıcıyı `POST /odemelerim/kart/donus` (form, `token`) adresine geri gönderir. Bu uç kimliksizdir ve CSRF denetiminin dışındadır; gövdeden yalnız token okunur. Sonuç **her zaman iyzico'dan sunucudan sunucuya** çekilir, yanıt imzası (HMAC-SHA256), sepet/konuşma kimliği, para birimi, `fraudStatus=1` ve tutar doğrulanır.
4. DB `paket.kart_odeme_sonuclandir` (yalnız sistem aktörü) tek işlemde: ödeme `yontem=kart`, `referans=iyzico:<ödeme no>`, `odeme_onayla` ile birebir aynı gövdeden (`paket.odeme_onay_uygula`) paket + `verildi` hak + bağlı yer tutmalar. Karar veren: Sistem. Denetim: `odeme.kart_onaylandi`.
5. Tarayıcı `/odemelerim?kart=basarili|basarisiz|inceleniyor` adresine döner, sonuç bir kez gösterilir.
6. Geri dönüş hiç gelmezse worker `kart-mutabakat` (5 dk'da bir) formu süresi geçmiş (35 dk) açık denemeleri iyzico'ya sorar.

## Para güvenliği
- Tutar farkı: ödeme onaylanmaz, deneme `tutar_uyusmazligi`, Finans'a bildirim.
- Ödeme arada kapanmışsa (elle onay/ret, başka deneme): hak yazılmaz, deneme `cakisma`, Finans'a bildirim (iyzico panelinden iade).
- iyzico ödeme numarası olan ama doğrulanamayan/incelemedeki sonuç: başarısız sayılır, Finans'a bildirim. Para hiçbir durumda sessizce kaybolmaz.
- Kart denemesi sürerken (token'lı, 30 dk) elle onay ve ret kapalı (`KART_ODEME_SURUYOR`); `kart` yöntemli ödeme elle onaylanamaz. Erken "başarısız" yazılmış deneme sonradan başarılı gelirse yine işlenir.
- Tekrar gelen geri dönüş aynı sonucu döner; deneme başına tek başarılı satır (UNIQUE), ödeme başına tek `verildi` (0005).
- Ödeme durumu bildirimi (`odeme.durum`): onay, ret, ek bilgi, iade tamamlandı; öğrenciye ve 18 yaş altıysa aktif velilerine. Metin iç not ve ret nedeni taşımaz.

## Kurulum (canlı)
`IYZICO_API_KEY`, `IYZICO_SECRET_KEY` (kullanıcı girer), `IYZICO_BASE_URL` (canlı: `https://api.iyzipay.com`), `GENEL_ADRES` (compose'da `WEB_ORIGIN`). 0030 + grants + `kuyruk` adımı, api ve worker yeniden başlatılır. Anahtar yoksa kartla ödeme kapalıdır, mevcut akış değişmez.

## Açık / [DOĞRULA]
- iyzico `identityNumber` zorunlu; TCKN saklanmadığı için sabit değer gönderilir. iyzico hesabı açılınca bu ve adres alanlarının kabulü iyzico ile doğrulanmalı.
- Veli adına (hesabı olmayan 13 yaş altı) kartla ödeme yok; havale sürer.
- Kartla ödemenin iadesi iyzico panelinden yapılır; sistemdeki iade akışı (banka referansı) aynen kullanılır, iyzico iade API'si bağlanmadı.
- Sandbox'a bu ortamdan ağ erişimi yoktu: istemci sahte ağla ve iyzipay-node örnekleriyle aynı imza alanlarıyla sınandı; ilk gerçek sandbox denemesi anahtarlar girilince yapılmalı.

## Test
`apps/api/test/kart-odeme-pg.test.ts` (7; gerçek PG, sahte iyzico), `apps/api/test/iyzico.test.ts` (8; imza, fiyat biçimi, doğrulama), web `paketlerim` ve `finans` testleri, `pnpm db:test` (up/down).
