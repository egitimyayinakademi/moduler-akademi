# Uçtan uca deneme ve düzeltmeler (23 Ara 2026)

Dayanak: kullanıcı "devam et" dedi; bütün roller gerçek API ve tarayıcıyla denendi, bulunan hatalar düzeltildi. Aşağıdaki seçimler sorulmadan yapıldı, geri alınabilir. Migrasyon **0038**. **Canlıya 23 Ara 2026'da alındı (kod 4da44dc).**

## Önceki canlı sürümde (6e7e2dc) de olan üç ağır hata
1. **Paketler ve Yeni satış ekranı açılmıyordu.** Sunucu, sistemin branşsız telafi tanımlarını da listeye koyuyor, ekran yanıtı reddediyordu. Bu tanımlar artık listede yok.
2. **Veli hiç giriş yapamıyordu.** Kayıtta veliye hesap açılıyor ama davet bağlantısı üretilmiyordu.
3. **İade talebi açılamıyordu.** Ekran `kalanIadeDers` alanını (talepten SONRA kalan) paketin üst sınırı sanıyordu; tamamı seçiliyken 0 olur. Sınır artık `iadeEdilebilirDers`.

Üçünü de testler görmedi, çünkü web testleri elle yazılmış sahte yanıt kullanıyordu. Bunun için `apps/api/test/uctan-uca-pg.test.ts` ve `apps/web/e2e/ortak/satis-davet-gercek.spec.ts` eklendi.

## Kararlar
| Konu | Karar |
|---|---|
| Veli daveti | `POST /veliler/:id/davet`, yalnız `ogrenci.tam` (süper yönetici, yönetici) + yeniden doğrulama + gerekçe. Öğrenci davetinden dar: bağlantıyı alan çocuğun programını ve ödemesini görür. Etkin hesaba üretilmez; 18 yaş altı bağlı çocuğu olmayan veliye açılmaz. |
| Girişsiz öğrenciye hesap | `POST /ogrenciler/:id/hesap`, `ogrenci.duzenle` + yeniden doğrulama. Yaş kuralları kayıttakiyle aynı. İçe aktarılan ve 13'üne giren öğrenci için. |
| Dört göz ve indirim tavanı | Ayarlar'da artık ekranı var (sunucuda zaten vardı). Varsayılan değişmedi: satışı giren kendi satışını onaylayamaz. Kapatılırsa ekran da izin verir. |
| Randevu bildirimleri (0038) | İptalde öğretmene (öğrenci adı yazılmadan), akademi iptal ettiyse ya da randevu aldıysa öğrenciye ve 18 yaş altının velisine bildirim. Ödevi olan derse sonradan randevu alana "Yeni ödev" gider (rapor 21, risk 3 kapandı). |
| Tek randevu iptali | Ders ekranında onay sorar. |
| "Sistem Otomatik" | Personel listesinde görünmez ve düzenlenemez: rolü değişirse otomatik ders iptali dururdu. |

Küçük düzeltmeler: tutarda iki kuruş hanesi, cümle içi gün adları, ders sihirbazında tarih ve bağlantı hatası, paket ekranında veri aktarımındaki paket kodu, içe aktarımda telefon çakışmasının satır numarası.

**Para ve hak etkisi:** satış, ödeme, iade ve hak yazan sunucu kodu değişmedi. İade ekranında yalnız seçilebilecek üst sınır düzeldi; tutarı yine sunucu hesaplar.

## Canlıya alma (ayrı onay ister)
Yedek → 0038 → grants → api, worker ve web imajı. Yeni ortam değişkeni, yetki anahtarı, web adresi ve kuyruk yok. Geri dönüş: eski imajlar 0038 ile çalışır; down betiği yalnız tetikleyicileri kaldırır, veri silmez.

Gözden geçirme ve test sonuçları: `ekip/raporlar/22_uctan_uca_inceleme.md`.
