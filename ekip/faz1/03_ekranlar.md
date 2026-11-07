# Faz 1 ekran tasarımı: ders ve randevu (web ve mobil ayrı)
Yazan: UI/UX. Sürüm: Tur 3 sonrası. Bağlayıcı kaynak: `kararlar/04` madde 18-31, `kararlar/10` L-1...L-26; ayrıca PLAN v5, MOBIL_PLAN, prototip-v3, `apps/web/src/ui`. Üretim kodu yok. Bölüm numaraları korunmuştur; 14-21 Tur 3 eklentisi, 22 G-numarası tablosu.

## 0. Ortak kurallar
- **Kabuk:** Yeni özellikler `web/` ve `mobile/` görünümleri ayrı, çekirdek kanca ortak. Web: başlık + sağda tek ana düğme, liste + sağ yan panel. Mobil: kısa başlık, gruplu satır, alt sayfa, tam ekran adım, altta tek ana eylem. **Hitap:** Her rolde "siz" (karar 31).
- **Sunucu kuralı (L-18):** Süre, eylem ve gösterim durumu sunucudan gelir: `eylemler[]`, `gosterimDurumu`, `iptalSonu`, `baglantiAcilisAt`, `sunucuSaati`. Ekran dakika saymaz, cihaz saatine bakmaz; zamanı kesin saatle yazar ("Salı 13:30"). Yetkisiz veya sunucunun vermediği eylem gizlenir.
- **Ortak durumlar:** yükleniyor `Yukleniyor`; hata `Hata` + "Tekrar dene"; kod metni `hataMetni`; aynı kaydı başkası değiştirdiyse: "Bu kayıt az önce değişti. Yenileyip tekrar deneyin." **Geri al kuralı:** Para, hak, bildirim üreten işlemde geri al yok, `OnayOzeti` var. Prototipteki yayınlama ve saat değiştirmedeki 6 sn geri al kalkar.
- **Çevrimdışı (L-17):** API önbelleğe girmez. Ağ yoksa ekranda bellekteki son veri kalır, üstte "Bağlantı yok" görünür, yazma düğmeleri kapanır: "Bağlantı yok. Bağlanınca tekrar deneyin." Ders bağlantısı çevrimdışı gösterilmez, cihazda saklanmaz (karar 24). Kalıcı yerel kayıt 1A'da yok.
- **Hata kataloğu (L-22, tek kod, tek metin):**

| Kod | Metin |
|---|---|
| `IPTAL_SURESI_GECTI` | "İptal süresi geçti. Randevuyu başlamadan en az {saat} saat önce iptal edebilirsiniz." (`{saat}` ayardan) |
| `HAK_YOK` | "Bu ders için geçerli hakkınız yok. Akademiyle görüşün." Yönetim: "Ece A.'nın bu ders için geçerli hakkı yok." |
| `KONTENJAN_DOLU` | "Bu dersin kontenjanı doldu. Başka bir ders seçebilirsiniz." |
| `OGRENCI_CAKISMA` | "Bu saatte başka dersiniz var." + kendi dersi. Yönetim: "Ece A. bu saatte başka derste." |
| `OGRETMEN_CAKISMA` | Bölüm 2 çakışma kartı |
| `KATILIM_EKSIK` | "3 öğrencinin katılımı girilmedi." |
| `KATILIM_VAR` | "Bu derste katılım girilmiş. Dersi tamamlayın ya da akademiyle görüşün." |
| `PLAN_ONIZLEME_ESKI` | "Etkilenen öğrenciler değişti. Yeni listeyi görüp tekrar onaylayın." |
| `SUNUCU_MESGUL` | "Şu an yoğunluk var. Birazdan tekrar deneyin." |
- **Durum: renk + simge + metin, mavisiz** (`Etiket`, takvim bloğu aynı eşlemeyi kullanır; takvimde renk durumu anlatır, karar 31):

