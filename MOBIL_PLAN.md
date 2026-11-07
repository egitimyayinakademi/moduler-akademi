# Akademi Mobil (iOS ve Android) Planı

Durum: Planlama ve prototip. Kodlama sonra.
Son güncelleme: 2026-11-05 (v5 kararlarına göre: tek yığın Vite SPA + ayrı API, hak iadesi, yeniden doğrulama sözleşmesi, kapanan açık kararlar)
İlgili belgeler: `PLAN.md` (genel plan), Master Plan V3 (iş akışları), `tasarim/prototip-v3/` (tıklanabilir prototip), `tasarim/prototip-v3/mobil.html` (web + telefon yan yana önizleme)

## 0. Çift tasarım kuralı [KARAR, 2026-11-05]
Bundan sonraki **her özellik web ve mobil için ayrı tasarlanır.** Mobil, web'in sıkıştırılmış hâli değil: aynı işi yapar (işlev eşitliği) ama mobil kullanıma göre **kendi düzeniyle** yeniden tasarlanır.

| | Web | Mobil |
|---|---|---|
| Düzen | Geniş, çok sütun, tablo, yan menü | Tek sütun, ajanda/kart, alt gezinme (simgeli) |
| Ana eylem | Üstte düğme | Başparmak erişiminde: alt sayfa, sabit düğme (FAB), tam genişlik düğme |
| Gezinme | Sol menü + arama | Alt gezinme 4 sekme + Menü, üstte kısa başlık, arama simgesi |
| Takvim | Hafta ızgarası | Gün şeridi + gün ajandası |
| Filtre | Satır içi seçiciler | "Filtre" düğmesi + alt sayfa, seçili filtre çipleri |
| Onay işleri | Tablo + panel | **İş kuyruğu:** kart başına büyük onayla/incele düğmeleri |
| Liste | Tablo | Günlere/gruplara ayrılmış kompakt satırlar, kaydırmasız |
Her yeni özellik için kabul ölçütü ikidir: web ekranı ve mobil ekranı ayrı ayrı tasarlanıp test edilir.

**Prototipte uygulanan ilk tur (v3.4):** simgeli alt gezinme (her rolde 4 sekme + Menü, yetkiye göre), avatar düğmesi; **öğrenci:** Ana (sıradaki ders kahramanı, tam genişlik "Derse Katıl", kaydırmalı sayılar, "Ders bul" FAB) ve Ders Bul (gün başlıklı ajanda, tek dokunuşlu "+", filtre alt sayfası, filtre çipleri, dolu dersler katlanmış); **yönetim:** Genel (iş kuyruğu: büyük Onayla/İncele/Reddet düğmeleri, sayaç hapları, FAB), Takvim (gün şeridi + gün ajandası, Gün/Hafta/Ay, filtre alt sayfası, FAB), Finans bekleyen ödemelerde hızlı onay. **Öğretmen** programı da aynı ajanda tasarımını kullanır. **2. ve 3. tur (v3.5): kalan tüm ekranlar mobil için ayrı tasarlandı.** *Öğrenci:* Randevularım (satır + alt sayfa, iptal süresi açıklamalı), Haklarım (hak kahramanı, paket ilerlemesi, kaydırmalı satın alma), Ödemelerim, Geçmiş, Bildirimler, Profil. *Veli:* çocuk seçici, Genel Bakış ("Dikkat" kartları, büyük "Ödeme yap"), Öğrencilerim, Program (13 yaş altı için ders bul), Katılım, Haklar, Ödemeler, İzinler. *Öğretmen:* Ana, Bugün (kart başına "Derse gir" ve "Yoklama"), **Yoklama** (öğrenci başına büyük 3 düğme, "Hepsi katıldı", altta sabit "Dersi tamamla"), Geçmiş, Profil. *Yönetim:* Dersler, Randevular, Öğrenciler (liste + 8 sekmeli detay), Öğretmenler (liste + 6 sekmeli detay), Veliler, Kurslar, Paketler, Finans (7 alt sayfa), Destek, Bildirimler, Raporlar, Personel (yetki matrisi rol bazlı katlanır liste), Ayarlar. **Toplu işlem:** listelerde "Seç" modu + altta sabit işlem çubuğu. Sihirbazlar tam ekran, sabit alt düğmeli. Tüm alt sayfalar (sheet) tutamaçlı. Mobil kabul taraması: 123 ekran durumu, taşma ve hata yok.

**Koyu tema (v3.6):** Web ve mobilde var. Otomatik / Açık / Koyu seçimi; mobilde avatar düğmesi alt sayfa açar. `mobil.html` üzerinden iki pencereye birden uygulanabilir.

