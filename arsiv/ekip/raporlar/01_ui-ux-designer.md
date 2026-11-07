# Tur 1 Raporu: UI/UX Tasarım Uzmanı

Kaynaklar: PLAN.md v4, MOBIL_PLAN.md, `tasarim/prototip-v3/` (ui.js MENUS, mobile*.js, style.css). Kod değiştirilmedi.

## 1. Mevcut prototipin sayfa envanteri
**Giriş:** rol seçimi (demo) + sekmeler "E-posta ve şifre / Telefon ile kod".

| Rol | Menü (web yan menü) | Mobil alt gezinme (4 + Menü) |
|---|---|---|
| Yönetim (14) | Genel; Günlük işler: Takvim, Dersler, Randevular; Kayıt ve yönetim: Öğrenciler, Öğretmenler, Veliler, Kurslar, Paketler, Finans, Destek; İletişim ve raporlar: Bildirimler, Raporlar; Sistem: Personel, Ayarlar | Genel, Takvim, Randevular, Finans (yetkiye göre değişir) |
| Öğretmen (6) | Ana, Program, Bugünkü, Geçmiş, Bildirimler, Profilim | Ana, Bugün, Program, Bildirimler |
| Öğrenci (8) | Ana, Ders Bul, Randevularım, Paketlerim ve Haklarım, Ödemelerim, Geçmiş, Bildirimler, Profilim | Ana, Ders Bul, Randevular, Paketler |
| Veli (8) | Genel Bakış, Öğrencilerim, Program, Katılım, Paket, Ödemeler, Bildirimler, Profil ve İzinler | Ana, Program, Ödemeler, Bildirimler |

Alt ekranlar: öğrenci/öğretmen/veli detayı (8/6 sekme), finans (7 alt sayfa), ders sihirbazı, kayıt ve satış sihirbazı, yoklama, toplu işlem çubuğu, hızlı arama (Ctrl+K), profil menüsü (tema, demo sıfırlama), boş/hata durumları. Mobil kabul taraması 123 ekran durumu.

## 2. UI/UX sorunları (öncelik sırasıyla)
1. **Yönetim menüsü 14 kalem, dört rolün tek menüsü.** Gruplama var ama Finans/Destek/Kurslar/Paketler aynı "Kayıt ve yönetim" kovasında; günlük iş (onay bekleyenler) ile kurulum işi (kurs, paket, ayar) karışık. Yeni kullanıcı "nereden başlarım" sorusunu yaşar.
2. **Yönetimde mobil alt gezinme yetkiye göre kayıyor** (`bottomNav`: yetkisiz sekmeler yerine başkası geliyor). Aynı kişinin sekmeleri rol değişince değişir; öğrenilebilir düzen yok. Rol başına sabit sekme seti gerekir.
3. **Tablo → kart dönüşümü (`labelTables`)** mobilde bazı listeleri hâlâ "sıkışmış web" gibi gösterebilir. MOBIL_PLAN çift tasarım kuralıyla çelişir; her listede satır başına tek ana bilgi + tek durum + tek eylem olmalı.
4. **Prototip içi/geliştirici içeriği ürün ekranında:** Ayarlar > "Ürün kararları", "Durum örnekleri"; profil menüsünde "Rol değiştir (demo)", "Demo verisini sıfırla"; "Bu ekran hazırlanıyor" boş durumu. Yönetici bunları görmemeli; "Durum sözlüğü" yardıma taşınmalı.
5. **Çok sekmeli detaylar** (öğrenci 8, öğretmen 6 sekme): sekme çok, bilgi bölünüyor. "Özet + işlem" önce, geri kalanı katlanır bölüm olmalı.
6. **Yardımcı metin kontrastı** (`--muted:#6b665f` açık, `#b0a696` koyu) küçük puntoda sınırda; planda da bu madde var.
7. **Pastel özet kutuları** rastgele renkli; plan bunu "anlamlı renk" olarak düzeltmeyi zaten kabul etti. Renk yalnız durum anlatmalı.
8. **Aynı iş iki yerde:** "Bildirimler" hem menüde hem üst zil; "İlgili sayfaya git" düğmesi tek başına belirsiz.
9. **Rol sayısı fazla, giriş sonrası bağlam yok:** personel rolleri (Finans, Planlama, Destek) için Genel Bakış aynı; görev odaklı (Finans: bekleyen dekont) açılış olmalı.

