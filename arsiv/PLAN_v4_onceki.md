# Akademi Platformu: Ürün ve Teknik Plan (v4)

Durum: Planlama ve prototip tamamlandı, kodlamaya geçiş öncesi.
Son güncelleme: 2026-11-05 (varsayılanlar onaylandı)
Bu belge tek güncel kaynaktır. Eski sürüm: `arsiv/PLAN_v3_eski.md`.

## 0. Belge haritası ve etiketler
| Belge | İçerik |
|---|---|
| `PLAN.md` (bu belge) | Ürün kapsamı, kararlar, veri, teknoloji, fazlar |
| `MOBIL_PLAN.md` | iOS/Android planı ve web ile eşitlik |
| Master Plan V3 (İndirilenler) | Ayrıntılı iş akışları ve ekran tasarım tarifi |
| `tasarim/prototip-v3/` | Tıklanabilir prototip (güncel). `index.html` ve `mobil.html` (web + telefon yan yana) |

Etiketler: **[KARAR]** onaylı. **[ÖNERİ]** önerilen varsayılan, onay bekliyor. **[AÇIK]** karar verilmedi. **[DOĞRULA]** uzman (hukuk, muhasebe) ile netleşecek.

## 1. Ürün özeti
- **Ne:** Tek bir akademinin canlı (online) dersleri, öğrenci-veli ilişkileri, öğretmen programları, randevu, paket ve ödeme, katılım, bildirim ve operasyonu için eğitim yönetim platformu. [KARAR]
- **Model:** Tek akademi (sahibi kendisi), öğretmenleri çalıştırıyor. Çok kurumlu (SaaS) ve açık pazar yeri değil. [KARAR]
- **Seviye:** Dershane/kurs ve üniversite/online eğitim. Öğrenciler çocuk, ergen ve yetişkin olabilir. [KARAR]
- **Dersler:** Canlı, Zoom/Meet bağlantısıyla. Grup ve bireysel özel ders. Ders linki elle girilir (API entegrasyonu sonra). [KARAR]
- **İstemciler:** Web ve mobil (iOS/Android) aynı ürünün eşit iki yüzü. Mobilde eksik özellik yok, yönetim dahil. [KARAR]
- **Dil:** Sadece Türkçe. [KARAR]

## 2. Kapsam: MVP, Sürüm 1.1 ve sonrası
Prototip MVP'den büyük. Çıkışı geciktirmemek için kapsam bilinçli olarak üçe bölünür. [ÖNERİ]

**MVP (Faz 0-4):**
- Giriş (şifre + WhatsApp/SMS kodu), roller ve yetkiler, menü gizleme, denetim kaydı, ayarlar
- Takvim (gün/hafta/ay), ders oturumu sihirbazı, çakışma kontrolü, grup min/max, tekrarlı seri
- Randevu, iptal, telafi, iade, hak defteri
- Paketler ve ücretler, ödeme (iyzico + havale/dekont onayı), finans ekranları (genel bakış, ödemeler, bekleyen, borçlar, iadeler, öğrenci hesapları)
- Öğrenci, veli ve öğretmen panelleri (yoklama, ders tamamlama, "yapamadım")
- Yönetimde manuel öğrenci kaydı ve satış sihirbazı
- WhatsApp/SMS/e-posta bildirimleri, ders hatırlatması, min katılımcı otomatik iptali, bildirim merkezi
- **Mevcut verinin CSV ile içe aktarımı** (öğrenci, paket, kalan hak, ders)
- PWA (kurulabilir), temel raporlar (günlük ders, tahsilat, bekleyen ödeme)
- Açık ve koyu tema (telefon ayarına göre otomatik, elle de değiştirilebilir)

