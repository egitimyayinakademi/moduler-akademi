# Gözden geçirme: Ar-Ge listesindeki işler (25 Ara 2026)

Kapsam: karar 22, migrasyon 0040. Güvenlik, yetki ve kişisel veri odağıyla okundu. **Gözden geçiren, kodu yazanla aynıdır.**

## Sonuç: açık Kritik/Yüksek bulgu yok
| Bakılan | Bulgu |
|---|---|
| 0040 | Üç yeni tabloda uygulama rolünün hiç yetkisi yok, RLS açık ve politikasız. DEFINER işlevlerde sabit `search_path`, PUBLIC'ten geri alma. Kullanıcı isteği içinden çağrılan worker işlevi adres vermez. |
| Abonelik | Yalnız kendi açık oturumuna. Çıkış, kapatılan oturum ve pasif hesapta iletim durur. Yalnız izinli itme servisleri (https). |
| Sızıntı | Gizli anahtar API yanıtında, günlükte ve betik çıktısında yok. Günlüğe alıcı adresi yazılmaz. |
| Haftalar | İki uç da yalnız okur; sahiplik mevcut denetimle, başkasının çocuğu ya da kapalı ders 404. Randevu yazımı değişmedi. |
| Süzgeç | Ödeme süzgeci `finans.goruntule` olmadan 403. |
| Para ve hak | Yazan sunucu kodu değişmedi. |

Kalan riskler: (1) Bildirim başlığı ve metni kilit ekranında görünebilir. (2) Başkasının itme adresini bilen biri o kaydı üzerine alabilir; adres tahmin edilemez ve hiçbir yanıtta dönmez, sonuç yalnız bildirimin kesilmesidir. (3) Tarayıcı depolaması kuralına `cihaz.ts` için dar bir istisna eklendi (yalnız hesap kimliği). (4) Birden çok hafta alınırken bağlantı koparsa bir kısmı alınmış olur; ekran hangileri olduğunu yazar.

## Testler (bulut, PostgreSQL 18 ICU en-US, Chrome)
- Web birim 750/750, `db:test` 82/82, tip denetimi temiz.
- API: 845 geçti, 5 atlandı, 3 düştü. Biri test veritabanında biriken bildirimlerdendi (test düzeltildi), biri `yoklama-pg` "tamamla ile yapamadım yarışı": temiz veritabanında iki kez geçti, **dalgalı** sayıldı. Üçüncüsü bilinen dalgalı `oturum-pg` "paralel doğru kodu kaybeden": dosya bütün koşunca çoğu kez, tek başına 6 denemede 1 kez düştü. İncelenen düşüşte kodla yalnız bir giriş geçti, üçü 401 aldı; değişen yalnız denetim kaydının sayısı. O kod bu işte değişmedi.
- `tests/pg`: 139 geçti, 0 düştü, 2 bilinen not.
- `tests/guvenlik`: iki parçada koştu. Düşen ikisi depolama kuralı (yukarıda) ve yeni uçların yetki matrisinde olmamasıydı; düzeltilip yeniden geçti. 1 bilinen not (B-25).
- e2e (gerçek API): 76 geçti, 13 atlandı, 4 düştü (iki senaryo, web ve mobil; değişen ekranı beklemiyorlardı), düzeltilip yeniden geçti.
- Birkaç hafta birlikte alma, süzgeç ve birleşen Dersler ekranı tarayıcıda gerçek API ile elle denendi.

**Denenmeyenler:** gerçek telefona gerçek itme servisinden bildirim (iletim sahte servisle sınandı); e-posta bildirimi gerçek SMTP ile; kapı koşumu (üç tekrar, performans); 0040 canlı veriyle.
