# Faz 1 Tur 3: lider kararları

Tarih: 2026-11-07. Kaynak: `ekip/faz1/01-03`, `ekip/tartisma/faz1_*`. Tartışma bu turla kapanır. Kullanıcıya ait maddeler aşağıda B bölümünde; onay gelene kadar 01-03 belgelerinde önerilen değil, bu dosyadaki hâl geçerlidir.

## A. Lider kararları (plan metnini değiştirmez)

| # | Konu | Karar | Dayanak |
|---|---|---|---|
| L-1 | Öğretmen profili şeması (K-D1) | `kisi` | PLAN 7 |
| L-2 | Telafi modeli (K-D2) | Her telafi kendi 0 TL `ogrenci_paketi` satırında; iade tabanına girmez | data; karar 4 |
| L-3 | RLS (K-D3, İ-2) | Faz 1'de, üç tablo, ayrı migrasyon. `aktorIslemi` ilk commit'ten, depolar zorunlu `AktorTx` alır. 1A sıkışırsa ilk kesilen RLS olur; sahiplik matrisi ve `aktorIslemi` kalır | data + backend (B-4) |
| L-4 | `NULL` branş/tür (K-D4) | Kullanıcı K-6 kararına kadar serbest, sonra `NOT NULL` | data |
| L-5 | B-11 (K-D5) | Bu turda kolon yetkisiyle kapanır | iade tabanı korunur |
| L-6 | `akademi_test` (K-D6) | Sıfırlanır: yalnız test verisi, 922 yetim satır kalıcı olmasın | data |
| L-7 | Telafi durumu (İ-1) | `telafi_bekliyor` son durum; API türetilmiş `telafi {durum, bitisAt}` döner | data, backend, QA aynı görüşte |
| L-8 | Kilit sırası (B-1) | Kontenjan kilidi yalnız yer tutmayan → yer tutan geçişte. Öğrenci iptali profil → randevu → paket. Ders iptali profil almaz, yeni telafi paketi yazar. İki senaryo QA listesine eklenir; gerçek PG'de kanıtlanmadan kabul sayılmaz | backend |
| L-9 | Yeniden deneme | En dışta 3 deneme, `lock_timeout` 3 sn, tükenince `SUNUCU_MESGUL` 503. Günlükte 23P01 `DETAIL` süzülür | backend |
| L-10 | Ön koşul kapısı (B-5) | B-43, B-49, B-55, B-56 kodu durdurmaz; hesap açan akışın QA kapısıdır. B-46 veli bağlamadan önce kapanır (QA İ-6) | backend, QA |
| L-11 | Hesap düzeltme yetkisi (B-6) | Öğretmen dışı personel rolü taşıyan hedefte `personel.duzenle` gerekir; `ogrenci.duzenle` yalnız öğrenci hesabına yazar. Hepsi yeniden doğrulama, oturum ve kod kapatma, denetim | yetki yükseltme yolu |
| L-12 | Doğum tarihi düzeltme (QA İ-6) | Yalnız `ogrenci.tam`, yeniden doğrulama, gerekçe, denetim | yaş kuralları tek düzeltmeyle aşılmasın |
| L-13 | Yoklama kaydı (B-7, fe İ-3, L6) | Cihazda taslak (yalnız `randevuId → durum`, ad yok; çıkışta silinir) + tamamlamada tek idempotent istek. `surum` > 1 yalnız düzeltmede | backend, frontend |
| L-14 | Saat değişikliği (B-8) | Ön izleme çakışanları döner, yazma `telafiyeAlinacak[]` taşır, eşleşmezse `PLAN_ONIZLEME_ESKI`; telafi ve saat tek işlem | backend |
| L-15 | Hak seçimi (QA İ-8, fe İ-1) | Salt okunur; istekte paket ve öğrenci kimliği yok, ek alan 400. [KARAR] en yakın bitiş sunucuda | QA |
| L-16 | Tohum (QA İ-7) | `scripts/` altında, tam ad izin listesi, `NODE_ENV` boşsa ret; `verildi` Faz 1'de `akademi_app` için DB'de kapalı | QA |
| L-17 | Çevrimdışı (fe İ-5) | Service worker kuralı değişmez: API önbelleğe girmez. 1A'da ağ yoksa bellekteki son veri ve "Bağlantı yok", yazma kapalı | QA, MOBIL_PLAN |
| L-18 | Sunucu kuralı (fe İ-8) | Süre, eylem ve gösterim durumu sunucudan (`eylemler[]`, `iptalSonu`, `baglantiAcilisAt`); istemci saat hesaplamaz. Yaş formda `yasSinifi()` ile, kayıtta sunucuda | frontend, backend |
| L-19 | Yerleşim (fe İ-4) | `genişlik ≤ 700 || (pointer:coarse && kısa kenar ≤ 500)`; yatay kural genel CSS | frontend |
| L-20 | Takvim 1A (fe İ-6) | Web Hafta + Gün, mobil gün şeridi + Gün + ardışık Hafta. Ay, uygunluk, yatay ızgara, kaydırma 1B. Kütüphane yok | frontend |
| L-21 | Sihirbaz (fe İ-7) | Yan etkisiz ön izleme ucu, 400 ms; "Dersi aç" ve boş saat çipleri 1B; düğme pasif olmaz | frontend |
| L-22 | Hata kataloğu (Ç10, L7) | Tek katalog: `IPTAL_SURESI_GECTI`, `HAK_YOK`, ders çakışması için ayrı kod; `{saat}` ayardan; yaş sınıfı adları hizalanır | P1 |
| L-23 | Belge düzeltmeleri | 03: "Başka derse geç", onay kuyruğu, seri "bu ve sonrakiler", ders notu çıkar; "hakkı geri verilmez" metni. UI/UX kodlamadan önce G-numarası → ekran tablosu verir (G-22, Etkilenenler, plan itirazı, G-21, G-15, G-16, G-23, Veliler) | Ç1-Ç11, fe İ-1, İ-2 |
| L-24 | Faz 1'de zorunlu kapananlar | B-43, B-46, B-49, B-51, B-55, B-56 ve K-2 seçilirse B-48 | QA |
| L-25 | "Bitti" kapısı | `tartisma/faz1_qa-security-engineer.md` 13 maddelik kapı ve Y1-Y13 kabul edildi; testler kod öncesi yazılır, kırmızı başlar | QA |
| L-26 | İş sırası | Backend P0-P12, frontend ekran sırası tartışma dosyalarındaki gibi. Tahmin kalibre değildir, söz olarak verilmez | backend, frontend |
| L-27 | Veli numarası (A1) | Karar 19'un "gösterilmez"i kod akışı, öğrenci formu ve öğrenci ayrıntısı içindir; Veliler ve Etkilenenler'de karar 28 kadar görünür | UI/UX dar okuması kabul |
| L-28 | "Yapamadım" reddi (A2) | L-13 gereği sunucuda katılım tamamlamada oluşur: tamamlanmış ders ve düzeltme varlığı sunucuda reddedilir; cihazdaki taslak için ekran uyarır, sunucu kuralı sayılmaz | karar 22 + L-13 |
| L-29 | Süre dolumu (A7) | İstemci `sunucuSaati` farkıyla `iptalSonu` geçince düğmeyi kaldırır; yetki kararı değildir, sunucu reddi aynı metinle kesindir. QA testi bu hâle göre yazılır | L-18 + QA |
| L-30 | Telafi dersine istisna (A8) | Aynı kural: kaynağı telafi olan randevuda da karar 21 geçerli | karar 21 |
| L-31 | "Arandı" izi (A3) | P8'e tablo ve uç eklenir: etkilenen kişi başına arandı, kim, ne zaman; kişi verisi tekrar yazılmaz | karar 20 |
| L-32 | Bağlantı alındıktan sonra plan itirazı (A4) | Otomatik telafi üretmez, yönetim iş listesine düşer; bağlantı okuma zamanı randevuda tutulur | QA |
| L-33 | 13 altı için itiraz (A5) | Yönetim Randevular'dan iptal veya istisna yolunu kullanır; ayrı akış yok, pilotta veli paneli yok | karar 6 |
| L-34 | Veli iletişim düzeltme ve kod hedefi (A6) | `veli.baglanti` + yeniden doğrulama + denetim; oturum ve kodları kapatır. Bir öğrencinin davetini üreten kişi aynı öğrencide kod hedefini değiştiremez, ikinci yetkili gerekir | L-11, karar 19 |
| L-35 | QA ekleri (A9) | Dersten 2 saatten az kala iptal kırmızı iş kalemi; aktör başına aylık istisna sayısı iş listesinde | karar 20, 21 |
| L-36 | `01_gereksinim.md` (A10) | G-03, G-05, G-06, G-08, G-16, G-18, G-25 ve bölüm 1 eski; çelişkide 03, 04 ve bu dosya geçerli. Faz 1 raporunda eşitlenir | lider |

## B. Kullanıcı kararı
K-1...K-10, K-D7, K-D8, ders linki, okuma izi ve ekran soruları 1-8 alındı: `04_kullanici_onaylari.md` madde 18-31.
