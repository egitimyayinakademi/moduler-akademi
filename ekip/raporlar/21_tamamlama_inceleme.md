# Gözden geçirme: ödev, bekleme listesi, duyuru, hakediş (23 Ara 2026)

Kapsam: migrasyon 0034-0037, grants, yeni uçlar ve ekranlar (karar 18). Ayrı turda güvenlik, yetki ve para odağıyla okundu. **Gözden geçiren, kodu yazanla aynıdır.**

## Sonuç: açık Kritik/Yüksek bulgu yok
| Bakılan | Bulgu |
|---|---|
| Tablo yetkisi | Ödev ve bekleme tablolarında uygulama rolünün hiç yetkisi yok, duyuruda yalnız okuma, ücrette okuma + ekleme (RLS). DEFINER işlevlerin hepsinde sabit `search_path` ve PUBLIC'ten geri alma var. |
| Sahiplik | Başka öğretmenin dersi, başkasının çocuğu ve olmayan ders aynı 404. Öğretmen taslak dersi göremez. 13-17 velisi ödevi görür, işaretleyemez. |
| Para | Hakediş hiçbir ödeme, satış ya da hak satırına yazmaz. Ücret satırı değişmez ve silinmez; giriş denetime yazılır, yeniden doğrulama ve yineleme anahtarı ister. |
| Bekleme | Hak düşürmez, yer tutmaz. Sınır 10, profil kilidiyle paralel istekte de tutar. Öğrenci bekleyen sayısını görmez. |
| Duyuru | Yetki hem rotada hem DB işlevinde. Alıcı kimlikleri yanıta girmez. Yineleme anahtarı çift gönderimi önler. Metin düz metin çizilir. |
| Oturumlar | Yalnız kendi hesabı; belirteç ve IP dönmez. Kapatma yalnız erişim azaltır. |

Bu işte düzeltilenler: denetim ekranı ödeme, iade ve öğrenci işlemlerini adsız gösteriyordu; şifre yenileme e2e testi sayfa geçişini beklemediği için düşüyordu (test hatası, ürün hatası değil).

Kalan risk: (1) destek rolü bütün kullanıcılara duyuru gönderebilir (`bildirim: tam`, mevcut yetki tablosu); (2) geçmiş tarihli ücret girişi daha önce alınmış hakediş dökümünü değiştirir, dönem kilidi yok; (3) ödevden sonra randevu alan öğrenciye ödev bildirimi gitmez, ödevi listesinde görür.

## Testler (bulut, PostgreSQL 18.6, Chrome)
- API 809 geçti, 5 atlandı. Web birim 685/685. `db:test` 82/82. Tip denetimi temiz.
- `tests/pg`: 136 geçti, 3 düştü. Biri düzeltildi. Kalan ikisi (`04` Türkçe ICU, pgcrypto) bu ortamın veritabanı kurulumuna bağlandı; pgcrypto için önceki sürümle karşılaştırma yapılmadı.
- `tests/guvenlik`: tam koşuda 25 test düştü (24'ü kurulu Edge aradığı için, 1'i eksik denetim adı). Dört dosya Chrome ile yeniden koşuldu: 38/38.
- Tarayıcı (e2e): 74 testin 72'si geçti; düşen şifre yenileme testi (web ve mobil) düzeltildikten sonra 6/6 geçti. Paket baştan koşulmadı.
- Yeni ekranlar web ve telefon boyutunda **sahte verili** görüntüyle kontrol edildi; yeni özellikler için gerçek API'li e2e yok. Kapı koşumu (üç tekrar, performans) yapılmadı.