## 3. Web için navigasyon / ekran önerisi (geniş, çok sütun, tablo OK)
**Yönetim, 5 ana grup + sabit sol menü** (14 kalem kalır ama "iş" ve "kurulum" ayrılır, kurulum katlanır):
- **Bugün** (açılış): sol sütun "Bekleyen işler" kuyruğu (dekont, onay, iptal), orta bugünün dersleri, sağ sütun uyarılar. Her kalem tek tıkla çözülebilir.
- **Program:** Takvim (hafta ızgarası, varsayılan), Dersler, Randevular.
- **İnsanlar:** Öğrenciler, Veliler, Öğretmenler (tek "İnsanlar" sayfası, üstte sekme: Öğrenci/Veli/Öğretmen).
- **Para:** Finans (Bekleyen, Ödemeler, İadeler, Hesaplar), Paketler ve Ücretler.
- **Sistem (katlanır, alt bölüm):** Kurslar, Bildirimler, Raporlar, Destek, Personel ve Yetkiler, Ayarlar.
Üstte: genel arama (Ctrl+K), bildirim zili, profil (tema, çıkış). Birincil eylem sayfa başlığında sağda tek düğme ("Yeni ders", "Yeni öğrenci").
- **Tablolar:** en çok 6 sütun, durum rozeti = renk + simge + metin, satıra tıklayınca sağdan yan panel (sayfa değişmeden detay).
- **Öğrenci web:** sol dar menü 5 kalem: Ana, Ders Bul, Randevularım, Paketlerim (hak + ödeme tek sayfa, iki bölüm), Geçmiş; Bildirim ve Profil üst çubukta.
- **Veli web:** üstte çocuk seçici (kalıcı), menü 5 kalem: Genel, Program, Katılım, Paket ve Ödeme, İzinler.
- **Öğretmen web:** Bugün (açılış), Program, Geçmiş, Profil; yoklama tam ekran sihirbaz değil, ders satırında satır içi.

## 4. Mobil için AYRI navigasyon / ekran önerisi (aynı işlev, farklı düzen)
Alt gezinme 4 sekme + "Menü" (simgeli), sabit set; başparmak bölgesinde tek ana eylem (FAB veya tam genişlik düğme).
- **Yönetim:** Bugün (iş kuyruğu: büyük Onayla/İncele düğmeleri), Program (gün şeridi + ajanda, "+" FAB), İnsanlar (arama öne, kişi kartı), Para (bekleyen ödeme hızlı onay). "Menü" = kalan her şey (Raporlar, Destek, Personel, Ayarlar, Kurslar, Bildirimler); yetkisiz kalem **gizlenir, sekme yerine başkası konmaz**, sekme set rol başına sabit.
- **Öğrenci:** Ana (sıradaki ders kahramanı + "Derse Katıl"), Ders Bul (gün ajandası + filtre alt sayfası), Randevular, Haklarım. Ödeme/Geçmiş/Profil = Menü.
- **Veli:** Üstte çocuk çipleri; Ana (Dikkat kartları, "Ödeme yap"), Program, Ödemeler, Bildirimler.
- **Öğretmen:** Bugün (açılış, "Derse gir"/"Yoklama"), Program, Geçmiş, Bildirim. Yoklama: öğrenci başına 3 büyük düğme + "Hepsi katıldı" + altta sabit "Dersi tamamla".
- Detay = alt sayfa (tutamaçlı), sihirbaz = tam ekran + sabit alt düğme, filtre = alt sayfa + seçili filtre çipleri, toplu işlem = "Seç" modu + alt çubuk, dekont = kamera. Web tablosu burada **gruplu kompakt satır** olur, kart yığını değil.
- Tek elle erişim: kritik düğmeler ekranın alt yarısında; üst çubukta yalnız geri/başlık/arama.