## 1. Temel ilke: tek ürün, iki istemci
Mobil uygulama ayrı bir ürün değil, web ile **aynı ürünün** telefondaki hâlidir.

- **Eksiksiz eşitlik:** Web'de yapılabilen her iş mobilde de yapılabilir. Yönetim dahil (planlama, finans, raporlar, yetkiler). Bir özellik eklendiğinde ikisinde birden çıkar.
- **Aynı veri ve kurallar:** Tek sunucu, tek veritabanı. Web'de onaylanan ödeme telefonda anında görünür ve tersi. Aynı yetki, aynı menü gizleme, aynı iş kuralı.
- **Tasarım farkı sadece kullanım biçiminde:** Ekran boyutuna ve dokunmaya uyum, ek olarak telefona özgü kolaylıklar (bildirim, kamera, parmak izi). İşlevden kırpma yok.

## 2. Teknik yaklaşım ve öneri [MEVCUT KARAR: Seçenek A onaylandı, 2026-11-05]
Karar: Tek arayüz kodu (duyarlı web + PWA + Capacitor ile mağaza paketi). Ayrı native arayüz yazılmayacak.
"Her şey eksiksiz ve web ile birlikte çalışsın" şartı önceki Expo önerimi değiştiriyor.

| Seçenek | Eşitlik | Emek | Telefon hissi | Not |
|---|---|---|---|---|
| **A. Tek arayüz kodu: duyarlı web + kurulabilir uygulama (PWA) + mağaza paketi (Capacitor)** | Çok yüksek, aynı ekranlar | En az | İyi (bildirim, parmak izi, kamera eklentilerle) | **Öneri** |
| B. Ayrı yerel arayüz (Expo / React Native) | Her ekran iki kez yazılır, zamanla ayrışma riski | Yaklaşık 2 kat | En iyi | Yönetim dahil tüm ekranları tekrar yazmak gerekir |
| C. Sadece PWA | Yüksek | En az | Orta | iOS'ta mağazada yok, push sınırlı (ana ekrana eklenmeli) |

**Öneri A:** Web'de zaten telefon uyumlu arayüzü kuruyoruz (prototip bunu kanıtlıyor). Aynı kodu önce PWA olarak, sonra Capacitor ile App Store ve Google Play paketine sararız. Bildirim, parmak izi, kamera, takvim ve derin bağlantı gibi telefon özelliklerini eklentilerle ekleriz. Böylece eşitlik tasarım gereği garanti olur.
**Ne zaman B:** Native hissi (özel animasyon, çok yoğun çevrimdışı kullanım) ürünün farkı olursa. Şu an böyle bir ihtiyaç görünmüyor.
**Risk (App Store):** Yalnızca web sitesini saran uygulamalar reddedilebilir. Bunu gerçek native özelliklerle (push, biometrik giriş, kamera, takvim, derin bağlantı, çevrimdışı önbellek) aşarız.

## 3. Eşitlik matrisi: web özelliği → mobil uyarlaması
Hiçbir satır "mobilde yok" değildir.

| Alan | Web | Mobil uyarlaması |
|---|---|---|
| Gezinme | Sol menü + üst bar | Öğrenci/veli/öğretmen: alt gezinme (4 sekme + Menü). Yönetim: açılır menü, arama simgesi |
| Tablolar | Sütunlu tablo | Satır = kart (etiket/değer), işlem düğmeleri kartın altında |
| Takvim | Hafta ızgarası | Telefonda varsayılan **Gün**, **Hafta** dikeyde ardışık ajanda (yatay ızgara Faz 1B, karar 31), **Ay** noktalı özet (1B); güne dokununca gün listesi |
| Boş saate tıkla | Tıkla ile ders oluştur | Boş saate uzun bas / "+" düğmesi |
| Sihirbazlar (ders, kayıt, satış) | Pencere | Tam ekran adımlar, ilerleme çubuğu, taslak otomatik saklanır |
| Pencereler (modal) | Ortada kutu | Alttan açılan sayfa (bottom sheet), güvenli alan payı |
| Toplu işlem | Satır kutuları + üst çubuk | Seçim modu (uzun bas), altta işlem çubuğu |
| Genel arama (Ctrl+K) | Palet | Üstte arama simgesi, tam ekran arama |
| Hover / sağ tık | İpuçları | Uzun basma menüsü, görünür düğmeler |
| Onay özeti (kritik işlem) | Pencere | Alt sayfa, aynı içerik; ödeme onayı/iade/yetkide tek "Güvenlik onayı": mobilde parmak izi/yüz, web'de şifre veya kod (ortak yeniden doğrulama sözleşmesi); iade ve hak düzeltmede ikinci kişi onayı |
| "Geri al" | Bildirim | Alt bildirim, aynı 6 saniye; yalnız düşük riskli işlemde (para/hak/bildirim üreten işlemde yok, onay özeti vardır) |
| Dekont yükleme | Dosya seç | Kamera ile çek veya galeriden seç |
| Ders linki | Yeni sekme | Zoom/Meet uygulamasını açar |
| Raporlar / CSV | İndir | Paylaş menüsü (Dosyalar, WhatsApp, e-posta) |
| Bildirimler | Bildirim merkezi | Bildirim merkezi + telefona **push** |

