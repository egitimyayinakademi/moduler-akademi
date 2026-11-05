# Modüler Online Akademi Platformu: Planlama Dokümanı

Durum: Planlama aşaması (iş akışı). Kodlama, altyapı ve tasarım sonra.
Son güncelleme: 2026-11-04

## 1. Genel Bilgiler
- Tek akademi (sahibi kendisi), öğretmenleri çalıştırarak eğitim veriyor. Çok kurumlu (SaaS) değil.
- Seviye: Dershane/Kurs ve üniversite/online eğitim.
- Platform: Web + mobil.
- Dersler canlı, Zoom/Meet gibi bağlantılarla yapılır.
- Dersler: grup ve bireysel özel ders.

## 2. Roller
- **Yönetici:** kullanıcı, kurs, paket, takvim, ödeme, onay ve ayar yönetimi.
- **Öğretmen:** programını görür, ders yapıldı/katılım girer, içerik yükler (sonraki sürüm).
- **Öğrenci:** uygun dersi seçip randevu alır, öder, derse girer.
- **Veli:** sadece 18 yaş altı öğrenciler için. 18 yaş ve üstünde veli paneli yok.

## 3. Modüller
Çekirdek (her zaman açık): kullanıcı/rol yönetimi, öğrenci-veli bağlantısı, bildirim altyapısı.

Opsiyonel (aç/kapa): kurs ve paket, takvim ve canlı ders, yoklama, içerik, ödev, sınav/deneme, not ve gelişim, ödeme, mesajlaşma, raporlama.

## 4. MVP (İlk Sürüm) Kapsamı
- Kullanıcı ve roller
- Ders programı planlama (grup/bireysel, kontenjan)
- Randevu sistemi
- Ders linki paylaşımı (Zoom/Meet) ve hatırlatma
- Ödeme (iyzico gibi online + manuel kayıt), borç takibi
- Öğretmen paneli: programı görme, temel giriş (ders yapıldı, katılım)
- Temel WhatsApp bildirimleri

Sonraki sürümler: içerik havuzu, ödev, sınav, gelişim raporları, mesajlaşma, gelişmiş raporlama.

## 5. Süreçler

### 5.1 Kayıt ve veli bağlama
1. Öğrenci kayıt olur, doğum tarihini girer.
2. 18 yaş altıysa veli bilgisi zorunlu, veli hesabı bağlanır. 18 ve üstü: veli paneli yok.
3. KVKK/kullanım onayı ve velinin WhatsApp bildirim izni alınır.
4. Kayıt onayı: otomatik veya yönetici (ayarlanabilir).

### 5.2 Ders planlama
1. Yönetici öğretmen müsaitliği ve ders türünü tanımlar.
2. Slot oluşur: tarih, saat, öğretmen, min/max kontenjan, fiyat.
3. Çakışma kontrolü (öğretmen ve öğrenci).
4. Zoom/Meet linki eklenir (ileride API ile otomatik üretim).

### 5.3 Randevu ve ödeme
1. Öğrenci uygun slotu seçer.
2. Sistem paket/bakiyeyi kontrol eder: hak varsa randevu oluşur, yoksa ödemeye yönlenir.
3. Ödeme: iyzico (online) veya havale/EFT (dekont, yönetici onayı).
4. Onay modu ayarlanabilir: otomatik veya manuel (yönetici). Öğretmen onaylamaz, sadece bilgilendirilir.
5. Öğrenciye, veliye ve öğretmene bildirim gider.

### 5.4 Ders günü
1. Hatırlatmalar (ör. 24 saat ve 1 saat önce).
2. Öğrenci ve öğretmen panelden linke girer.
3. Öğretmen "yapıldı" ve katılımı işaretler.
4. Gelmeyen öğrenci "devamsız" olur, veliye bilgi gider.

### 5.5 İptal, telafi, iade
- Öğrenci iptali: derse 6 saat kala yapılamaz (süre ayarlanabilir).
- Öğretmen/akademi iptali: öğrenciye otomatik telafi hakkı.
- İptal edilen dersin karşılığı: (1) iade, (2) başka derse aktarma, (3) fark ödeyerek daha pahalı derse geçme.
- Bakiye ve haklar cüzdan/hak defterinde tutulur, her hareket kayıtlıdır.

