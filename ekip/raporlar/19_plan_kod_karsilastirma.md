# Plan ile kodun karşılaştırması (22 Ara 2026)

Kapsam: `PLAN.md` MVP-A ve MVP-B (Faz 0-3), `MOBIL_PLAN.md` M1, dilim belgelerindeki "sonra" notları; dal `yayin-faz2`. Yöntem: kod taraması ve sekiz geliştirme hesabından veli, öğrenci, öğretmen ve finansla gerçek tarayıcıda giriş (web ve mobil). **Güncelleme (22 Ara 2026): madde 1-4 yapıldı** (`ekip/kararlar/16_acilis_eksikleri.md`, migrasyon 0031, canlıda). **Güncelleme (23 Ara 2026): madde 5-8 yapıldı** (`ekip/kararlar/17_veli_kvkk_kayit.md`, migrasyon 0032 ve 0033, canlıda değil). **Güncelleme (23 Ara 2026): Ödemeler ve öğrenci hesabı, Ay görünümü, açık oturumlar yapıldı** (`ekip/kararlar/18_tamamlama.md`, canlıda değil). Diğer maddeler yapılmadı.

## Açılıştan önce gerekli (YAPILDI; tablo tespit anını anlatır)
| # | Eksik | Kanıt |
|---|---|---|
| 1 | **Ders bağlantısını öğrenci, öğretmen ve veli göremiyor.** "Derse gir" ucu (G-16) yok; bağlantı yalnız yönetimin ders ayrıntısında. | `pg-randevu.ts`, `pg-ogretmen-ders.ts`, `pg-cocuk.ts` bağlantı döndürmez; `ogretmengun/ortak.tsx` 31. satır notu |
| 2 | **Giriş sonrası ilk sayfa üç hesap türünde boş.** Veli `/genel`: "Bu ekrana erişim izniniz yok." (ekran `takvim.goruntule` ister). Öğrenci ve öğretmen `/ana`: "Bu ekran henüz hazır değil." | Tarayıcıda görüldü, web ve mobil |
| 3 | **Havale için IBAN/banka bilgisi hiçbir yerde yok.** Öğrenciye "havaleyi yapın" denir, nereye yapacağı yazmaz. Karar 35 bilgiyi Ayarlar'da ister. | Kodda ve şemada alan yok |
| 4 | **Şifremi unuttum / şifre değiştirme yok.** Şifre yalnız davet bağlantısıyla belirlenir. | `oturum/rotalar.ts` |

## Kararda var, yapılmamış (YAPILDI; tablo tespit anını anlatır)
| # | Eksik | Kaynak |
|---|---|---|
| 5 | Velinin 13 yaş altı çocuk adına ders bulması, randevu alması ve iptali | PLAN 5 [KARAR]; bugün yönetim adına yapar |
| 6 | Velinin ödeme yapması (kart ya da dekont yükleme); izin `odeme.cocuk.yap` tanımlı, ucu yok | PLAN 5 [KARAR], `faz3/06` |
| 7 | KVKK aydınlatma metni ve rıza ekranı (şimdi yalnız yönetimin işaretlediği onay kutusu) | PLAN 13; metin kullanıcıda |
| 8 | Ders kaydı bağlantısı, rıza ve 30 gün sonra kaldırma | PLAN 5, 13; Bölüm 2 [ÖNERİ: 1.1] |

## Planda var, pilot onsuz yürür
Finans'ta Ödemeler, borçlar ve öğrenci hesabı sekmeleri; takvimde Ay görünümü ve boş saate tıklayıp planlama; sihirbazda taslak saklama; öğretmen uygunluğu uyarısı; hızlı arama (Ctrl+K); açık oturumları görme ve uzaktan çıkış; anlık eşitleme (SSE); modül aç-kapa; Kurslar sayfalama; veli arama tam telefonla; Etkilenenler "Arandı" işareti; öğrencinin randevu ekranında kalan hak toplamı.

## Bilinçli ertelenen ya da kapatılan
SMS ve WhatsApp (pilot sonrası, kullanıcı); geçmiş ders aktarımı (karar 39); sunucu yedeği (karar 45, yeniden sorulacak); öğretmen notlarının veliye görünmesi (kapalı); kart iadesinin iyzico API'siyle yapılması (panelden); Sürüm 1.1 listesi (PLAN 2).

## Açılış için kalan dış işler
E-posta (SMTP) düzelip `GIRIS_KODU_KAPALI` satırının kaldırılması; iyzico anahtarı ve sandbox denemesi (imza fiyat biçimi, `identityNumber`); KVKK metinleri; ekranların kullanıcıyla denenmesi.

## Düzeltme: rapor 18 bulgu 5 geçersiz
"`rls_veli_baglisi` ve `ogrenci_alicilari` UTC gününü kullanır" tespiti yanlıştı: `kisi.yas_sinifi` varsayılan günü 0005'ten beri `Europe/Istanbul`. Yeni migrasyon gerekmedi. Oturum saat dilimi değiştirilerek sınandı (`db/test/migrations.test.mjs`, 0028 "18. dogum gunu siniri").