| Ders oturumu | Zemin (jeton) | Simge | | Randevu / Yoklama | Ton | Simge |
|---|---|---|---|---|---|---|
| Taslak | `surface`, kesik çizgi | ✎ | | Onaylandı | ok | ✓ |
| Rezervasyona açık | `soft` | ● | | İptal edildi | notr | ✕ |
| Rezervasyona açık, min eksik | `warnbg` | ▲ "Min eksik" | | Tamamlandı | ok | ✓ |
| Kesinleşti | `okbg` | ✓ | | Katılmadı | sorun | ✕ |
| Kontenjan doldu | `okbg` | ■ | | Telafi bekliyor | uyari | ↻ |
| Devam ediyor | `fill` | ▶ | | Katıldı | ok | ✓ |
| Tamamlandı | `soft`, soluk metin | ✓ | | Geç katıldı | uyari | ◔ |
| İptal edildi | `badbg`, üstü çizili | ✕ | | Onay bekliyor (Faz 1'de üretilmez, yalnız sözlükte) | uyari | ◔ |
| Planlama değişti (ek rozet) | `warnbg` | ↻ | | | | |

Değişen: `DURUM_TONU` içindeki `planli: uyari` yanlış; sözlükteki 6 randevu durumuna geçilir. Prototipin `b-info` ve pastel `p1-p4` kullanımı kalkar.
- **Yerleşim (L-19, karar 31):**
- **Mobil tasarım:** `genişlik ≤ 700 || (pointer:coarse && kısa kenar ≤ 500)`. Telefon iki yönde de mobilde kalır; klavye düzeni değiştirmez.
- **Yatay telefon, genel CSS, ağaç değişmez:** alt gezinme 48 px, başlık tek satır, `AltSayfa` sağda yarı genişlik, klavye açıkken sabit alt çubuk gizli. Ekrana özgü yalnız iki CSS düzeni: yoklama satırı (ad solda, 3 düğme sağda), sihirbaz (iki sütun).
- **701-1024 px:** ayrı tablet düzeni yok, web daralır. Sol menü 200 px; yan panel sağdan 380 px kaplama; tablo en önemli 4 sütuna iner; `pointer:coarse` iken dokunma alanı 44 px, hover'a bağlı bilgi yok.
- **Yeni ortak bileşenler (`ui/`):** `Segment` (css var), `YanPanel`, `AjandaListesi`, `FiltreSatiri` (web), `FiltreSayfasi` + `FiltreCipleri` (mobil), `AramaliSecim` (web açılır, mobil tam ekran), `AdimKabugu`, `SabitAltCubuk`, `Fab`, `Doluluk`, `DersDurumu`, `CakismaKarti`, `HakSatiri` (salt okunur), `NumaraGoster` (bölüm 15). Mevcutlar: `Dugme, Girdi, MetinAlani, Secim, Etiket, Bildirim, Bos, Hata, Yukleniyor, AltSayfa, Pencere, OnayOzeti, GuvenlikOnayi`.

## 1. Takvim ve Planlama (yönetim)
- **Amaç:** Hangi ders ne zaman, kim boş, nerede sorun var görmek ve ders planlamak. **Korunur:** süre kadar uzayan blok, yan yana çakışanlar, "şimdi" çizgisi, boş saate tıklama, bugün vurgusu, gün şeridi. **Değişir:** "Öğretmene göre" sekmesi Gün görünümüne katılır, "Ders türüne göre" filtre olur; pastel sayı kutuları ve lejant bloğu kalkar (lejant "?" açılır). Kütüphane yok (L-20). Pzt-Cmt; Pazar'da ders varsa sütun açılır.
- **1A:** web Hafta + Gün (öğretmen sütunlu); mobil gün şeridi + Gün + ardışık Hafta (L-20). **1B:** Ay ve uygunluk taraması (ikisi); mobilde yatay ızgara, kaydırma hareketi, öğretmen filtresinde boş aralık satırları.
- **Web.** Başlık satırı (‹ Bugün ›, tarih aralığı, `Segment` Gün/Hafta, sağda "Yeni ders"); altında `FiltreSatiri` (Öğretmen, Branş, Tür, Durum).
- *Hafta (varsayılan):* Pzt-Cmt sütun, 08:00-24:00; açılışta "şimdi"ye kayar. *Gün:* her öğretmen bir sütun.
- Boş saate tıkla: sihirbaz gün/saat dolu açılır. Bloğa tıkla: `YanPanel`de ders ayrıntısı. Sürükle-bırak yok.
- Durumlar: "Bu hafta planlanmış ders yok." + "Yeni ders"; "Bu filtreye uyan ders yok." + "Filtreleri temizle"; yüklenirken ızgara yerinde kalır; aynı öğretmenin kesişen bloğu sorun çerçevesi + "Çakışma".
- Bileşen: `ZamanIzgarasi`, `DersBlogu`. Klavye: Tab ile ızgaraya gir, oklarla bloklar arasında dolaş, Enter ayrıntı.
- **Mobil.** Başlık + filtre simgesi; `GunSeridi` (‹ Pzt-Cmt ›, günde ders sayısı, oklar); `Segment` Gün/Hafta; ajanda.
- *Gün (varsayılan):* saat, ders adı, öğretmen, doluluk, durum. *Hafta:* ızgara değil, günler ardışık ajanda, yapışkan gün başlığı.
- `Fab` "+" seçili gün dolu açılır. "Uzun bas" yok. Satıra dokun: `AltSayfa` ayrıntı.
- Durumlar: web ile aynı; "Bu gün ders yok." + "Ders planla".

## 2. Ders oturumu sihirbazı
- **Amaç:** Hatasız ders planlamak; çakışan ders ve saati görmek. **Korunur:** kurs, öğretmen, tarih, saat, süre 45/60/90, tür, min/max, kapanış, tekrar, bağlantı iki modu, yayın, taslak, özet. **Değişir:** hata-duvarı kalkar, kontrol canlı; öğretmen listesi kursa göre süzülür; yayın iki düğme; gerçek tarih seçici.
- **Canlı kontrol (L-21):** Yan etkisiz ön izleme ucu, alanlar dolunca 400 ms sonra; eski yanıt atılır. "Kontrol ediliyor…" yalnız uzun sürerse; temizse "✓ Çakışma yok". Ana düğme **pasif olmaz**; kontrole ulaşılamazsa açık kalır, karar sunucuda; red gelirse form korunur, kart açılır.
- **Çakışma kartı (ikisinde aynı metin, farklı yer):**
- Öğretmen: "**Ayşe H. bu saatte başka derste.** Fizik · Grup, Salı 10 Kasım 14:00-15:00". Engeldir (karar 31). "Dersi aç" ve boş saat çipleri 1B.
- Seri: "**8 dersin 2'si çakışıyor.**" + tarih, ders, saat listesi + "Saati değiştir" ve "Çakışanları atla, 6 ders planla".
- Uygunluk dışı (1B, G-03 ile): "Ayşe H. Salı 14:00-15:00 için uygun girilmemiş." + onay kutusu "Yine de planla".
- **Web.** Tek ekran (karar 31): `Pencere` 860 px, sol form 3 bölüm (Ders, Zaman, Katılım), sağ sabit **Kontrol** sütunu: canlı özet + çakışma kartı. Ana "Dersi yayınla"; ikincil "Taslak kaydet"; metin "Vazgeç". Katlı satır: "Kapanış: ders başlayana kadar · Bağlantı: öğretmenin odası · Değiştir". Bireysel seçilince min/max kalkar. Katılım bölümünde isteğe bağlı "Öğrenci ekle" (özel ders). Dolu kapatmada cihazda saklanır: "Yarım kalan bir dersiniz var." + "Devam et" / "Sil"; çıkışta silinir.
- **Mobil.** `AdimKabugu` tam ekran, 3 adım (karar 31): 1 **Ders** (kurs, öğretmen) → 2 **Zaman** (tarih, saat, süre, tekrar; çakışma kartı alt düğmenin üstünde) → 3 **Katılım ve yayın** (tür, min/max, katlı ayarlar, özet). Alt düğme "Devam" → son adımda "Dersi yayınla"; "Taslak kaydet" metin düğme. Çakışma varken "Devam" açık, basınca karta kayar. Klavye açıkken alt düğme klavyenin üstünde. Yerel saat seçici + 16 px alan. Android geri tuşu bir adım geri gider.
- **Hatalar:** "Minimum, maksimumdan büyük olamaz." · "Bu kursta yetkin öğretmen yok. Kurslar ve Branşlar'dan atayın." · "Bu öğretmenin sabit odası yok. Derse özel bağlantı girin." · "Yalnız Zoom veya Meet bağlantısı girilebilir." **Başarı:** "Ders yayınlandı, öğrenciler görebilir." / "Taslak kaydedildi, öğrenciler görmez."

## 3. Dersler (ve ders ayrıntısı)
- **Amaç:** Oturumları durumlarına göre takip etmek. **Korunur:** durum süzme, ders ayrıntısı, iptalde etkilenen listesi. **Değişir:** toplu seçim kalkar (1.1); "1 saat ileri" yerine form + ön izleme; 6 sekme → `Segment` Yaklaşan / Taslak / Geçmiş + durum filtresi. Seride her ders tek tek yönetilir; seri kapsamı seçimi yok (G-06, 1.1).
- **Web.** Tablo 5 sütun: Ders (ad · tür), Öğretmen, Zaman, Doluluk, Durum; satıra tıkla `YanPanel`: zaman, öğretmen, `Doluluk`, öğrenci adları, "Bağlantıyı göster" (bölüm 19). Eylemler: ana duruma göre tek ("Yayınla" / "Öğrenci ekle"), ikincil "Düzenle" (saat, öğretmen, max), metin "Dersi iptal et"; yetkiye göre "Yoklamayı gir/düzelt" ve "Etkilenenler". Üstte "Yeni ders". Boş: "Henüz ders yok. İlk dersi planlayın." Min eksik: "Min 5, 3 kayıt".
- **İptal** `OnayOzeti`: "12 öğrenci etkilenir. Hakları korunur, telafi tanımlanır." + liste + gerekçe ("Kişi bilgisi yazmayın.") + "Dersi iptal et". Başarıda Etkilenenler açılır (bölüm 15).
- **Saat/öğretmen değişikliği (L-14):** önce/sonra + etkilenenler. Çakışan öğrenci varsa: "Şu öğrenciler derse gelemeyecek, telafi tanımlanır:" + adlar. Onaylanan liste güncel değilse `PLAN_ONIZLEME_ESKI`. 24 saatten az kala gerekçe zorunlu: "Derse 24 saatten az kaldı; bu değişiklik istisna olarak kaydedilir." Başarıda Etkilenenler açılır.
- **Mobil.** Menü'den açılır. `Segment` + filtre simgesi; gün gruplu `AjandaListesi`; `Fab` "+". Satır: saat, ders, öğretmen, durum. Ayrıntı `AltSayfa`: tek ana eylem tam genişlik, diğerleri metin düğme; iptal ve düzenleme ikinci adım olarak aynı sayfada. Öğrenci listesi 5 ad + "12 öğrencinin tümü".

## 4. Kurslar ve Branşlar
- **Amaç:** Hangi kurs hangi branşta, hangi öğretmen o branşı verebilir. **Korunur:** yönetimin atadığı yetkinlik, denetim. **Değişir:** kurs ve branş iki düzey olur. Silme yok, "Pasifleştir". Yetki: Süper, Yönetici, Planlama (karar 26).
- **Web.** İki sütun: solda branş listesi (ad + kurs sayısı), sağda seçili branşın kursları (ad, açık ders sayısı) ve yetkin öğretmenleri (çip + "Öğretmen ata" `AramaliSecim`). Ana "Kurs ekle"; "Branş ekle" sol sütun altında metin düğme. Boş: "Henüz branş yok. Önce bir branş ekleyin, sonra kurslarını." Pasifleştirme: "Bu kursun 3 açık dersi var. Dersler sürer; yeni ders açılamaz."
- **Mobil.** Branş listesi ("4 kurs · 2 öğretmen") → dokun: ayrı sayfa, kurs + öğretmen satırları. Ekleme `AltSayfa` + tam genişlik "Kaydet". `Fab`: listede "Branş ekle", branş sayfasında "Kurs ekle". Öğretmen atama: alt sayfada aramalı işaretli liste.

## 5. Öğretmenler
- **Amaç:** Öğretmen kaydı, branş, sabit oda; uygunluk 1B. Öğretmen uygunluğunu kendi giremez [KARAR]. **Korunur:** liste, program, branş atama, sabit oda. **Değişir:** 6 sekme → 1A: Program, Bilgiler; 1B: Uygunluk. Yetki: görme Süper, Yönetici, Planlama, Destek (karar 16); yazma Süper, Yönetici, Planlama (karar 26). İletişim düzeltme bölüm 21.
- **Web.** Tablo 4 sütun: Ad, Branşlar, Bu hafta ders, Durum. Satıra tıkla: detay sayfası (`/ogretmenler/:id`). "Öğretmen ekle" (Personel + Davet kalıbı; ek: branş, sabit oda). Pasifleştirme, gelecek ders varsa: "Bu öğretmenin 4 gelecek dersi var. Önce dersleri değiştirin." + liste.
- **Uygunluk (1B):** Pzt-Paz 7 satır, aralık çipleri ("09:00-12:00 ✕"), "+ Aralık", kapalı gün "Uygun değil", "Pazartesi'yi tüm hafta günlerine uygula", "Tarihe özel kapalı". Tek "Kaydet". Sürükle-boyama yok. Hata: "Aralıklar çakışıyor: 09:00-12:00 ve 11:00-13:00." Uyarı: "Bu değişiklik 2 dersi uygunluk dışında bırakır. Dersler değişmez."
- **Mobil.** Arama öne, satır: ad, branş, durum; `Fab` "Öğretmen ekle". Detay: `Segment` Program/Bilgiler (1B: Uygunluk). Uygunluk: gün satırı ("Pzt · 09:00-12:00, 14:00-18:00"), dokun: `AltSayfa` aralık listesi, "Aralık ekle", "Kaydet", anahtar "Bu gün uygun".

## 6. Randevular (yönetim: öğrenci adına randevu)
- **Amaç:** Randevuları görmek, öğrenci adına oluşturmak, istisna vermek. **Korunur:** öğrenci adına oluşturma, öğretmen filtresi, çakışma denetimi. **Değişir:** pilotta onay yalnız otomatik (karar 25), onay kuyruğu ve reddetme yok; 5 sekme → `Segment` Yaklaşan / Geçmiş; aramalı seçim; öğrenci çakışması süre kesişimine bakar; toplu çubuk kalkar; "Havale/Nakit" Faz 2. Hak salt okunur, sunucu seçer (L-15).
- **Web.** Tablo 5 sütun: Öğrenci, Ders, Zaman, Öğretmen, Durum. Satıra tıkla `YanPanel`: ayrıntı, `HakSatiri`, kim oluşturdu ("Yönetim oluşturdu: Selin K."), telafi durumu, "Randevuyu iptal et" (süre içi), istisna (bölüm 18). "Randevu oluştur" → `Pencere`, tek ekran: Öğrenci (`AramaliSecim`) → Ders (dolu ve çakışan gri, nedeni yazılı) → `HakSatiri` + özet → "Randevuyu oluştur". Altta "Bu işlem denetim kaydına yazılır." Ders panelindeki "Öğrenci ekle" aynı pencereyi ders dolu açar.
- **Mobil.** Gün gruplu satır; filtre alt sayfası. `Fab` "+" → `AdimKabugu` 3 adım: Öğrenci → Ders → Özet ("Randevuyu oluştur"). Ayrıntı `AltSayfa`. **Metinler:** Hata kataloğu; boş: "Bu görünümde randevu yok."

## 7. Ders Bul ve Randevu alma (öğrenci)
- **Amaç:** Uygun dersi bulup en az adımla randevu almak. 13 yaş altının girişi yok, randevusunu yönetim alır. **Korunur:** gün başlıklı ajanda, filtre alt sayfası, dolu dersler katlı, doluluk, "kaç kişi kaldı", iptal bilgisi. **Değişir:** 3 sıra çip ve 3 sütun kart → tek satır seçici + gün gruplu liste; "Detay" ve "Randevu Oluştur" tek akış.
- **Hak satırı (salt okunur, L-15):** "1 hak kullanılır: Matematik 8'li, son kullanım 12 Ocak". Seçim ve "Değiştir" yok; istekte paket kimliği yok. Telafi kullanılıyorsa: "1 telafi hakkı kullanılır, son kullanım 12 Ocak". Hak branş + türe göre eşleşir (karar 23).
- **Web.** İki sütun: solda gün gruplu satırlar (saat, ders · tür, öğretmen, "3 yer kaldı"), sağda seçili ders: tarih, öğretmen, süre, tür; "Salı 08:00'e kadar iptal ederseniz hakkınız geri verilir."; `HakSatiri`; "Randevuyu onayla". Üstte `FiltreSatiri` (Branş, Tür, Tarih) ve "Kalan hak: 6". Boş panel: "Ayrıntı için bir ders seçin." Altta "Dolu dersler (3)".
- **Mobil.** Başlık + hak çipi; "Filtre" + `FiltreCipleri`; gün gruplu satırlar, her satırda 44 px "+"; satıra veya "+"ya dokun: `AltSayfa` özet + `HakSatiri` + tam genişlik "Randevuyu onayla". Randevuda hak kullanıldığı için tek dokunuşla randevu oluşmaz.
- **Durum ve metinler:**
- Boş: "Bu filtreye uyan ders yok." + "Filtreleri temizle"; hiç yoksa: "Şu an açık ders yok. Yeni dersler eklenince burada görünür."
- Öğrenci çakışması: onay düğmesi yerine "**Bu saatte başka dersiniz var.** Fizik · Grup, Salı 14:00-15:00" + "Randevularıma git".
- Yarış: `KONTENJAN_DOLU`; satır "Doldu" olur, liste yenilenir, panel açık kalır.
- Hak yok: onay düğmesi yerine `HAK_YOK` metni. Tek dal, 18 yaş ayrımı yok, bağlantı yok.
- Min eksik: "3 kişi daha katılınca kesinleşir."
- İptal süresi çoktan geçmişse özet: "Bu randevu iptal edilemez."
- Başarı: "Randevunuz onaylandı." + "Randevularıma git".

## 8. Randevularım (sahteden gerçeğe)
- **Amaç:** Yaklaşan dersi görmek, derse katılmak, süresi içinde iptal etmek. **Korunur (Faz 0 kodu):** web tablo + yan panel, mobil ajanda + alt sayfa, `Segment` Yaklaşan/Geçmiş, "Hakkımı geri ver", hak önizleme "6 → 7", `iptalKapaliMetni`, `Sonuc`. **Değişir:** sahte depo → API; 6 durumlu sözlük; iptal düğmesi ikincil; yeni "Derse katıl". Faz 0'daki "Başka derse geç" eylemi kalkar (aktarım Faz 2, uç yok). Prototipteki "İade al", iptal nedeni kutusu, "destek talebi aç" kalkar (karar 15).
- **Süresi geçen randevu (karar 5, 15):**
- Düğme yok, yerine `IPTAL_SURESI_GECTI` metni; altına: "Derse katılmazsanız ders hakkınız geri verilmez."
- Para iadesiyle ilgili hiçbir bağlantı, metin, düğme yok.
- Sunucu reddi aynı metni verir, liste yenilenir. İstisna yalnız yönetimde (bölüm 18). Plan değiştiyse bölüm 16 ayrıca açıktır.
- **Bağlantı (karar 24):** Pencere 30 dk önce başlar, ders bitince kapanır; ekran sunucunun `baglantiAcilisAt` değerini yazar, dakika yazmaz: "Bağlantı Salı 13:30'da açılır." Açılınca "Derse katıl" anlık ayrı istekle bağlantıyı alır, saklamaz. Yoksa: "Ders bağlantısı henüz eklenmedi. Akademiyle görüşün."
- **Web.** Tablo + yan panel. Panel: "İptal için son zaman: Salı 08:00"; `eylemler[]` içinde varsa ana "Derse katıl", "Hakkımı geri ver" ikincil. Üstte "Ders bul".
- **Mobil.** Ajanda + alt sayfa. Sıradaki derste satır altında tam genişlik "Derse katıl". Alt sayfa: katılım varsa ana; "İptal et" metin; adım 2 özet, "Hakkımı geri ver" ana, "Vazgeç" metin. Boşta `Fab` geniş "Ders bul".
- **Metinler:** Boş: "Yaklaşan randevunuz yok." + "Ders bul"; "Geçmiş randevunuz yok." Başarı: "Randevunuz iptal edildi, ders hakkınız geri verildi."

## 9. Öğretmen Bugün / Program
- **Amaç:** "Şimdi hangi derse giriyorum, yoklamam eksik mi?" Öğretmen telefon, veli, paket, ödeme, doğum tarihi görmez. **Korunur:** sıradaki ders vurgusu, "Derse gir", gün şeridi, "Müsaitlik yönetimde" notu. **Değişir:** Ana ve Bugün tek "Bugün" (karar 31), `/ana` kalkar; özet kutuları, son dersler, materyal yok.
- **Web (Bugün).** Sol geniş: sıradaki ders koyu blok (saat, ders, 8 öğrenci, "Derse gir"), altında bugünün satırları. Sağ dar: "**Yoklaması eksik**" ("Yoklama gir") ve yarın ilk ders. Satır eylemi `eylemler[]`den tek: "Derse gir" ya da "Yoklama gir". Boş: "Bugün dersiniz yok." + "Programıma git".
- **Web (Program).** Hafta/Gün salt okunur (Ay 1B); yalnız kendi dersleri; bloğa tıkla: ders sayfası. Üstte: "Saatlerinizi yönetim planlar. Değişiklik için akademiyle görüşün."
- **Mobil (Bugün, açılış).** Üstte sıradaki ders + tam genişlik "Derse gir". Altında satırlar; her satırda tek düğme (Derse gir / Yoklama / ✓ Tamamlandı). Eksik yoklama sayfa başında amber satır: "1 dersin yoklaması eksik."
- **Mobil (Program).** Gün şeridi + ajanda, `Segment` Gün/Hafta; Hafta ardışık ajanda. `Fab` yok. Alt gezinme: Bugün, Program, Menü.

## 10. Yoklama
- **Amaç:** Katılımı hızlı ve hatasız girip dersi kapatmak. Hak randevuda kullanılmıştır; "Katılmadı" hakkı geri vermez. **Korunur:** öğrenci başına 3 durum, "Hepsi katıldı" (yalnız işaretsizleri doldurur), tümü girilmeden tamamlanamaz, onay özeti, "Dersi yapamadım" + gerekçe. **Değişir:** eksik uyarısı eksik satıra kaydırma; "Yapamadım" alt çubuktan çıkar; boş başlar.
- **Kayıt (L-13):** İşaretler cihazda taslaktır (yalnız `randevuId → durum`, ad yok; çıkışta silinir). Sunucuya "Dersi tamamla" ile tek idempotent istek gider. Ağ yoksa işaretleme sürer, tamamla kapanır.
- **Ortak kurallar:** Ders başlamadan: "Yoklama ders başlayınca açılır." Sayaç "5/8 girildi". Tamamla düğmesi pasif olmaz: eksikte ilk eksik satıra kayar, satırlar amber, `KATILIM_EKSIK` metni. Tümü girilince özet: "Katıldı 5 · Geç katıldı 1 · Katılmadı 2. **Ali K. ve Ece A.'nın ders hakkı geri verilmez.** Dersi tamamlayınca değiştiremezsiniz." + "Dersi tamamla". Kayıt hatası: "Kaydedilemedi. Girdikleriniz bu cihazda duruyor, tekrar deneyin." Tamamlanınca salt okunur, "✓ Tamamlandı". Süre geçtiyse: "Yoklama süresi doldu. Akademiyle görüşün." (bölüm 17). Boş liste: "Bu derste kayıtlı öğrenci yok." + "Dersi tamamla". Düğme grubu `radiogroup`, ok tuşlarıyla.
- **Web.** İki sütun. Sol: satır = ad + 3 düğmeli grup; üstte sayaç + "Hepsi katıldı". Sağ yapışkan: ders özeti, "Derse gir", ana "Dersi tamamla", en altta metin "Dersi yapamadım".
- **Mobil.** Kısa başlık, "Derse gir" metin bağlantı. Sayaç + tam genişlik ikincil "Hepsi katıldı". Her öğrenci: ad, altında 3 eşit düğme (min 52 px, ✓ Katıldı, ◔ Geç katıldı, ✕ Katılmadı; 320 px'te tek satır). `SabitAltCubuk`: "Dersi tamamla" + "3 kaldı". "Ders bilgisi" katlı. "Dersi yapamadım" sayfa sonunda metin düğme.
- **Dersi yapamadım (karar 22; web `Pencere`, mobil `AltSayfa`):** "Öğrencilerin hakkı korunur, telafi hemen tanımlanır. Yönetime bildirilir. Bu bildirim geri alınamaz." + gerekçe ("Kişi bilgisi yazmayın.") + "Yapılamadı olarak bildir". Cihazda işaret varsa üstte: "Bu ders için katılım işaretlediniz. Ders yapıldıysa dersi tamamlayın." Sunucu `KATILIM_VAR` dönebilir.

## 11. Öğrenciler (asgari: pilotta yönetim kaydı açar)
- **Amaç:** Yönetim öğrenciyi açar ve bulur. Kayıt randevu veya ödeme demek değildir. **Korunur:** doğum tarihi, 18 altı veli zorunlu, 13 altı girişsiz profil, KVKK onayı, adına randevu. **Değişir:** özet + randevular + salt okunur hak; paket/ödeme sekmeleri Faz 2. Yetki: Destek düzenler, Finans ve Planlama salt okur. Doğum tarihi yalnız `ogrenci.tam`; diğerleri yaş sınıfı görür, Destek formda yalnız yazar.
- **Web.** Tablo 4 sütun: Ad, Yaş sınıfı, Yaklaşan ders, Durum (telefon listede yok, karar 30) + arama + `YanPanel`. "Öğrenci ekle" → panelde tek form: Ad, Soyad, Doğum tarihi; yaş sınıfı formda `yasSinifi()` ile, kayıtta sunucuda (L-18):
- **18+:** e-posta ve telefon zorunlu; veli yok.
- **13-17:** e-posta zorunlu (karar 19); telefon isteğe bağlı: "Kendi numarası yoksa boş bırakın. Giriş kodu birincil veliye gider."; veli zorunlu.
- **13 altı:** e-posta ve telefon alanı yok: "Bu öğrencinin kendi girişi olmaz; işlemlerini yönetim yapar."; veli zorunlu.
- **Veli bölümü (G-26):** Telefonu tam yazıp arayın. Varsa maskeli ad + teyit: "A*** K. bu numarayla kayıtlı. Bu kişi mi?" Yoksa ad, soyad, ilişki (e-posta isteğe bağlı). Velinin daveti üretilmez. İkinci veli ayrıntıdan, gerekçeyle; en fazla 2.
- **Veli numarası:** kayıt özetinde, öğrenci ayrıntısında, davette, giriş ve kod ekranlarında maskeli bile görünmez (karar 19); ayrıntıda yalnız ad + ilişki. Kod ekranı: "Kod kayıtlı numaraya gönderildi." Karar 28 yüzeyleri bölüm 20 ve 15.
- Altta KVKK onay kutusu, "Öğrenciyi kaydet". Başarı (13+): davet bağlantısı bir kez, "Kopyala"; "Öğrenci kaydedildi. Randevu ve paket ayrı yapılır." + "Randevu oluştur". 13 altında davet yok.
- **Mobil.** Arama öne; satır: ad, yaş sınıfı, durum. `Fab` "Öğrenci ekle" → `AdimKabugu` 2 adım (G-25): 1 **Kişi** → 2 **Veli ve hesap** (yaşa göre alanlar, KVKK, özet, "Öğrenciyi kaydet"). Başarı: bağlantıyı "Paylaş", "Randevu oluştur". Ayrıntı tam ekran, tek kaydırma: profil, randevular, veli; altta "Randevu oluştur".
- **Metinler:** Boş: "Henüz öğrenci yok. İlk kaydı açın." + "Öğrenci ekle". Yinelenen: "Bu telefonla kayıtlı bir hesap var." / "Bu e-postayla kayıtlı bir hesap var." Aynı ad + doğum tarihi: "Aynı ad ve doğum tarihiyle bir kayıt var." Veli eksik: "18 yaş altı öğrenci için veli bilgisi zorunlu." Arama: "'Ece' ile eşleşen öğrenci yok."

## 12. Görsel ve deneyim soruları: KARARLAŞTIRILDI
Soru listesi kapandı (karar 31, L-20), yeniden sorulmaz: 1 takvimde renk durumu anlatır · 2 telefonda Hafta dikeyde ajanda, yatay ızgara 1B · 3 öğretmende tek "Bugün" · 4 her rolde "siz" · 5 uygun olmayan saate uyarı + "Yine de planla", çakışma her zaman engel · 6 webde ders oluşturma tek ekran, mobil 3 adım · 7 Pzt-Cmt, Pazar'da ders varsa sütun açılır · 8 tablet için ayrı düzen yok.

## 13. Uzmanlara açık noktalar: KARARLAŞTIRILDI
L1 hak Faz 1'de, tek dal (karar 18) · L2 öğretmen ve kurs yazma: Süper, Yönetici, Planlama (karar 26) · L3 istisna tek kişi + şifre + gerekçe (karar 21) · L4 yönetim yoklaması bölüm 17 (L-13, G-21) · L5 Destek doğum tarihini formda yazar, sonra görmez; düzeltme yalnız `ogrenci.tam` (L-12) · L6 yerleşim genel CSS, yoklama cihazda taslak + tek istek (L-19, L-13) · L7 tek hata kataloğu, bölüm 0 (L-22) · L8 min eksikte "Min 5, 3 kayıt", otomatik iptal metni yok (G-10).
- **Lidere açık çelişki ve boşluklar (karar verilmedi, ekran en dar okumayla yazıldı):**
- **A1 Veli numarası:** "Hiçbir yerde gösterilmez" (karar 19, QA K-2/5) ile karar 28 (Destek açık, Finans maskeli) ve karar 20 (18 altında aranacak kişi veli) çakışır. Belge: kod akışı, öğrenci formu ve öğrenci ayrıntısında hiç yok; Veliler ve Etkilenenler'de karar 28 kadar. Teyit gerekir.
- **A2 Yapamadım:** Karar 22 "katılım girilmiş derste reddedilir"; L-13 ile katılım sunucuya yalnız tamamlamada gider, yani red çoğunlukla çalışmaz. Ekran cihaz taslağı için uyarı verir, engellemez.
- **A3 "Arandı" kaydı:** `02` veri modelinde ve backend uç listesinde yok; karar 20 için tablo ve uç gerekir.
- **A4 Plan itirazı + bağlantı:** QA önerisi (bağlantı alındıysa telafi yerine iş listesi) kararda yok, `02`'de okuma zamanı yok. Bölüm 16 iki metni de hazırlar.
- **A5 13 altı plan itirazı:** Uç yalnız `/ben`; yönetimin adına vazgeçme yolu yok.
- **A6 Veli iletişim düzeltme yetkisi (B-6)** ve QA K-2/1'deki "davet üreten kişi aynı öğrencide kod hedefini değiştiremez" kısmı karar 19'da kapanmadı.
- **A7 Süre dolunca düğme:** QA testi panel açıkken düğmenin kalkmasını ister, L-18 istemci saat hesaplamaz der. Olası yol: `sunucuSaati` farkıyla `iptalSonu` karşılaştırması; frontend + QA netleştirir.
- **A8 Telafi dersi istisnası:** `01/5` "süre dışı iptal edilemez" ile karar 21 arasında kapsam belirsiz; ekran `eylemler[]`e uyar.
- **A9 Kalem kapsamı:** QA K-9/4 (2 saatten az kala kırmızı kalem) karar 20 metninde yok, bölüm 14'te yalnız ton olarak var. QA K-4 aylık istisna sayacı karar 21'de yok, eklenmedi.
- **A10 `01` eski metinleri (sahibi düzeltir):** G-03 "gerekçeyle geçilir", sürükleme; G-05 "düğme kapalı"; G-06 "satır başı anahtar"; G-08 "hafta yatay kaydırma"; G-16 `takvim.goruntule` (karar 24: Finans görmez), `https://` (karar 24: Zoom/Meet); G-18 "her seçim saklanır"; G-25 e-posta; bölüm 1 "hakkın yok, görüş".

## 14. G-22 Genel Bakış iş listesi
- **Amaç:** Personelin bugün elle kapatacağı işi tek yerde görmek. Sorgudur, worker ve bildirim yok. Sayaç kutusu yok. Yetkisiz kalem görünmez; görüp eylem yetkisi olmayan salt okur.

| Sıra, kalem | Metin | Eylem | Görür (eylem) |
|---|---|---|---|
| 1 Aranacaklar | "Fizik · Salı 14:00 iptal edildi. 4 kişi aranmadı." (2 saatten az kaldıysa sorun tonu) | "Etkilenenler" | Süper, Yönetici, Destek; Planlama salt okur |
| 2 Kaçırılan plan değişikliği | "Ece A. saati değişen dersi kaçırdı." (karar 20) | "İncele" (bölüm 18) | `randevu.goruntule` (eylem `randevu.istisna`) |
| 3 Yoklaması eksik | "Fizik · Pazartesi 16:00, yoklama girilmedi." | "Yoklamayı gir" | `takvim.goruntule` (eylem `yoklama.duzenle`) |
| 4 Yapılamadı | "Ayşe H. dersi yapamadı. Son 30 günde 3 bildirim." (karar 22) | "Dersi aç" | `takvim.goruntule` |
| 5 Min altı | "Matematik · Cuma 16:00. Min 5, 3 kayıt." | "Dersi aç" | `takvim.goruntule` |
| 6 Hesap | "Can B. 18 yaşına giriyor, kendi numarası gerekli." · "Ece A. 13 yaşına girdi, hesap açılabilir." · "Mert S. için giriş kodu gönderilemiyor." | "Kaydı aç" | `ogrenci.duzenle` |

Boş: "Bekleyen iş yok." Kalem işi bitince kendiliğinden düşer; elle kapatma yok.
- **Web.** `/genel`, tek sütun liste, kalem türüne göre başlıklı grup; satır: tür simgesi, metin, sağda tek metin eylem. Satıra tıklamak eylemle aynı.
- **Mobil.** Açılış ekranı. İş kuyruğu kartları, sıra aynı; kartta metin + tam genişlik tek eylem. Aynı türden çok kart varsa ilk 3 + "Tümü (7)". `Fab` yok.

## 15. Etkilenenler (G-11 ve G-07 sonrası, karar 20)
- **Amaç:** Otomatik bildirim yok; iptal veya saat değişikliğini elle aramak ve kim arandı izlemek. Kalıcı iş kalemidir, tek seferlik ekran değil.
- **Ortak:** Üstte "Fizik · Salı 14:00 iptal edildi" + "4/12 arandı". Satır: öğrenci adı; aranacak kişi (18+: öğrenci; 18 altı: birincil veli, ad + ilişki); durum "Arandı · Selin K., 14:20". Aranmayanlar üstte. Tümü işaretlenince iş listesinden düşer.
- **`NumaraGoster` (karar 28, 30):** Numara varsayılan kapalı; açma ayrı istektir, görüntüleme denetime yazılır, değer yazılmaz.
- **Süper, Yönetici, Destek:** numara ve "Arandı". **Planlama:** ad ve durum görür, numara ve "Arandı" yok; üstte "Numaraları Destek görür." **Finans, öğretmen:** ekran yok.
- "Arandı" hak veya para üretmez; yanlış işaret aynı satırda "Kaldır" ile düzelir, ikisi de denetimde.
- **Web.** `/dersler/:id/etkilenenler`, tablo 4 sütun: Öğrenci, Aranacak kişi, Numara ("Numarayı göster"), Durum ("Arandı" düğmesi). Ders paneli ve iş listesinden açılır.
- **Mobil.** Tam ekran satır listesi. Satır: öğrenci, aranacak kişi; altında tam genişlik "Ara" (numarayı açar, görüntüleme yazılır, telefon uygulamasına geçer). Dönüşte aynı satırda "Arandı". Sabit alt çubukta sayaç.

## 16. Plan itirazı (G-07, `01` bölüm 5, karar 20)
- **Amaç:** Saati veya öğretmeni değişen dersten öğrenci, iptal süresi geçmiş olsa da vazgeçip telafi alır. `eylemler[]` içinde varsa görünür, ders başlayınca kalkar. Para iadesi izi yok.
- **Ortak metin:** Rozet "Planlama değişti" Randevularım açılışında satırda ve üstte: "1 dersinizin planı değişti." Ayrıntı: "Saat değişti: Salı 14:00 → Perşembe 16:00" / "Öğretmen değişti: Ayşe H. → Murat K." Eylem metin düğme "Bu değişiklik bana uymuyor". Özet: "Bu dersten ayrılırsınız. Yerine telafi hakkı tanımlanır, son kullanım 12 Ocak." + ana "Dersten ayrıl" + metin "Derste kalıyorum". Başarı: "Dersten ayrıldınız. Telafi hakkınız tanımlandı." + "Ders bul". (A4 kabul edilirse ikinci sonuç: "Talebiniz akademiye iletildi. Sizi arayacaklar.")
- **Web.** Randevularım yan panelinde, rozet altında kutusuz uyarı satırı; özet aynı panelde ikinci görünüm.
- **Mobil.** Alt sayfa, üstte önce/sonra; adım 2 özet, tam genişlik "Dersten ayrıl". Liste satırında rozet.

## 17. G-21 Yönetim yoklaması ve düzeltme
- **Amaç:** Süresi geçen yoklamayı girmek, tamamlanmışı düzeltmek. Yetki `yoklama.duzenle` (Süper, Yönetici, Planlama). Kendi kaydı veya velisi olduğu öğrenci hariç. Süre geçen ders "Tamamlandı" sayılmaz [KARAR]; iş listesinde kalır.
- **Eksik yoklama:** Aynı `YoklamaDugmeleri`, aynı sayaç; farkı üstte zorunlu gerekçe ("Yoklama neden geç giriliyor? Kişi bilgisi yazmayın.") ve yazma tek istek: "Dersi tamamla".
- **Düzeltme:** Tamamlanmış derste satır "Düzelt" → yeni durum + gerekçe + "Düzeltmeyi kaydet". Tek satır tek istek (`surum` > 1). Uyarı: "Bu düzeltme hakkı değiştirmez. Hak için istisna gerekir." `randevu.istisna` yetkilisine bağlantı "İstisna ver" (bölüm 18). Satırda "Düzeltildi · Selin K." Öğretmen düzeltilmiş hâli salt okur.
- **Web.** Ders ayrıntısı `/dersler/:id/yoklama`; tablo ad + durum + "Düzelt"; satır içi açılır, gerekçe aynı satırda.
- **Mobil.** Öğretmen yoklama ekranı düzeni; "Düzelt" → `AltSayfa`: 3 büyük düğme, gerekçe, tam genişlik "Düzeltmeyi kaydet".

## 18. G-15 İstisna (karar 21)
- **Amaç:** Süre dışı iptal ya da "Katılmadı" için istisna hak iadesi. Yetki `randevu.istisna`: Süper, Yönetici. Kendi kaydı veya velisi olduğu öğrenci için eylem görünmez, sunucu da reddeder. Hak düzeltme değildir (Faz 2).
- **Akış, üç parça:** 1) `OnayOzeti`: öğrenci, ders, hak "6 → 7"; 2) gerekçe zorunlu ("Kişi bilgisi yazmayın."); 3) `GuvenlikOnayi` şifre. **Metin:** "İptal süresi geçti. Bu iptal istisnadır." / "Öğrenci derse katılmadı. Bu iade istisnadır." + "Hak istisna olarak işaretlenir. Para iadesi ön izlemesinde adınızla görünür; denetim kaydına yazılır." Düğme: "İstisna ile iptal et" / "İstisna ile hakkı geri ver". Başarı: "İstisna kaydedildi, ders hakkı geri verildi."
- **Web.** Randevu `YanPanel`inde metin düğme; `Pencere` tek ekran: özet, gerekçe; ana düğme `GuvenlikOnayi`nı açar. Öğrenci ayrıntısı ve iş listesi aynı pencereyi açar.
- **Mobil.** Ayrıntı `AltSayfa`da metin düğme; ikinci adım özet + gerekçe, üçüncü adım şifre; altta tek ana eylem.

