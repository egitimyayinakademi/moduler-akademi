# Benzer sistemlerle karşılaştırma ve tamamlama (23 Ara 2026)

Dayanak: kullanıcı "proje bitmediyse araştır, benzer sistemde ne olmalıysa tamamla, bana sorma" dedi. Aşağıdaki seçimler geliştirmede yapıldı, kullanıcı onayından ayrıca geçmedi, hepsi geri alınabilir. Migrasyon **0034-0037** (gerekçeleri dosya başlarında) + `db/grants/akademi_app.sql`. **Canlıya 23 Ara 2026'da alındı (kod 6e7e2dc).**

Bakılan sistemler: TutorCruncher, Teachworks, Hippotenus, Keys, KursMax, KursPro, okulyonetimi.net, Wise (tanıtım sayfalarından; ürünler denenmedi). Ortak olup bizde bulunmayanlar yapıldı, gerisi aşağıda gerekçesiyle dışarıda.

## Yapılanlar
| Konu | Karar |
|---|---|
| Ödev (0034) | Ders başına tek ödev, düz metin, isteğe bağlı son tarih. Yazan: dersin öğretmeni ya da `takvim.duzenle`. Öğrenci "yaptım" işaretler; not ve puan yok. 18 yaş altının velisi ödevi görür (öğretmenin öğrenci notları veliye yine kapalı), 13 yaş altında veli işaretler. Bildirim ders başına bir kez gider. Kaldırılıp yeniden verilen ödevde eski işaretler silinir. |
| Bekleme listesi (0035) | Yalnız dolu derse girilir, öğrenci başına en çok 10 ders. **Yer ayırmaz, randevu almaz, hak düşmez:** yer açılınca bekleyen herkese bildirim gider, ilk alan kazanır. Worker'ın dakikalık hatırlatma işinde çalışır, yeni kuyruk yok. |
| Duyuru (0036) | Yalnız uygulama içi bildirim. Hedef: herkes, öğrenciler, veliler, öğretmenler ya da bir kurs. Gönderen `bildirim.duzenle` (süper yönetici, yönetici, destek). Gönderim öncesi alıcı sayısı gösterilir; **geri alınamaz.** |
| Öğretmen hakedişi (0037) | Raporlar'da üçüncü sekme. Tamamlanan ders × ders gününde geçerli saat ücreti; her ders kuruşa yuvarlanır. **Yalnız hesaptır:** öğretmene yapılan ödeme tutulmaz, öğretmen görmez. Gören `rapor.finans.goruntule`, ücret giren `finans.duzenle` + yeniden doğrulama. Geçmiş tarihli ücret geçmiş dönemi yeniden hesaplatır. |
| Ödemeler ve öğrenci hesabı | `/finans/odemeler`: bütün satışlar ve ödemeler, öğrenciye göre süzülür. Yalnız okur. |
| Takvimde Ay görünümü | Yönetim takviminde, web ve mobil ayrı. |
| Takvime ekle | Öğrenci randevusu ve veli programında `.ics` dosyası. Ders bağlantısı dosyaya yazılmaz. |
| Açık oturumlar | Profilim'de cihaz listesi ve "diğerlerini kapat". Yalnız kendi hesabı; IP gösterilmez. |
| Denetim ekranı | Ödeme, iade, öğrenci ve ders işlemleri "Diğer işlem" görünüyordu; hepsinin adı var. `katalog.test.ts` sunucudaki kodlarla eşleşmeyi denetler. |

Yeni izin yok, yeni ortam değişkeni yok, yeni kütüphane yok. **Para ve hak yazım yolu değişmedi.**

## Bilerek yapılmayanlar
Aday/ön kayıt formu (KVKK metni gerekir), taksit (MVP dışı karar), SMS ve WhatsApp (pilot sonrası karar), sınav ve not modülü, destek talepleri, hızlı arama, anlık eşitleme, çok şube, öğretmene ödeme takibi, e-fatura. Pilot bunlarsız yürür; ihtiyaç pilotta görülürse açılır.

## Canlıya alma (ayrı onay ister)
Yedek → 0034, 0035, 0036, 0037 (0032-0033 uygulanmadıysa önce onlar) → grants → api, worker ve web imajı. Worker şart: `bekleme_bildir` çağrısı yeni kodda. Web şart: `Caddyfile.web` yol listesine `/odevlerim` ve `/duyurular` eklendi. `kuyruk:kur` gerekmez. Down betikleri yeni tabloların verisini siler; canlıda kullanılmaz.

Testler: `apps/api/test/tamamlama-pg.test.ts` ve web özellik testleri. Gözden geçirme: `ekip/raporlar/21_tamamlama_inceleme.md`.
