# Gemini ile tartışma ve ekranların doldurulması (24 Ara 2026)

Dayanak: kullanıcı "Gemini ile uzun uzadıya tartışın, ekranları doldur, tasarımı düzenle, mantığında eklenmesi gereken bir şey varsa ekle" dedi. Aşağıdaki seçimler sorulmadan yapıldı, geri alınabilir. Migrasyon **0039**. **CANLIDA DEĞİL** (canlıya alma ayrı onay ister).

## Mantığa eklenen iki şey
**1. Aranacaklar.** Yönetimin ana sayfasında, bugün aranması gereken öğrenciler. Üç neden, bu sırayla: hakkının süresi 10 gün içinde dolan; hakkı son 60 günde biten ve yeni paketi olmayan; hakkı durduğu hâlde 14 gündür derse girmeyen ve ileri randevusu olmayan.
- "Ara" numarayı o an, var olan denetimli uçlardan okur: 18 yaş altında birincil velinin, 18 ve üstünde öğrencinin. Telefon ve hazır metinli WhatsApp bağlantısı açılır; **hiçbir mesaj kendiliğinden gitmez**.
- Sonuç: "Görüştüm" 3 gün, "Ulaşamadım" ertesi güne kadar listeden düşürür. Bütün personel için geçerlidir, geri alınabilir, denetime yazılır.

**2. Yeni paket iste.** Hakkı azalan ya da biten öğrenci ve ödeme yetkili veli tek dokunuşla ister; istek yönetimin "Bekleyen işler" listesine kalan hakla düşer, "Satış aç" o öğrenci seçili açılır. İstek satış, borç ya da ödeme doğurmaz; satış açılınca kendiliğinden kapanır. 18 yaş altı öğrenci isterse velisine bildirim gider.

## Ekran kararları
| Konu | Karar |
|---|---|
| Yönetim menüsü | 17 kalem yerine altı başlık: Genel Bakış, Takvim, Öğrenciler, Öğretmenler, Finans, Yönetim. Kalemler ekranın üstünde sekme; adresler ve izinler değişmedi. |
| Genel Bakış | Bugünün dersleri, Bekleyen işler (iş yoksa yeşil), Aranacaklar. Telefonda ders tek satır, önce işler ve aramalar. |
| Öğrenciler | Ad, kalan hak ve kaçının ne zaman dolduğu, bekleyen ödeme (finans yetkisi varsa), Ara. "Aktif" yazılmaz, yalnız istisna yazılır. "Sıradaki ders" satırda yok (Gemini'nin itirazı kabul edildi). |
| Randevular | Boş arama kutusu yerine önümüzdeki 7 gün, derse basınca öğrenciler. |
| Takvim | Renk ders durumunu söyler; metin ve açıklama satırı rengi tekrar eder. |
| Öğretmen Bugün | Ders bir kez yazılır, öğrenci adları görünür. Biten dersin yoklaması girilene kadar sarı blokta durur. Açılır pencere yok. Boş kalan alan sayı ile doldurulmadı. |
| Öğrenci ve veli ana sayfası | Kalan hak sayacı (kaç dersin süresi hangi gün doluyor), ödev, son derslerin katılımı. Katılım dakikası gösterilmez: ölçülmüyor. |
| Yazı tipi | Space Grotesk artık gerçekten yükleniyor (kendi sunucumuzdan, OFL lisansı `apps/web/public/yazi/`). |

Bu arada bulunan hata: seçili yoklama düğmesi, seçili gün ve takvimdeki seçili ders tanımsız bir renk kullandığı için seçili görünmüyordu; düzeltildi.

## Kabul edilmeyen Gemini önerileri
Yoklama için açılır pencere; veliye derste kalınan dakika; yalnız 3 gün kala uyarı; girilmeyen yoklamada dersi yapıldı saymak (gelmeyen öğrenciyi geldi gösterir); veliyi istek yerine WhatsApp'a göndermek (istek kaydı kaybolur).

## Para ve hak etkisi
Satış, ödeme, iade ve hak yazan sunucu kodu değişmedi; yeni işlevler bu tabloları yalnız okur. Yeni izin yok: aranacaklar `ogrenci.duzenle`, istekler `paket.duzenle`, istek gönderme öğrencinin kendisi ya da `odeme.cocuk.yap`.

## Canlıya alma (ayrı onay ister)
Yedek → 0039 → grants → api ve web imajı. Yeni ortam değişkeni, üst API yolu ve kuyruk yok; worker kodu değişmedi. Geri dönüş: eski imajlar 0039 ile çalışır; down betiği arama işaretlerini ve paket isteklerini siler, başka veriye dokunmaz.

Gözden geçirme ve testler: `ekip/raporlar/23_gemini_ekranlar_inceleme.md`.