## 19. G-16 Öğretmenin bağlantısı (karar 24)
- **Amaç:** Öğretmen sabit odasını girer; derse özel bağlantı yönetimden gelir ve önceliklidir. Yalnız Zoom/Meet alan adı. Cihazda saklanmaz. Değişiklik denetime yazılır, değer yazılmaz. Personel görüntülemesi denetime yazılır (Süper, Yönetici, Planlama, Destek; Finans'ta eylem yok).
- **Metinler:** Alan "Ders odası bağlantısı". Yardım: "Gelecek derslerinizde geçerli olur. Zoom veya Meet'te bekleme odasını açık tutun." [DOĞRULA] Hata: "Yalnız Zoom veya Meet bağlantısı girilebilir." Derse özel varsa: "Bu ders için özel bağlantı tanımlı." (salt okunur). Odası yoksa Bugün'de uyarı: "Ders odanız eklenmemiş." + "Ders odası ekle". Başarı: "Ders odanız kaydedildi."
- **Web.** Sol menü Profil → "Ders odası" bölümü, tek alan + "Kaydet". Yönetim: öğretmen Bilgiler sekmesi; ders panelinde "Bağlantıyı göster".
- **Mobil.** Menü → "Ders odası" `AltSayfa`, yapıştırmaya uygun tek alan, tam genişlik "Kaydet". "Derse gir" dış uygulamayı açar.

## 20. G-23 Telafi görünümü ve Veliler
### 20.1 Telafi (L-7)
- **Amaç:** Akademi kaynaklı telafiyi görmek, kullanmak. Randevu durumu "Telafi bekliyor" kalır; alt satır sunucudaki `telafi {durum, bitisAt}`ten:
- `bekliyor`: "Telafi hakkınız var, son kullanım 12 Ocak." + "Ders bul" (Branş ve Tür dolu açılır; öğretmen serbest).
- `kullanildi`: "Telafi kullanıldı."
- `suresi_doldu`: "Telafi süresi doldu."
Telafi dersi için hak satırı bölüm 7; özet ek: "Telafi dersi süre geçtikten sonra iptal edilemez, katılmazsanız hakkınız geri verilmez."
- **Web.** Randevularım Yaklaşan üstünde tek satır "Telafi hakkınız var (1)"; ayrıntı yan panelde; `Telafi bekliyor` satırı Geçmiş'te. Yönetim: Randevular paneli ve öğrenci ayrıntısında aynı alt satır, "Ders bul" yerine "Randevu oluştur".
- **Mobil.** Ajanda başında tek satır, dokun: `AltSayfa` + tam genişlik "Ders bul". Ana sayfa kalabalık kartı yok.

### 20.2 Veliler (karar 16, 28; `veliKaydiniFiltrele`)
- **Amaç:** Veliyi bulmak, öğrenciye geçmek. Ayrı veli detayı ve ekleme yok; veli öğrenci formundan bağlanır. Menü: Süper, Yönetici, Destek, Finans. Hiçbir rol burada doğum tarihi görmez.
- **Süper, Yönetici, Destek:** ad veya tam telefonla arar; numara `NumaraGoster` ile açılır (karar 30).
- **Finans:** yalnız adla arar (telefon araması maskeyi aşar); numara ve e-posta maskeli "+90 5** *** ** 12", açma yok.
- **Web.** Arama + tablo 3 sütun: Veli, Öğrenciler (ad çipi, tıkla öğrenciye geç), İletişim. Boş: "Veli kaydı yok. Veliler öğrenci kaydında eklenir." Aramada: "'Ayşe' ile eşleşen veli yok."
- **Mobil.** Arama öne; satır: ad, öğrenci adları. Dokun: `AltSayfa`: öğrenciler, iletişim, yetkiliye "Ara". `Fab` yok.

## 21. B-43 İletişim düzeltme (G-02, G-27; L-11, L-12)
- **Amaç:** Telefon veya e-postayı güvenli düzeltmek. Giriş kimliğine dokunur, kod hedefini değiştirebilir. **Yetki:** öğrenci hesabı `ogrenci.duzenle`; öğretmen `ogretmen.duzenle`; hedefte öğretmen dışı personel rolü varsa yalnız `personel.duzenle`, diğerlerine eylem görünmez. Veli iletişimi için bkz. A6.
- **Akış:** "İletişimi düzelt" → yeni telefon/e-posta (mevcut değer gösterilmez) → özet → `GuvenlikOnayi`. Metin: "Bu hesabın açık oturumları kapanır, bekleyen kodlar geçersiz olur. Denetim kaydına yazılır." Düğme "İletişimi güncelle". Başarı: "İletişim güncellendi. Kişi yeniden giriş yapmalı." Hata: bölüm 11 yinelenen metinleri. 13-17'de telefon silinirse: "Giriş kodu birincil veliye gider."
- **Doğum tarihi (L-12):** Yalnız `ogrenci.tam`, aynı akış + zorunlu gerekçe. Yaş sınıfı değişirse özette: "Yaş sınıfı 18+ → 13-17 olur; veli gerekir."
- **Web.** Kişi ayrıntısı `YanPanel`inde metin düğme; panel içinde form. **Mobil.** Ayrıntıda metin düğme; `AltSayfa` form, tam genişlik "İletişimi güncelle", sonra şifre adımı.

## 22. G-numarası → ekran tablosu
1A satırlarının tamamında web ve mobil yeri doludur. Boş satır yok. 1B: G-03, G-09 (ve bölüm 1'deki takvim eklentileri).

| G | Ekran (bölüm) | Web yeri | Mobil yeri | Dilim |
|---|---|---|---|---|
| G-01 | Kurslar ve Branşlar (4) | İki sütun, yan form | Branş listesi → kurs sayfası, `Fab`, alt sayfa | 1A |
| G-02 | Öğretmenler (5, 21) | Tablo + detay sayfası, davet "Kopyala" | Liste + tam ekran detay, `Fab`, "Paylaş" | 1A |
| G-03 | Öğretmen Uygunluk (5) | Detay "Uygunluk" sekmesi, 7 gün satırı | Gün satırı + alt sayfa | 1B |
| G-04 | Ders sihirbazı (2) | Takvim/Dersler "Yeni ders", tek ekran `Pencere` | `Fab` → 3 adım tam ekran | 1A |
| G-05 | Çakışma kartı (2, 6, 7) | Sihirbaz sağ Kontrol sütunu; Randevu penceresi; Ders Bul paneli | Sihirbaz adım 2; randevu adımı; alt sayfa | 1A |
| G-06 | Sihirbaz seri (2) | Tekrar alanı + Kontrol sütununda tarih listesi | Adım 2 tekrar, kartta tarih listesi, "Çakışanları atla" | 1A oluşturma |
| G-07 | Ders ayrıntısı düzenle (3), Etkilenenler (15), itiraz (16) | `YanPanel` önce/sonra | `AltSayfa` önce/sonra | 1A |
| G-08 | Takvim Hafta + Gün (1) | `/takvim` ızgara, `FiltreSatiri` | Gün şeridi + Gün, ardışık Hafta, filtre sayfası | 1A |
| G-09 | Takvim Ay (1) | Segment "Ay", gün başına sayı | Segment "Ay", sayılı ay özeti | 1B |
| G-10 | `Doluluk` (1, 3), iş listesi (14) | Tablo sütunu, panel, `/genel` kalemi | Ajanda satırı, Genel Bakış kartı | 1A |
| G-11 | Ders iptali (3), Etkilenenler (15) | `YanPanel` `OnayOzeti` → `/dersler/:id/etkilenenler` | `AltSayfa` adım 2 → tam ekran liste, "Ara" | 1A |
| G-12 | Ders Bul (7) | `/ders-bul` iki sütun, panelde onay | Ajanda, "+", `AltSayfa` onay | 1A |
| G-13 | Randevular oluştur (6) | "Randevu oluştur" `Pencere` | `Fab` → 3 adım | 1A |
| G-14 | Randevularım iptal (8); yönetim Randevular (6) | Yan panel "Hakkımı geri ver" | Alt sayfa adım 2 | 1A |
| G-15 | İstisna (18) | Randevu paneli → `Pencere` + şifre | `AltSayfa` 3 adım | 1A |
| G-16 | Ders odası ve bağlantı (19, 8, 3) | Profil "Ders odası"; "Derse katıl"; "Bağlantıyı göster" | Menü "Ders odası"; tam genişlik "Derse katıl" | 1A |
| G-17 | Öğretmen Bugün + Program (9) | `/bugun` iki sütun, `/program` ızgara | Bugün açılış, Program ajanda | 1A |
| G-18 | Yoklama (10) | İki sütun, satırda 3 düğme | 3 büyük düğme, `SabitAltCubuk` | 1A |
| G-19 | Yoklama tamamla (10) | Sağ sütun özet + "Dersi tamamla" | Alt çubuk → özet, "Dersi tamamla" | 1A |
| G-20 | Dersi yapamadım (10) | Sağ sütun metin düğme → `Pencere` | Sayfa sonu metin düğme → `AltSayfa` | 1A |
| G-21 | Yönetim yoklaması (17) | `/dersler/:id/yoklama`, satır içi "Düzelt" | Yoklama düzeni, gerekçe `AltSayfa` | 1A |
| G-22 | Genel Bakış iş listesi (14) | `/genel` tek sütun liste | Açılış, iş kartları | 1A |
| G-23 | Randevularım + telafi (8, 20.1) | Tablo + panel, telafi satırı; yönetim paneli | Ajanda + alt sayfa, telafi satırı | 1A |
| G-24 | Öğrenciler (11), Veliler (20.2) | Tablo + `YanPanel`; Veliler tablosu | Liste + tam ekran; Veliler listesi + alt sayfa | 1A |
| G-25 | Öğrenci ekle (11) | `YanPanel` tek form | `Fab` → 2 adım tam ekran | 1A |
| G-26 | Veli bağlama (11) | Form içi arama, ayrıntıdan ikinci veli | Adım 2 arama, sonuç alt sayfası | 1A |
| G-27 | Davet ve iletişim (11, 21) | Ayrıntı "Davet oluştur", "Kopyala"; "İletişimi düzelt" | Alt sayfa "Paylaş"; "İletişimi düzelt" | 1A |