### 5.6 Grup dersi minimum/maksimum kuralı
- Her grup dersinin max (ör. 8) ve min (ör. 5) öğrenci sayısı vardır.
- Max'a ulaşınca kayıt kapanır.
- Kontrol saatinde min sağlanmadıysa ders otomatik iptal olur, telafi hakkı otomatik verilir, bildirim gider.
- Kontrol saati ayarlanabilir olmalı ve öğrencinin iptal sınırından (6 saat) uzun olmalı (öneri: 24 saat). **Bu değer henüz kesinleşmedi.**

### 5.7 Bildirimler
- Ana kanal: WhatsApp (WhatsApp Business API; onaylı şablon, opt-in, mesaj başı ücret).
- Yedek kanallar: uygulama bildirimi ve e-posta.
- Olaylar: randevu onayı, ders hatırlatması, devamsızlık, ödeme hatırlatması, iptal/telafi.

## 6. Paket Sistemi (yönetici planlar)
Paket parametreleri: tür (tek ders, ders sayılı paket, aylık, sezonluk), ders sayısı, geçerlilik süresi, fiyat, ders tipi (grup/bireysel), geçerli öğretmen/ders.

## 7. Ayarlanabilir Değerler (yönetici panelinden)
- Ücretsiz iptal süresi (varsayılan 6 saat)
- Randevu/kayıt onay modu (otomatik/manuel)
- Min öğrenci kontrol saati
- Hatırlatma zamanları
- Paket tanımları
- Modül aç/kapa

## 8. Ertelenenler
- Taksit/vadeli ödeme
- Öğretmen hakedişi hesaplaması (veri yapısı buna yer bırakacak şekilde tasarlanacak)

## 9. Veri Yapısı (taslak)

1. **Kullanıcılar:** kullanıcı, öğrenci profili, öğretmen profili, veli bağlantısı (sadece 18 yaş altı), onaylar (KVKK, bildirim izni).
2. **Ders ve takvim:** kurs/branş, öğretmen müsaitliği, ders slotu (öğretmen, kurs, zaman, grup/bireysel, min/max kontenjan, fiyat, link, durum), randevu, yoklama.
   - Slot durumları: açık → dolu → onaylandı (min sağlandı) → yapıldı / iptal
   - Randevu durumları: bekliyor → onaylı → tamamlandı / iptal / devamsız
3. **Paketler:** paket tanımı (tür, ders sayısı, geçerlilik, fiyat, grup/bireysel, geçerli kurs/öğretmen), öğrenci paketi (kalan hak, bitiş tarihi).
4. **Hak defteri (ledger):** bakiye doğrudan değiştirilmez, her hareket satır olarak eklenir (hak verildi, kullanıldı, iade/telafi, aktarım, fark ödemesi). Her satırda neden, bağlı randevu/ödeme ve işlemi yapan kişi tutulur.
5. **Ödemeler:** ödeme (tutar, yöntem iyzico/manuel, durum, referans, dekont, onaylayan), iade. Taksit şimdilik yok ama yapı buna izin verecek.
6. **Bildirimler:** şablon (olay, kanal, metin), bildirim kaydı (alıcı, kanal, durum, yedek kanal).
7. **Ayarlar ve kayıt:** ayar (anahtar, değer, kapsam: genel/kurs/paket), denetim kaydı.

İlişkiler: slot → çok randevu; öğrenci → çok öğrenci paketi → çok hak hareketi; ödeme → paket satın alımı veya randevu; iptal → hak defterine telafi/iade satırı (+ gerekirse iade kaydı).

## 10. Ek Kararlar (Adım 4)
- **Telafi hakkı süresi:** 60 gün, kullanılmazsa düşer. Ayarlanabilir.
- **Fark ödemesi / birim değer:** hak değeri = paket fiyatı ÷ paket ders sayısı. Paketler konu bazlı olabilir (ör. "5 saatlik üslü sayılar") veya toplu olabilir (ör. "20 derslik paket").
- **Öğretmen branşı:** bir öğretmen birden fazla branşta ders verebilir. Branş atamasını yönetici yapar.
- **Ders linki:** iki mod desteklenecek. (a) öğretmenin sabit odası/tek link, (b) derse özel değişken link. Derse özel link varsa sabit linki geçersiz kılar.
- **Varsayılan (onay bekliyor):** tek ders satın alma "1 derslik paket" olarak ele alınır; birden fazla geçerli paket varsa önce bitiş tarihi en yakın olandan hak düşer.

## 11. Açık Konular
- Min öğrenci kontrol saati değeri (öneri: ders saatinden 24 saat önce)
- İptal süresi genel mi, ders/paket bazında mı?
- Tek dersin "1 derslik paket" olması ve paket seçim sırası (varsayılanlar onaylanacak)
- Taksit ve hakediş kapsamı (ileride)

