# Ar-Ge listesindeki işler (25 Ara 2026)

Dayanak: Gemini ile yapılan Ar-Ge incelemesindeki 8 maddelik sıra. Kullanıcı sesle "yapılabilecek her şeyi yap, bitene kadar bana bir şey sorma" dedi. Aşağıdaki seçimler sorulmadan yapıldı, geri alınabilir. Migrasyon 0040. **25 Ara 2026 08:33'te kullanıcı onayıyla canlıya alındı (8908a85).**

| İş | Karar |
|---|---|
| 1. Yönetim yoklaması | 24 saati geçen dersin yoklamasını yönetim takvimdeki ders panelinden girer ya da düzeltir. Genel Bakış'taki "Dersi aç" artık doğrudan o dersi açar. Sunucu uçları zaten vardı, yalnız ekranı yoktu. |
| 2. Küçük düzeltmeler | Ekran metinleri ve yerleşim. Banka bilgisi boşken "Dekont yükle" kaldı: öğrenci bilgiyi başka yoldan almış olabilir. |
| 3. Asgari kişi | Randevusu olan öğrenci ve veli, ders için kaç kişi daha gerektiğini görür. Ayrı erken bildirim yok: gereksiz tedirginlik yaratır, iptal olursa zaten bildirilir. |
| 4. Branşa göre hak | Kalan hak branş ve ders türüne göre dökülür. Veli toplamı görür, defter ayrıntısını görmez. |
| 5. Telefon ve e-posta bildirimi | Aşağıda. |
| 6. Birkaç hafta birlikte | Yalnız seri dersler, en çok 12 tarih; başta yalnız dokunulan ders seçili. Her hafta AYRI randevudur, tek tek iptal edilir. Biri alınamazsa diğerleri alınır. Yeni yazma yolu yok: ekran var olan randevu ucunu sırayla çağırır. |
| 7. Süzgeç ve birleştirme | Öğrenci listesinde "hakkı azalan / hakkı biten / ödemesi bekleyen" (sunucuda süzülür; ödeme `finans.goruntule` ister). Randevular sayfası Dersler ile birleşti, eski adres oraya gider. |
| 8. Yapılmadı | WhatsApp gönderimi (sağlayıcı sözleşmesi ve hukuk) ve süresi geçen hakkı uzatma (ticari kural). İkisi de kullanıcı kararıdır. |

## Bildirim (0040)
- Uygulama içi bildirim aynı kaldı; worker dakikada bir yenilerini kişinin açtığı cihazlara ve e-postaya iletir. **İki kanal da ortam değişkeni girilmedikçe kapalıdır.**
- Abonelik oturuma bağlıdır: çıkışta, oturum kapanınca ya da hesap pasif olunca durur. Kişi başına en çok 10 cihaz.
- İki saatten eski, abonelikten önceki ya da okunmuş bildirim gitmez. En çok 3 deneme.
- Sunucu yalnız izinli itme servislerine istek atar (iç ağ adresi verilemez).
- E-posta kişi kapatmadıkça açıktır ve yalnız önemli olaylarda gider: ders ya da randevu iptali, plan değişikliği, randevu alındı, yer açıldı, hak bitiyor, ödeme durumu, şifre değişti.
- Tarayıcıda yalnız bildirimi açan hesabın kimliği saklanır (`cihaz.ts`), aynı tarayıcıda başka hesap açılınca onun adına abone olunmasın diye. Bunun için `tests/guvenlik/10` içindeki "depolama yalnız tema için" kuralına yalnız bu anahtarı kapsayan bir istisna eklendi.

## Para ve hak etkisi
Satış, ödeme, iade ve hak yazan sunucu kodu değişmedi. Yeni izin yok.

## Canlıya alma adımları
1. Yedek → 0040 → grants.
2. Sunucuda bir kez `node scripts/vapid-uret.mjs <ortam dosyası> mailto:<akademi adresi>` (var olan anahtara dokunmaz, gizliyi yazdırmaz). Yapılmazsa telefon bildirimi kapalı kalır, gerisi çalışır.
3. api, worker ve web imajları.
4. `EPOSTA_BILDIRIM` boş kalır: SMTP canlıda çalışmıyor.

Geri dönüş: eski imajlar 0040 ile çalışır (yalnız yeni tablo ve işlev ekler); down betiği abonelikleri, tercihleri ve iletim geçmişini siler.

Gözden geçirme ve testler: `ekip/raporlar/24_arge_isleri_inceleme.md`.