## 4. Yalnızca telefonda anlamlı eklemeler (eşitliği bozmaz, üstüne ekler)
- **Push bildirim:** ders hatırlatma, randevu onayı, ödeme sonucu, iptal/telafi, devamsızlık (veliye). Rozet sayısı uygulama simgesinde.
- **WhatsApp'tan uygulamaya derin bağlantı:** Mesajdaki bağlantı uygulama kuruluysa doğrudan ilgili ekranı (ödeme, ders detayı) açar, kurulu değilse web açılır (Universal Links / App Links).
- **Biyometrik giriş:** Parmak izi/yüz tanıma. Hassas işlemlerde (ödeme onayı, iade, yetki, hak düzeltme) yeniden doğrulama; web karşılığı şifre veya kod, ikisi aynı sunucu sözleşmesini kullanır.
- **Kamera:** Havale dekontunu fotoğrafla yükle.
- **Takvime ekle:** Randevu telefonun takvimine düşer, hatırlatıcı kurar.
- **Derse tek dokunuşla katıl:** Ders saatine 15 dk kala belirgin düğme.
- **Çevrimdışı önbellek (salt okunur):** Program, haklar, ders linki internetsiz de görüntülenir. Para ve randevu değiştiren işlemler bağlantı gerektirir (veri bütünlüğü).
- **Paylaş menüsü, titreşim geri bildirimi, uygulama içi güncelleme uyarısı.**

## 5. Web ile birlikte çalışma (eşitleme)
- Tek sunucu kaynak: web ve mobil aynı veriyi okur ve yazar.
- Anlık güncelleme: Bir istemcide yapılan değişiklik diğerine saniyeler içinde yansır. (Prototipte `mobil.html` sayfasında web ve telefon çerçevesi canlı eşitleniyor.)
- Çakışma: İki kişi aynı kaydı değiştirirse son kaydeden uyarı görür ("Bu kayıt az önce değişti, yenile").
- Oturum: Cihaz listesi, uzaktan çıkış, yeniden doğrulama. Web'de çerez oturumu, mobil pakette (Capacitor) belirteç + güvenli depolama. Rol ve yetki sunucuda denetlenir, istemci gizlemesi tek başına güvenlik sayılmaz.
- Arayüz kodu Vite + React SPA, sunucu ayrı Node API'dir (PLAN.md Bölüm 12); Capacitor statik SPA paketini sarar. Her özellik `web/` ve `mobile/` ayrı görünüm klasöründe tasarlanır, ikisi birlikte kayıtlı olmadan derlenmez.
- Sürüm uyumu: Sunucu eski uygulama sürümüne "güncelle" uyarısı verebilir, böylece mağaza onayı beklerken sistem kırılmaz.

## 6. Mobil arayüz kuralları (prototipte uygulandı)
- Dokunma alanı en az 44 px (düğme, sekme, çip, seçim kutusu, alt gezinme).
- Form alanı 16 px yazı: iOS'ta odaklanınca ekranın büyümesini önler.
- Güvenli alanlar: çentik ve alt çubuk payı (`viewport-fit=cover`, safe-area).
- Alt gezinme baş parmak erişiminde, yönetimde menü çekmecesi.
- Sekmeler ve çipler yatay kaydırılır, satır kırılmaz.
- Takvim ay görünümü telefonda nokta özeti, ayrıntı güne dokununca.
- Kurulabilir: manifest, simge ve tema rengi hazır. (Üretimde PNG simgeler ve çevrimdışı önbellek eklenecek.)