## 12. Panel Ekranları (MVP odaklı)
Yönetici paneli ilk sürümde sadece web olabilir. Öğrenci ve öğretmen ekranları web ve mobilde aynı akışla çalışır.

**Yönetici:** gösterge paneli, kullanıcılar, kurs/branş, takvim ve ders planlama, randevular, paketler, ödemeler (dekont onayı, iade, borç listesi), hak defteri, bildirimler (geçmiş, başarısızlar, şablonlar), ayarlar.

**Öğretmen:** bugün/haftalık program, ders detayı (derse gir, "yapıldı", yoklama), müsaitlik (sadece görüntüleme), profil.

**Öğrenci:** ana sayfa (yaklaşan ders, kalan hak, bekleyen ödeme), ders bul/randevu al, ödeme, derslerim (derse gir, iptal), haklarım, ödemelerim.

**Veli (18 yaş altı):** çocuğun programı ve devamsızlığı, ödemeler (borç ve ödeme yapma), bildirim tercihleri.

Örnek akış: Ders bul → slot seç → hak yoksa paket seç ve öde → randevu onaylanır → WhatsApp onayı → hatırlatma → derse gir → öğretmen "yapıldı" işaretler.

## 13. Kararlar (Adım 5)
- **Ödeme (18 yaş altı):** Ödemeyi veli yapmak zorundadır. 18 yaş ve üstü öğrenci kendi öder.
- **Müsaitlik:** Öğretmen müsait saatlerini giremez, sadece yönetici girer.
- **Giriş:** E-posta + şifre ve ayrıca SMS/WhatsApp doğrulama kodu (ikisi de desteklenir).
- **Öğrenci iptali (süre içinde):** Öğrenciden seçim istenir: iade, başka derse aktarma veya fark ödeyerek geçiş. Otomatik telafiye düşmez.
- **Yönetici ekibi:** Yardımcılar olacak. Rol ve yetki yapısı gereklidir (bkz. Bölüm 14).
- **Varsayılanlar kabul edildi:** tek ders = 1 derslik paket; birden fazla paket varsa önce bitiş tarihi en yakından düşülür; min öğrenci kontrolü ders saatinden 24 saat önce (ayarlanabilir).

## 14. Rol ve Yetki Yapısı (taslak)
Hazır roller: Süper yönetici (sahip), Yönetici, Finans, Planlama/Operasyon, Destek/Danışman, Öğretmen, Öğrenci, Veli. Yönetici ayrıca özel rol tanımlayıp yetkileri tek tek seçebilir.

Yetki türleri: görüntüle, oluştur/düzenle, onayla, sil/iptal et.

| Alan | Süper yön. | Yönetici | Finans | Planlama | Destek |
|---|---|---|---|---|---|
| Kullanıcılar | tam | tam | görüntüle | görüntüle | oluştur/düzenle |
| Ders planlama / takvim | tam | tam | görüntüle | tam | görüntüle |
| Randevular | tam | tam | görüntüle | tam | oluştur/düzenle |
| Paketler | tam | tam | görüntüle | görüntüle | görüntüle |
| Ödemeler / dekont onayı | tam | tam | tam | yok | görüntüle |
| İade | tam | onayla | onayla | yok | talep oluştur |
| Hak defteri elle düzeltme | tam | onayla | yok | yok | yok |
| Ayarlar | tam | sınırlı | yok | yok | yok |
| Rol/yetki yönetimi | tam | yok | yok | yok | yok |
| Bildirim geçmişi | tam | tam | görüntüle | görüntüle | tam |

Kurallar: hassas işlemler (iade, hak defteri düzeltme, silme) her zaman denetim kaydına yazılır. Kimse kendi yetkisini yükseltemez.

## 15. Teknoloji ve Altyapı

### Kararlar
- **Geliştirme:** Kodlama Claude ile birlikte yapılacak.
- **Ders linkleri:** Elle girilir. Zoom/Meet API entegrasyonu MVP'de yok (ileride eklenebilir).
- **Mobil:** İlk sürümde mobil uyumlu web yeterli. Native uygulama (Expo) sonraya.
- **Hosting:** Türkiye içi VPS (KVKK). Sağlayıcı seçimi sonra yapılacak.
- **Bütçe/tarih:** Henüz belirlenmedi.

### Yaklaşım
Modüler monolit: tek uygulama, içinde ayrı modüller (ders, paket, ödeme, bildirim, ayarlar). Modüller yönetici panelinden aç/kapa yapılabilir.