**Sürüm 1.1:**
- Destek talepleri modülü, kalan raporlar (toplam 11), toplu işlemler
- Öğrencinin kendi kendine kayıt sihirbazı (MVP'de kayıt yönetimden açılır)
- Bekleme listesi, takvime ekle, uygulama içi push/mağaza paketi (Capacitor), Zoom/Meet link otomasyonu, ders kaydı bağlantısı ve izleme (30 gün) [ÖNERİ: 1.1]

**Sonra:** İçerik havuzu, ödev, sınav/deneme, not ve gelişim, mesajlaşma, öğretmen hakedişi, taksit/vadeli ödeme.

## 3. Roller ve yetkiler
Roller: Süper yönetici (sahip), Yönetici, Finans, Planlama/Operasyon, Destek/Danışman, Öğretmen, Öğrenci, Veli. Özel rol tanımı sonraki sürüm [ÖNERİ]; MVP'de hazır roller ve matris ayarlanabilir.

| Alan | Süper yön. | Yönetici | Finans | Planlama | Destek |
|---|---|---|---|---|---|
| Öğrenciler | tam | tam | görüntüle | görüntüle | düzenle |
| Takvim ve planlama | tam | tam | görüntüle | tam | görüntüle |
| Randevular | tam | tam | görüntüle | tam | düzenle |
| Paketler ve ücretler | tam | tam | görüntüle | görüntüle | görüntüle |
| Finans ve dekont onayı | tam | tam | tam | yok | görüntüle |
| İade onayı | tam | düzenle | düzenle | yok | yok |
| Hak düzeltme | tam | düzenle | yok | yok | yok |
| Bildirimler | tam | tam | görüntüle | görüntüle | tam |
| Destek talepleri | tam | tam | düzenle | düzenle | tam |
| Ayarlar | tam | düzenle | yok | yok | yok |
| Personel ve yetkiler | tam | yok | yok | yok | yok |

Kurallar: Hassas işlemler (iade, hak düzeltme, ödeme reddi, yetki değişikliği, toplu iptal) onay özeti ister, gerekçe zorunludur ve denetim kaydına yazılır. Kimse kendi yetkisini yükseltemez. Yetki sunucuda denetlenir; istemcide gizleme güvenlik sayılmaz. Öğretmen müsaitliğini sadece yönetim girer. [KARAR]

## 4. Ana iş akışları (özet; ayrıntı Master Plan V3)
1. **Kayıt:** Doğum yılı alınır. 18 yaş altı için veli bilgisi zorunludur, olmadan kayıt tamamlanmaz. 13 yaş altı çocuk için giriş hesabı açılmaz, profil veli üzerinden yönetilir. KVKK/izin onayı ve doğrulama kodu. Kayıt, ödeme veya randevu anlamına gelmez. MVP'de yönetim açar (manuel kayıt + satış sihirbazı). [KARAR]
2. **Ders planlama:** Ders oturumu: kurs, öğretmen, tarih, saat, süre (45/60/90), tür, min/max, rezervasyon kapanışı, tekrar (seri), link, yayın durumu (taslak veya açık). Çakışma kontrolü öğretmen ve öğrenci için, çakışan dersi ve saati göstererek.
3. **Randevu:** Öğrenci yalnızca yönetimin planladığı açık oturumları görür. Hak varsa randevu oluşur, yoksa paket/ödeme. Onay modu ayarlanır (otomatik/manuel). Öğrenci birden fazla hak varsa hangisinin kullanılacağını görür.
4. **Ders günü:** Hatırlatmalar. Öğretmen yoklama girer (Katıldı / Geç katıldı / Katılmadı), tüm katılım girilmeden dersi tamamlayamaz. Öğretmen dersi yapamazsa "yapılamadı" bildirir.
5. **Öğrenci iptali:** Ücretsiz iptal süresi ayarlanabilir (varsayılan dersten 6 saat önce). Süre içinde öğrenci seçer: iade, başka derse aktarım, fark ödeyerek geçiş. Süre dışında iptal yapılamaz.
6. **Akademi/öğretmen iptali:** Hak kaybolmaz, telafi hakkı otomatik tanımlanır (60 gün geçerli, ayarlanabilir). Toplu iptalde etkilenen öğrenci listesi onay öncesinde gösterilir.
7. **Grup dersi:** Max'a ulaşınca kayıt kapanır. Dersten 24 saat önce (ayarlanabilir) min sağlanmamışsa otomatik iptal ve telafi. Kontrol süresi, ücretsiz iptal süresinden uzun olmalıdır. [KARAR]
8. **Ödeme:** iyzico (anında onay, hak ancak doğrulanmış webhook ile) veya havale/dekont (finans/yönetim onayından sonra hak). Dekont için ara sonuçlar: eksik bilgi, tutar uyuşmazlığı, yanlış hesaba bildirim, reddet.
9. **İade:** Satın alma, tahsilat, kullanılan hak ve kalan hak birlikte değerlendirilir. İade tutarı = kalan hak × ders başı değer (paket fiyatı ÷ ders sayısı). [KARAR]

## 5. Kararlar
**Onaylı [KARAR]:** 18 yaş altında ödemeyi veli yapar; giriş e-posta+şifre ve ayrıca WhatsApp/SMS kodu; öğretmen branşını yönetim atar; tek ders = 1 derslik paket; birden fazla geçerli paket varsa bitiş tarihi en yakından düşülür; telafi hakkı 60 gün; ders linki iki modlu (öğretmenin sabit odası veya derse özel, özel olan geçerli); birden fazla çocuklu veli desteklenir; öğrenciye varsayılan olarak **tek veli** bağlanır, gerekli durumlarda (ayrı yaşayan aile, vasi) **yönetim sistem üzerinden ikinci veli ekleyebilir** (en fazla 2 veli, ayrı hesap, gerekçe zorunlu, denetim kaydı, bildirimler ikisine de gider); mavi/indigo renk kullanılmaz; **koyu tema ilk sürümde var** (açık tema + mavisiz koyu palet, telefon ayarına göre otomatik, elle değiştirilebilir, her ekran iki temada test edilir); **ders kaydı**: yalnızca yetkili öğretmen/yönetim kayıt alır, kayıt Zoom/Meet bulutunda saklanır (platform yalnızca bağlantıyı tutar), öğrenci kendi dersinin kaydını izleyebilir, 30 gün sonra bağlantı kalkar ve kayıt silinir, kayıttan önce katılımcılara uyarı ve rıza alınır; **13 yaş altı çocuğun kendi girişi yoktur**, yalnızca veli hesabı üzerinden kullanır (veli çocuk adına ders bulur, randevu alır/iptal eder, öder, derse katılır); 13-17 yaş kendi hesabıyla kullanır, ödemeyi veli yapar ve takip eder; 18 yaş ve üstü bağımsızdır; mobil tek kod tabanı (PWA + Capacitor).

**Onaylanan varsayılanlar [KARAR] (2026-11-05, ürün sahibi "hepsi uygun" dedi):**
| Konu | Varsayılan |
|---|---|
| Geç iptal / "Katılmadı" | Hak düşer; yönetim istisna tanıyabilir (denetim kaydıyla) |
| Katılım girme süresi | Ders bitiminden 24 saat; girilmezse yöneticiye uyarı, ders "tamamlandı" sayılmaz |
| Kullanılmayan hak süre sonunda | Yanar; dolmadan 7 ve 1 gün önce bildirim |
| Paket geçerlilik başlangıcı | Ödeme onayı tarihi |
| Kısmi ödeme / taksit | MVP'de yok; hak tam ödemede tanımlanır |
| Veli randevu alabilir mi | 13 yaş altı çocuk adına evet (kendi girişi yok); 13 yaş ve üstü öğrencide hayır, veli takip ve ödeme yapar |
| Yönetici öğrenci adına randevu | Evet, denetim kaydıyla |
| Ders saati değişikliği | Dersten 24 saat öncesine kadar yönetim; sonrası istisna |
| Öğretmen değişikliği | Öğrenci bilgilendirilir, itirazda iptal/telafi hakkı |
| Çevrimdışı | Salt okunur önbellek |
| İptal süresi kapsamı | Genel ayar; ders/paket bazlı sonra |

**Açık [AÇIK]:** marka (isim, logo).

Bekleyen başka [ÖNERİ] kalmadı (kapsam kesimi, Bölüm 2 hariç).

## 6. Durum sözlüğü
Durum her zaman renk + simge + metinle gösterilir.
- **Randevu:** Onay bekliyor, Onaylandı, İptal edildi, Tamamlandı, Katılmadı, Telafi bekliyor
- **Ders oturumu:** Taslak, Rezervasyona açık, Kesinleşti, Kontenjan doldu, Devam ediyor, Tamamlandı, İptal edildi, Planlama değişti
- **Ödeme:** Ödeme bekleniyor, Ödeme kontrol ediliyor, Başarılı, Başarısız, Kısmi ödeme, İade bekliyor, Kısmi iade, Tam iade, Reddedildi
- **Paket/hak:** Aktif, Henüz başlamadı, Kullanımda, Süresi doldu, Hakları tükendi, Askıya alındı, İptal edildi
- **Katılım:** Katıldı, Geç katıldı, Katılmadı, Öğretmen yapamadı, Akademi iptal etti, Öğrenci önceden iptal etti
Ayrıntı (kullanıcıya gösterilen açıklama ve izin verilen işlemler): prototipte Ayarlar › Durum sözlüğü.

## 7. Veri yapısı (kavramsal, güncel)
1. **Kimlik:** kullanıcı, rol, personel rolü, oturum ve cihaz, doğrulama kodu, push anahtarı.
2. **Kişiler:** öğrenci profili (branş tercihi, hesap durumu, not; 13 yaş altında girişsiz profil), öğretmen profili (branşlar, ders linki), veli, **veli-öğrenci bağlantısı** (bir veli çok öğrenci; öğrenciye en fazla 2 veli: varsayılan tek, ikinci veliyi yönetim ekler), onaylar (KVKK, bildirim izni, tarih).
3. **Ders:** kurs/branş, öğretmen-branş yetkinliği, öğretmen uygunluğu (yönetim girer), **ders oturumu** (süre, tür, min/max, rezervasyon kapanışı, durum, yayın, link modu, **seri kimliği**), **randevu**, yoklama (katılım durumu), ders notu, **ders kaydı** (bağlantı, kaydı alan, bitiş = 30 gün, erişim kaydı) ve kayıt rızası, materyal (sonraki sürüm).
4. **Paket ve hak:** paket tanımı (tür, ders sayısı, süre, geçerlilik, fiyat, kapsam, kampanya/koşul), öğrenci paketi, **hak defteri** (her hareket satır: hak verildi, kullanıldı, iade, telafi, aktarım, fark, elle düzeltme; neden, bağlı randevu/ödeme, işlemi yapan kişi).
5. **Finans:** satış/sipariş (indirim), ödeme (tutar, ödenen, yöntem, durum, sağlayıcı referansı, **dekont**, onaylayan, not), iade.
6. **İletişim:** bildirim şablonu, bildirim kaydı (kanal, durum, yedek kanal), **bildirim merkezi** (kullanıcıya görünen), destek talebi (kategori, sorumlu, durum).
7. **Sistem:** ayar (genel/kurs/paket kapsamı), modül açık-kapalı, **denetim kaydı**, içe aktarım kaydı.

İlişkiler: ders oturumu → çok randevu; öğrenci → çok paket → çok hak hareketi; ödeme → satış → paket; iptal → hak defterine telafi/iade satırı; seri → çok oturum.

## 8. Bildirimler
- Ana kanal WhatsApp (Business API, onaylı şablon, izin); yedek e-posta ve uygulama bildirimi; giriş kodu için SMS. Başarısızlıkta yedek kanala düşer ve yönetim uyarılır.
- Olaylar ve alıcılar: Master Plan V3 Bölüm 9.2 (prototipte Bildirimler › Kurallar).
- Hatırlatma: dersten 24 saat ve 1 saat önce (ayarlanabilir). Aynı olay için tekrar gönderilmez.
- Bildirimlere tıklayınca ilgili ekran açılır (web ve mobilde derin bağlantı).

## 9. Ekranlar ve gezinme
Menüler rolüne göre gizlenir.
- **Yönetim (14 + Destek):** Genel Bakış, Takvim ve Planlama, Dersler, Randevular, Öğrenciler, Öğretmenler, Veliler, Kurslar ve Branşlar, Paketler ve Ücretler, Finans, Destek Talepleri (1.1), Bildirimler, Raporlar, Personel ve Yetkiler, Ayarlar.
- **Öğretmen (6):** Ana Sayfam, Ders Programım, Bugünkü Derslerim, Geçmiş Derslerim, Bildirimler, Profilim.
- **Öğrenci (8):** Ana Sayfam, Ders Bul, Randevularım, Paketlerim ve Haklarım, Ödemelerim, Ders Geçmişim, Bildirimler, Profilim.
- **Veli (8):** Genel Bakış, Öğrencilerim, Ders Programı, Katılım ve Ders Geçmişi, Paket ve Haklar, Ödemeler, Bildirimler, Profil ve İzinler.
Ekran düzeyinde ayrıntılar prototipte (`tasarim/prototip-v3/`) ve Master Plan V3 Bölüm 7'dedir.

## 10. Tasarım sistemi
- **Yön:** Bento. Yumuşak büyük bloklar, çok yuvarlak köşeler, hap düğmeler, pastel özet kutuları, siyah vurgu, Space Grotesk. [KARAR]
- **Renk:** Mavi, indigo, turkuaz ve mavimsi gri yok (Master Plan'ın mavi önerisinden bilinçli sapma). Renk anlamı: yeşil olumlu, amber bekliyor, kırmızı sorun, nötr bilgi. Özet kutularının rastgele pastel renkleri anlam taşıyacak şekilde düzenlenecek (gerçek ürüne geçerken).
- **Erişilebilirlik:** Durum renkle birlikte simge ve metinle; dokunma alanı 44 px; klavye ve ekran okuyucu desteği; gri yardımcı metinde kontrast iyileştirmesi.
- **Etkileşim:** Kritik işlemde onay özeti (etkilenen kayıt sayısı + gerekçe). Düşük riskte 6 sn "Geri al". Yazdıkça taslak saklama (sihirbaz). Hızlı arama (Ctrl+K). Boş, yükleniyor, hata ve başarı durumları tasarlı.
- **Tema:** Açık ve koyu tema. Koyu palet de mavisiz (sıcak kömür zemin, altın/amber vurgu). Durum renkleri iki temada da yeterli kontrastla, simge ve metinle. Telefon ayarına göre otomatik, kullanıcı elle değiştirebilir (web: profil menüsü; mobil: profil alt sayfası ve Profilim). Tercih cihaza özeldir. [KARAR] Prototipte uygulandı: renkler anlamlı değişkenlere ayrıldı (metin, dolgu, koyu kabuk, yüzey, durum), metin kontrastı iki temada ve iki genişlikte WCAG AA'ya göre otomatik tarandı (`tema-denetim.js`).
- **Marka:** Geçici "Akademi". İsim ve logo gelince paleti ince ayarla. [AÇIK]

## 11. Mobil
**Çift tasarım kuralı [KARAR]:** Her özellik web ve mobil için ayrı tasarlanır; mobil web'in küçültülmüşü değil, aynı işi yapan kendine özgü bir tasarımdır (`MOBIL_PLAN.md` Bölüm 0). Ayrıntı: `MOBIL_PLAN.md`. Özet: Mobil web'in eksiksiz eşi (yönetim dahil), aynı veri ve kurallar. Tek arayüz kodu: duyarlı web + PWA, sonra Capacitor ile App Store/Google Play paketi (push, biyometrik giriş, kamera, takvim, derin bağlantı). [KARAR]

## 12. Teknoloji ve altyapı
- **Geliştirme:** Claude ile birlikte. Kod bir git deposunda, README ve yedekle. [KARAR]
- **Yaklaşım:** Modüler monolit. Modüller yönetimden aç/kapa yapılabilir.
- **Yığın [ÖNERİ]:** Next.js + TypeScript (tüm paneller, duyarlı, PWA); aynı projede modüler sunucu kodu; PostgreSQL (hak defteri ve ödeme işlemleri için transaction şart); ayrı worker süreci + Redis kuyruğu (hatırlatma, min kontrolü, bildirim, webhook); dekont dosyaları güvenli depoda.
- **Anlık eşitleme:** Web ve mobil değişiklikleri saniyeler içinde görür (WebSocket/SSE). Çakışmada "kayıt az önce değişti" uyarısı.
- **Entegrasyonlar:** iyzico (ödeme formu, webhook, iade API); WhatsApp Business API (Meta Cloud veya yerli sağlayıcı); SMS (Netgsm/İleti Merkezi gibi); e-posta servisi.
- **Altyapı:** Türkiye içi VPS (KVKK), Docker Compose, Nginx + HTTPS, günlük yedek (sunucu dışına) ve **yedekten geri dönme testi**, izleme ve hata kaydı. Test ve canlı ortam ayrı (iyzico sandbox).
- **Geliştirme ortamı:** Node.js 24 ve git bilgisayarda var. **PostgreSQL kurulacak** (Docker yok).
- **Bütçe ve tarih:** [AÇIK]. **Ölçek (kaç öğrenci/öğretmen):** [AÇIK]; sunucu boyutu ve maliyet buna bağlı.

## 13. Güvenlik, gizlilik ve yasal
- **Güvenlik:** Parola politikası, kaba kuvvet engeli, yönetim hesaplarında iki adımlı doğrulama [ÖNERİ: zorunlu], oturum yönetimi ve uzaktan çıkış, rol ve yetkinin sunucuda denetimi, veli/öğrenci verisi izolasyonu (yetkisiz erişim testleri), dekont dosyalarının korunması, hassas işlemlerde yeniden doğrulama, denetim kaydı.
- **Kart verisi:** Sistemde tutulmaz, iyzico'da kalır.
- **KVKK [DOĞRULA]:** Aydınlatma metni, açık rıza (WhatsApp bildirimi), 18 yaş altı veri, saklama ve silme süreleri, hesap silme, veri sorumluları sicili yükümlülüğü. Ticari ileti (kampanya duyurusu) ile bilgilendirme mesajı ayrımı ve İYS kaydı gerekliliği.
- **Fatura ve muhasebe [DOĞRULA]:** Makbuz, fatura/e-arşiv, KDV durumu, iade faturası.
- **Ders kaydı [KARAR]:** Yalnızca yetkili öğretmen/yönetim kayıt alabilir. Kayıt Zoom/Meet bulutunda tutulur; platform kayıt bağlantısını ders detayına ekler (elle, link modeliyle aynı). Öğrenci kendi dersinin kaydını izleyebilir, 30 gün sonra bağlantı kalkar (Zoom/Meet'te de 30 gün sonra otomatik silme ayarlanır). Kayıt başlamadan katılımcılara uyarı ("bu ders kaydediliyor") ve kayıt rızası (öğrenci, 18 yaş altında veli) gerekir; rıza vermeyenin kaydı izlenmez/dahil edilmez. Grup derslerinde diğer öğrencilerin görüntüsü/sesi nedeniyle erişim yalnızca o dersin katılımcısına verilir, bağlantı paylaşımı engellenir. Veli, 18 yaş altı çocuğun kaydını görebilir [ÖNERİ]. [DOĞRULA] KVKK (aydınlatma ve rıza metni) ve Zoom/Meet planı (bulut kaydı genelde ücretli plan gerektirir). Zoom ücretsiz sürümünde toplantı süresi sınırlı, 60 dk dersler için ücretli hesap gerekebilir.
- **Mağaza [DOĞRULA]:** Canlı özel ders gibi gerçek hizmet satışı genelde uygulama içi satın alma kuralının dışında; dijital içerik satılırsa ayrıca incelenmeli. Gizlilik beyanı, hesap silme yolu, 13 yaş altı politikası.

## 14. Doğruluk kuralları ve kabul testleri
Bu kurallar kodlamada otomatik testle korunur:
- Aynı ödeme için iki kez hak tanımlanmaz (webhook tekrar gelse de).
- Son kontenjana iki kişi aynı anda basarsa biri alır, diğerine açık mesaj verilir.
- Bir hak iki randevuda harcanmaz. Hak defteri hiç doğrudan değiştirilmez, yalnızca satır eklenir ve bakiye satırlardan hesaplanır.
- Ödeme sonucu belirsizse kullanıcı tekrar ödemeye yönlendirilmeden önce durum kontrol edilir.
- Çakışan ders (öğretmen veya öğrenci) sessizce kabul edilmez.
- İptal/telafi/iade sonrası ödeme, paket, hak ve randevu ekranlarının hepsi tutarlıdır.
- Yetkisiz rol, URL'yi elle yazsa bile işlem yapamaz; veli yalnızca kendi çocuğunu görür.
- Web'de yapılan her iş mobilde, mobilde yapılan her iş web'de görünür.

## 15. Geliştirme fazları
| Faz | İçerik |
|---|---|
| **0 Temel** | Proje iskeleti, veritabanı, giriş (şifre + kod, yönetimde 2FA), roller ve menü gizleme, ayarlar, denetim kaydı, tasarım sistemi bileşenleri (açık ve koyu tema), PWA kabuğu, yedek ve otomatik test altyapısı, CSV içe aktarım iskeleti |
| **1 Ders ve randevu** | Kurs, öğretmen, ders oturumu sihirbazı, takvim görünümleri, çakışma, seri, min/max, randevu, link, öğretmen programı ve yoklama, ders tamamlama |
| **2 Paket ve ödeme** | Paketler, hak defteri, iyzico, dekont ve finans ekranları, iptal/telafi/iade, öğrenci ve veli panelleri, manuel kayıt + satış sihirbazı |
| **3 Bildirim ve otomasyon** | WhatsApp, SMS, e-posta, hatırlatma, min kontrolü ve otomatik iptal, bildirim merkezi, temel raporlar |
| **4 Yayına hazırlık** | Mevcut verinin içe aktarımı, güvenlik ve yetki testleri, yük ve cihaz testi, kullanıcı eğitimi, pilot (az sayıda öğrenci/öğretmen), canlıya alma |
| **Sürüm 1.1** | Destek talepleri, kalan raporlar, toplu işlemler, öğrenci kendi kaydı, bekleme listesi, takvime ekle, Capacitor mağaza paketleri (push, biyometrik, kamera) |
| **Sonra** | İçerik, ödev, sınav, hakediş, taksit, Zoom/Meet otomasyonu |

## 16. Kod dışı hazırlık işleri (şimdi başlatılabilir, onay süreleri uzun)
- iyzico mağaza başvurusu ve sandbox hesabı
- Meta Business doğrulaması, WhatsApp Business numarası ve şablon onayları
- SMS sağlayıcı sözleşmesi
- Alan adı ve Türkiye içi VPS sağlayıcı seçimi
- Apple Developer ve Google Play hesapları (sürüm 1.1 için)
- Mali müşavir görüşmesi (fatura, KDV) ve KVKK/hukuk görüşmesi
- Mevcut öğrenci, paket ve ders verisinin toplanması (Excel/defter) ve içe aktarım şablonu
- Marka: isim, logo

## 17. Riskler
- **Kapsam şişmesi:** Prototip MVP'den büyük. Çözüm: Bölüm 2'deki kesim, ilk sürümde sadece MVP.
- **Dış onay süreleri:** iyzico, Meta/WhatsApp, mağaza onayı kodlamayı bekletebilir. Çözüm: Bölüm 16'yı şimdi başlat.
- **Veri doğruluğu:** Hak ve ödeme hataları güveni zedeler. Çözüm: Bölüm 14 testleri ve işlem bütünlüğü.
- **Mağaza reddi (web sarmalayıcı):** Gerçek telefon özellikleriyle (push, biyometrik, kamera, çevrimdışı) aşılır.
- **Sürdürülebilirlik:** Tek geliştirme ortağı. Çözüm: git deposu, README, otomatik test, düzenli yedek.
- **Belirsizlik:** Bütçe, tarih ve ölçek henüz yok.

## 18. Ek: prototip ve dosya haritası
- `tasarim/prototip-v3/index.html`: güncel prototip (sahte veriyle). `node tasarim/prototip-v3/serve.js` ile http://localhost:5174. Demo zamanı: Salı 10 Kasım 2026 09:30. Profil menüsünden "Demo verisini sıfırla".
- `tasarim/prototip-v3/mobil.html`: web ve iPhone/Android çerçevesi yan yana, canlı eşitlenen önizleme.
- `tasarim/prototip/` (v2 prototip), `tasarim/taslak.html`, `tasarim/taslak-v2.html`: tasarım geçmişi, yedek.
- Prototipte olup üründe ayrıntısı kodlama sırasında netleşecekler: rapor içerikleri, bildirim şablonu metinleri, ders içeriği örnekleri.