## 7. Rol bazlı mobil deneyim (eşit kapsam)
- **Öğrenci:** Ders bul, randevu, hak seçimi, iptal (hak iadesi ana eylem; aktarım ve fark ödeyerek geçiş ikincil; para iadesi ayrı talep; süre dışı iptal reddedilir), paketler, ödeme, ders geçmişi, bildirimler, profil, destek talebi, kayıt sihirbazı.
- **Veli:** Birden fazla çocuk arasında geçiş, program, katılım, paket ve haklar, ödeme, izinler.
- **Öğretmen:** Bugünkü dersler, program, yoklama (hızlı işaretleme), ders içeriği ve notu, "dersi yapamadım".
- **Yönetim (tam):** Genel bakış, takvim ve ders sihirbazı, randevular, öğrenci/öğretmen/veli detayları, paketler, finans (dekont inceleme, onay, iade), destek, bildirimler, raporlar, personel ve yetkiler, ayarlar. Rol yetkisine göre menü gizleme web ile aynı.

## 8. Mağaza yayını
- **Hesaplar:** Apple Developer Program (yıllık ücret), Google Play Console (tek seferlik ücret). Güncel ücretleri başvuru sırasında kontrol et.
- **Ödeme kuralları:** Canlı özel ders gibi gerçek hizmet satışı genelde uygulama içi satın alma kuralının dışında tutulur ve iyzico ile alınabilir. Dijital içerik (video, e-kitap) satılırsa mağaza kuralları ayrıca incelenmeli. İnceleme sırasında doğrulanması gereken bir noktadır.
- **Gizlilik:** KVKK aydınlatma metni, mağaza gizlilik beyanları (toplanan veri etiketleri), hesap silme yolu, 18 yaş altı öğrenci ve veli onayı. Uygulama öğrenci ve velilere yöneliktir, 13 yaş altı çocuklara doğrudan pazarlanmaz; 13 yaş altının kendi girişi yoktur, yalnızca veli hesabı üzerinden kullanılır [KARAR, PLAN.md Bölüm 5]. Yaş sınırları tam doğum tarihinden hesaplanır.
- **İnceleme için:** Demo hesap bilgileri, ekran görüntüleri, açıklama metni, destek bağlantısı.
- **Dağıtım seçeneği:** Herkese açık veya davetli (TestFlight / dahili test). [KARAR BEKLİYOR]

## 9. Aşamalar
1. **M0 (yapıldı):** Telefon uyumlu tıklanabilir prototip, web + telefon canlı eşitleme önizlemesi.
2. **M1 (MVP-A ile birlikte):** Web uygulaması ile birlikte PWA (kurulabilir, çevrimdışı önbellek, push için temel).
3. **M2 (Sürüm 1.1):** Capacitor ile iOS/Android paketleri; push, biyometrik giriş, kamera, takvim, derin bağlantı eklentileri. Mağaza hesapları ve iOS derleme ortamı bu aşamada, her alımda kullanıcı onayıyla alınır.
4. **M3:** Test (aşağıdaki liste), mağaza hazırlığı ve gönderim.
5. **M4:** Geri bildirimle iyileştirme.

## 10. Test listesi (kabul ölçütleri)
- **Eşitlik testi:** Her görev (örn. dekont onayla, ders planla, iade et) hem web'de hem telefonda baştan sona yapılabiliyor mu?
- **Eşitleme testi:** Birinde yapılan değişiklik diğerinde görünüyor mu? Yetkisiz rol işlem yapamıyor mu?
- **Cihaz testi:** iPhone (küçük ve büyük ekran), Android (orta ve düşük donanım), tablet.
- **Kullanılabilirlik:** Dokunma alanı, tek elle kullanım, klavye açıkken form, güvenli alan, karanlık mod (ilk sürümde var, her ekran iki temada test edilir).
- **Erişilebilirlik:** Ekran okuyucu etiketleri, yazı büyütme, kontrast.
- **Bildirim ve derin bağlantı:** WhatsApp bağlantısı → doğru ekran, push → doğru ekran.
- **Performans:** Düşük hızlı bağlantıda ilk açılış ve program ekranı.

## 11. Açık kararlar
- ~~Yaklaşım A onayı~~ (onaylandı).
- Dağıtım: herkese açık mağaza mı, davetli mi?
- Uygulama adı, logo ve simge seti (şu an geçici "Akademi" harf simgesi).
- Push sağlayıcısı ve derin bağlantı için alan adı.
- ~~Karanlık tema~~ (karar: ilk sürümde var, PLAN.md Bölüm 10).
- ~~Çevrimdışı kapsamı~~ (karar: salt okunur önbellek; hassas veri önbelleğe alınmaz, KVKK).
- ~~13 yaş altı kullanıcı politikası~~ (karar: kendi girişi yok, veli hesabı üzerinden).
- Tablet ve yatay telefon (701-1024 px) için ayrı düzen aralığı gerekir mi? (Tasarım turunda UI/UX ile karara bağlanacak.)