### Önerilen yığın
- Web: Next.js + TypeScript (yönetici, öğretmen, öğrenci, veli panelleri; mobil uyumlu, PWA olarak ana ekrana eklenebilir)
- Backend: aynı proje içinde modüler yapı (sade tutmak için ayrı NestJS servisi gerekmedi; ihtiyaç olursa ayrılır)
- Veritabanı: PostgreSQL (hak defteri ve ödemeler için transaction şart)
- Arka plan işleri: ayrı worker süreci + Redis kuyruğu (hatırlatma, min öğrenci kontrolü, bildirim gönderimi, webhook işleme)
- Dosyalar: dekontlar için S3 uyumlu veya VPS üstünde güvenli depolama

### Entegrasyonlar
- iyzico: ödeme formu, webhook, iade API'si. Hak defterine yazma sadece doğrulanmış webhook ile.
- WhatsApp: Business API (Meta Cloud API veya yerli sağlayıcı), onaylı şablon.
- SMS: Netgsm / İleti Merkezi gibi yerli sağlayıcı.
- E-posta: transactional e-posta servisi.

### VPS ve güvenlik
- Docker Compose ile dağıtım, Nginx + HTTPS, günlük yedekleme (sunucu dışına), izleme.
- Kart verisi sistemde tutulmaz. Rol bazlı yetki ve denetim kaydı. Test ve canlı ortam ayrı.

### Geliştirme sırası
- Faz 0 Temel: iskelet, kullanıcı/rol/yetki, giriş (şifre + kod), ayarlar, denetim kaydı
- Faz 1 Ders ve randevu: kurs, öğretmen, slot, randevu, link, öğretmen programı
- Faz 2 Paket ve ödeme: paket, hak defteri, iyzico + manuel ödeme, iptal/iade/aktarım
- Faz 3 Bildirimler: WhatsApp, SMS, hatırlatma, min öğrenci iptali, veli bildirimleri
- Faz 4 Sonrası: native mobil, içerik, ödev, sınav, hakediş, taksit, raporlar

## 16. Tasarım (Adım 7, devam ediyor)

### Kararlar
- Akademi adı ve logosu henüz yok (geçici ad: "Akademi"). Sonra değiştirilecek.
- Arayüz dili: sadece Türkçe.
- Görünüm: tasarım örnekleri hazırlanır, sahibi bakıp seçer.
- İlk taslak ekranlar: yönetici takvim/ders planlama, öğrenci randevu al, öğretmen program, yönetici ödemeler.

- **Renk kuralı:** Mavi tonları (indigo, lacivert, turkuaz, mavimsi gri dahil) kullanılmayacak.

### Taslak dosyası
`tasarim/taslak.html`: 4 ekran, 3 stil yönü (Sade Kurumsal: yeşil, Canlı Genç: magenta, Koyu Modern: sıcak kömür + altın). Üstteki düğmelerle stil ve ekran değiştirilir. Bunlar yalnızca görsel taslaktır, gerçek işlevleri yok.

### Taslakta öne çıkan UX kararları
- Min öğrenci sayısı eksik dersler takvimde sarı, iptal olanlar kırmızı gösterilir.
- Öğrenci randevu alırken önce "kalan hakkından düş" önerilir, hak yoksa paket seçtirilir.
- Öğrenci listesinde kontenjan çubuğu ve "5 kişi olunca kesinleşir" notu gösterilir.
- Ücretsiz iptal süresi randevu özetinde görünür.
- 18 yaş altı ödemeler "Öğrenci (Veli)" olarak listelenir.

### Taslak v2 (kökten farklı yönler)
`tasarim/taslak-v2.html`: düzen, yazı tipi ve şekil dili farklı 3 yön. A Editoryal (gazete/dergi hissi, serif başlıklar, üstte yatay menü, ince çizgiler, terracotta vurgu), B Bento (yumuşak büyük bloklar, siyah yüzen menü, pastel kutular, hap düğmeler), C Cesur (kalın siyah çizgiler, sert gölge, sarı ve pembe, yan menü). Hepsi mavisiz.

### Seçilen yön: B · Bento
- Yumuşak büyük bloklar, çok yuvarlak köşeler, hap biçimli düğmeler
- Siyah yüzen üst menü (yönetici panelinde yan menü yok), seçili öge beyaz hap
- Pastel özet kutuları (yeşilimsi sarı, sarı, pembe, şeftali), siyah vurgu
- Yazı tipi: Space Grotesk
- Mobilde (öğrenci/öğretmen) büyük yuvarlak çerçeve, siyah başlık alanı
- Mavi ton yok

