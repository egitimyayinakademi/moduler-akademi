# Gözden geçirme: uçtan uca deneme ve düzeltmeler (23 Ara 2026)

Kapsam: karar 19, migrasyon 0038, iki yeni uç, değişen ekranlar. Ayrı turda güvenlik, yetki ve para odağıyla okundu. **Gözden geçiren, kodu yazanla aynıdır.**

## Sonuç: açık Kritik/Yüksek bulgu yok
| Bakılan | Bulgu |
|---|---|
| Veli daveti | İzin hem rotada hem işlem içinde; personel hesabına ve etkin hesaba üretilmez. Yanıtta e-posta dönmez, yalnız var/yok bilgisi. Belirtecin özeti saklanır, denetime adres yazılmaz. |
| Girişsiz öğrenciye hesap | Profil kilitlenir, hesabı olana 409. Yaş, veli ve telefon kuralları kayıttakiyle aynı işlevden. |
| 0038 | DEFINER işlevlerde sabit `search_path`, PUBLIC'ten geri alma. Öğretmene öğrenci adı gitmez. Bildirim alanları zorunlu sütunlardan gelir, boş değer randevuyu engellemez. Randevular tek tek yazıldığı için toplu bildirim oluşmaz. |
| Para ve hak | Satış, ödeme, iade ve hak yazan sunucu yolu değişmedi. |
| Dört göz ayarı | Kuralı sunucu uygular; ekran yalnız ayarı okur. |

Kalan risk: (1) geçmiş tarihli saat ücreti eski hakediş dökümünü değiştirir; onay penceresi uyarır, dönem kilidi yok. (2) Destek rolü herkese duyuru gönderebilir ve girişsiz öğrenciye hesap açabilir (mevcut yetki tablosu).

Denenmeyenler: "Dersi yapamadım" akışı, personel ekleme ve denetim ekranı bu turda elle gezilmedi. KVKK, ders kaydı ve şifre değiştirme yalnız var olan e2e testleriyle koştu. Canlı sunucuda giriş yapılmadı; canlıdaki üç hata aynı kodun buluttaki kopyasında görüldü.

## Testler (bulut, PostgreSQL 18.6, Chrome)
- API: 821 geçti, 5 atlandı, 2 düştü. Biri yeni alanları beklemiyordu, düzeltildi (24/24). Diğeri bilinen dalgalı `oturum-pg` testi; tek başına 62/62. Paket baştan koşulmadı.
- Web birim 699/699, ardından eklenen iptal onayı testiyle `ders.test` 9/9. `db:test` 82/82. Tip denetimi temiz.
- `tests/pg`: 139 geçti, 2 bilinen not (todo). PR 17'de düşen iki test ürün hatası değildi: test veritabanında PUBLIC'e açık CREATE yetkisi ve ICU yerine libc yerel ayarı.
- `tests/guvenlik`: 380 geçti, 1 bilinen not, 1 düştü (CORS). Neden bu ortamın `.env.local` dosyasındaki `WEB_ORIGIN`; satır olmadan 18/18.
- Tarayıcı (e2e): 87 testin 76'sı geçti, düşen yok; 11 gerçek API testi yatay düzende bilerek atlanır. Kapı koşumu (üç tekrar, performans) yapılmadı.