## 5. Türkçe metin ilkeleri
1. Eylem fiille, kısa ve belirli: "Kaydet", "Dersi planla", "Dekontu onayla"; "Gönder/Tamam/Evet" gibi belirsizler yok.
2. Resmî ama sıcak "sen" dili (öğrenci/öğretmen), velide "siz"; tek tutarlı kip, edilgen cümle ve "yapılamıyor" yerine nedeni + çözüm: "Bu ders dolu. Başka bir saat seç."
3. Hata metni üçlü: ne oldu, neden, ne yapmalı. Suçlama yok ("Hatalı giriş yaptın" yerine "Şifre eşleşmedi").
4. Sözlük sabit: hak (ders hakkı), randevu, oturum yerine "ders", telafi, iade, paket. Aynı kavram tek ad; İngilizce/teknik kelime (webhook, slot, token) arayüzde yok.
5. Tarih/saat Türkçe: "Salı, 10 Kasım · 09:30", 24 saat, "yarın/bugün" göreli; para "1.250 ₺", ondalık virgül.
6. Boş durum: ne olacağını + tek eylem ("Henüz randevun yok. Ders bul"). Başarı: tek satır, geri al varsa 6 sn.
7. Onay penceresi: sonucu söyle ("12 öğrenciye telafi hakkı tanımlanacak") + gerekçe alanı; düğme eylem adını taşır ("İptal et ve telafi tanımla"), "Vazgeç" ikincil.
8. Durum her zaman renk + simge + metin; 18 yaş altı ve 13 yaş altı akışlarında veliye hitap ayrı metin (çocuğun adıyla: "Defne için ders bul").
9. Büyük/küçük harf: cümle düzeni, başlıkta ilk harf büyük; "İ/ı" büyütmede doğru (CSS `text-transform` Türkçe için `lang="tr"` şart).
10. Kısaltma yok (menü etiketi kısa değilse ikinci kısa etiket mobil için ayrı tanımlanır: "Paketlerim ve Haklarım" → "Haklarım").

## 6. Korunacaklar
- Bento stil, sıcak kömür/krem palet (mavi/turkuaz/indigo yok), Space Grotesk, hap düğmeler, siyah vurgu; koyu tema (altın vurgu) ve otomatik/elle seçim.
- Renk + simge + metin durum sistemi; 44 px dokunma alanı; 16 px form yazısı; güvenli alan; tutamaçlı alt sayfalar.
- Onay özeti + gerekçe + 6 sn "Geri al"; hızlı arama; sihirbazlarda taslak saklama; çakışma kontrolünde ders ve saati gösterme.
- Mobil: iş kuyruğu, gün şeridi ajanda, "Hepsi katıldı" yoklama, tam genişlik "Derse Katıl", toplu seçim çubuğu, `tema-denetim.js` kontrast taraması.
- Web+telefon yan yana `mobil.html` eşitleme önizlemesi; boş/yükleniyor/hata durumları.
- İşlev eşitliği: yönetimde hiçbir iş mobilden kırpılmaz.

## 7. Frontend / diğer uzmanlara açık sorular
- Frontend: yan panel (sağdan) ile alt sayfa aynı bileşenin iki kabuğu olarak yapılabilir mi? Tek veri bileşeni, iki yerleşim.
- Frontend: sabit sekme setini rol başına yapılandırma dosyasından okumak mümkün mü (yetki gizlemesi ayrı)?
- Product-architect: "Ürün kararları / Durum örnekleri" ayar sekmeleri üründen çıkarılsın mı, yardım sayfasına mı taşınsın?
- QA: erişilebilirlik ölçütü olarak kontrast + klavye + ekran okuyucu kabul listesine eklensin.
- Not: Yazı rengi/boyutu ve gerçek pastel renk anlamlandırma (özet kutuları) Faz 0 tasarım sistemi görevinde netleşecek.

## 8. Sonraki adım (Tur 2 için)
Öneri 3 ve 4'ü düşük kadronun görebileceği şekilde 2 yönetim ekranı (Bugün web + Bugün mobil) ile `tasarim/` altında ayrı prototip dosyasında doğrulamak; kullanıcı onayından sonra.