### Tam interaktif prototip (Bento)
Konum: `tasarim/prototip/index.html` (çift tıkla açılır; ya da `node tasarim/prototip/serve.js` ile http://localhost:5173). Sahte veriyle çalışır, gerçek backend yoktur. Demo zamanı: Salı 10 Kasım 2026, 09:30.
- **Giriş:** e-posta+şifre, telefonla WhatsApp/SMS kodu, demo rol girişleri
- **Yönetici (11 ekran):** gösterge, takvim (yeni ders, çakışma kontrolü, ders iptali), randevular (onay/ret), kullanıcılar (18 yaş altı kuralı), paketler, ödemeler (dekont onayı, iade), hak defteri (gerekçeli düzeltme), bildirimler, kurs/branş, ayarlar, roller ve yetki matrisi
- **Öğretmen:** bugün, haftalık, ders detayı ve yoklama, müsaitlik (salt okunur), profil
- **Öğrenci:** ana sayfa, ders bul ve randevu, derslerim (6 saat iptal kuralı, iade/aktarım/fark seçimi), haklarım ve paket satın alma, ödemeler
- **Öğrenci 18 yaş altı:** ödeme veliye yönlendirilir
- **Veli:** çocuğumun programı ve katılım, ödemeler, bildirim tercihleri
- **Takvim (yönetici ve öğretmen):** Gün, Hafta ve Ay görünümü. Saatler tam gün, 08:00 - 00:00. Önceki/Sonraki/Bugün gezinmesi, aydan güne geçiş.
- **Öğretmen ders detayı:** süre ve saat aralığı, konu, kazanım/hedef, seviye, tür/kontenjan, link; ders içeriği (materyal listesi, havuzdan ekle veya dosya yükle), ödev, önceki ders özeti, ders notu. Bugün listesinde süre, konu ve materyal sayısı da görünür. (İçerik/ödev tam modülü sonraki sürümde, prototipte örnek veriyle.)
- Mobilde ekranlar alt panel (bottom sheet) ve yatay kaydırmalı menü ile çalışır.

### Prototip v3: Master Plan V3'e göre yeniden yapıldı
Kaynak belge: `AKADEMI_IS_AKISLARI_VE_TASARIM_MASTER_PLANI_V3.md` (İndirilenler). Konum: `tasarim/prototip-v3/index.html` (çift tıkla veya `node tasarim/prototip-v3/serve.js`, http://localhost:5174). Eski prototip `tasarim/prototip/` yedek olarak duruyor.
- **Gezinme:** Belgedeki menü hiyerarşileri birebir. Yönetim 14 menü (+ Destek Talepleri), öğretmen 6, öğrenci 8, veli 8. Masaüstünde sol menü + üst bar (arama, bildirim, profil), mobilde alt gezinme (öğrenci/öğretmen/veli) ve açılır menü (yönetim). Menü rolüne göre gizlenir (Süper yönetici, Yönetici, Finans, Planlama, Destek). Yetkisiz sayfada anlaşılır erişim mesajı.
- **Durum sözlüğü:** Randevu, ders oturumu, ödeme, paket ve katılım durumları belgedeki adlarla. Durumlar renk + simge + metinle gösterilir (erişilebilirlik).
- **Yönetim:** Genel Bakış (7.2 yerleşimi, role göre widget), Takvim (gün/hafta/ay/öğretmene göre/ders türüne göre + filtreler), Dersler ve 4 adımlı ders sihirbazı (7.4, çakışma ayrıntılı), Randevular, Öğrenci listesi ve 8 sekmeli detay, manuel kayıt+satış sihirbazı (4.3), Öğretmen listesi ve 6 sekmeli detay, Veliler, Kurslar, Paketler (6.1), Finans (7 alt sayfa, ödeme detay paneli, onay/eksik bilgi/tutar uyuşmazlığı/yanlış hesap/reddet), Destek talepleri, Bildirimler (şablon, geçmiş, kurallar), 11 rapor, Personel ve yetkiler (denetim kaydı), Ayarlar (kurallar, modüller, ürün kararları, durum sözlüğü, durum örnekleri).
- **Kritik işlemlerde onay özeti (11.3):** etkilenen kişi/kayıt sayısı ve zorunlu gerekçe (ders iptali, iade, hak düzeltme, ödeme reddi, yetki değişikliği, ders tamamlama).
- **Öğrenci:** Ders Bul (4.5 kart alanları, çakışma uyarısı), hak seçimi (6.3), randevu iptali (4.8), paket ekranı (6.2), destek talebi (4.13), kayıt sihirbazı (4.1, veli zorunluluğu, mevcut telefon uyarısı).
- **Öğretmen:** ana sayfa (7.9), program, yoklama, katılım girilmeden tamamlama engeli, "Dersi yapamadım" akışı (4.7, 4.9).
- **Veli:** öğrenci değiştirici (birden fazla çocuk), takip ve bilgilendirme odaklı sayfalar, ödeme, izinler.
- **Kullanılabilirlik iyileştirmeleri (v3.1):**
  - Mobilde tablo satırları sütun etiketli kartlara dönüşür (yatay kaydırma yok).
  - Takvim hafta görünümü: ders süresi kadar uzayan bloklar (45/60/90 dk), çakışanlar yan yana, "şimdi" çizgisi, açılışta bugünün saatine kaydırma, boş saate tıklayınca o saat için ders sihirbazı. Ders sihirbazında tekrar (8 haftalık seri), iptalde "sadece bu ders / seri" kapsamı.
  - Ctrl+K genel arama: sayfa, öğrenci, öğretmen, ders ve ödeme no.
  - Düşük riskli işlemlerde (randevu onayı, paket aç/kapa, şablon aç/kapa, not, saat değişikliği, yayınlama) onay yerine 6 saniyelik "Geri al". Kritik işlemlerde onay özeti korunur.
  - **Toplu işlem (v3.2):** Tablolarda satır ve "görünenleri seç" kutuları, yapışkan işlem çubuğu. Finans › Ödemeler (onayla, hatırlat, CSV), Borçlar (hatırlat), Randevular (onayla, reddet, hatırlat), Öğrenciler (duyuru, ödeme hatırlat, CSV), Dersler (yayınla, hatırlatma gönder, iptal). Uygun olmayan kayıtlar atlanır ve sayısı bildirilir; riskli toplu işlemlerde etkilenen kayıt listesi ve gerekçe istenir, düşük riskli olanlarda "Geri al" vardır. Rol yetkisine göre (örn. Destek) eylemler gizlenir.
  - **Kalıcılık (v3.2):** Veri, giriş yapılan rol, sekmeler, filtreler, seçimler ve yarım kalan sihirbaz taslakları tarayıcıda saklanır; sayfa yenilenince kaldığın yerden devam edilir. Profil menüsü ve giriş ekranındaki "Demo verisini sıfırla" ile başlangıç verisine dönülür. (Gerçek üründe bu, sunucuda saklanacak.)
  - Henüz yapılmayanlar: bekleme listesi, takvime ekle, ikon seti, kontrast iyileştirmesi, destek taleplerinde toplu işlem.
- **Belgeyle çakışma:** Belge ana vurgu için "mavi veya indigo" öneriyor. Ürün sahibi mavi istemediği için mavisiz Bento paleti korundu. Ürün sahibi onayladı: mavi/indigo kullanılmayacak (belgedeki öneriden bilinçli sapma).
- **Belgede açık kalanlar:** Bölüm 14'teki kararlar prototipte Ayarlar > Ürün kararları sekmesinde "Bekliyor / Karar verildi" olarak izlenir.

### Mobil (iOS ve Android)
Mobil, web'in eksiksiz eşi olacak (yönetim dahil, aynı veri ve kurallar). Ayrıntılı plan: `MOBIL_PLAN.md`. Prototipte yapılanlar: telefon dokunma alanları (44 px), iOS yakınlaştırma engeli, güvenli alan payı, takvimin telefonda günlük açılması ve ay noktası özeti, kurulabilir manifest ve simge, kaydırılabilir sekmeler ve alt gezinme. `tasarim/prototip-v3/mobil.html`: web ve iPhone/Android çerçevesi yan yana, canlı eşitlenen önizleme (birinde yapılan değişiklik diğerinde görünür). Teknik karar (onaylandı): tek arayüz kodu (duyarlı web + PWA + Capacitor mağaza paketi). Bu, Bölüm 15'teki "native mobil Faz 4" planını değiştirir: mobil artık web ile birlikte gelir (PWA), mağaza paketi sonra eklenir.

## 17. Sıradaki Adım
Prototipi gözden geçir, değişiklik listesi çıkar. Sonra kodlamaya (Faz 0) geçiş: kurulum (Node.js, PostgreSQL), proje iskeleti, roller, giriş.
