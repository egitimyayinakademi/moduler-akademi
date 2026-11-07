# Tur 1 — Ürün Mimarı raporu

Kaynaklar: CLAUDE.md, PROTOKOL.md, PLAN.md (v4), MOBIL_PLAN.md. [KARAR] maddelerine dokunulmadı; itirazlar "Kullanıcı onayı bekliyor" olarak işaretli.

## 1. Mevcut durum (özet)
- Ürün tanımı net: tek akademi, canlı dersler, 4 ana rol + 4 personel rolü, web=mobil eşitliği, iyzico + havale, WhatsApp.
- Akış ve durum sözlüğü olgun (randevu/ders/ödeme/paket/katılım durumları, iptal ve telafi kuralları, doğruluk testleri Bölüm 14).
- Zayıf kalan yer: kural boşlukları (aşağıda), MVP kesiminin büyüklüğü, rol matrisinin yalnız personeli kapsaması.

## 2. Çelişkiler ve tutarsızlıklar (PLAN içinde)
| # | Çelişki | Öneri |
|---|---|---|
| C1 | **Rol sayısı:** CLAUDE.md "yönetici/öğretmen/öğrenci/veli" (4); PLAN Bölüm 3 personel için 5 ayrı rol (Süper yön., Yönetici, Finans, Planlama, Destek). | 4 "ana rol" = kullanıcı tipi; personel rolleri yönetici tipinin alt şablonları. Metinde bu ayrımı yaz. |
| C2 | **Hak seçimi:** "birden fazla paket varsa bitişi en yakın olan düşer" [KARAR] ile Bölüm 4.3 "öğrenci hangi hakkın kullanılacağını görür". | Varsayılan otomatik (en yakın bitiş); öğrenci sadece *görür*, MVP'de değiştiremez. Seçtirmek 1.1. |
| C3 | **Ders kaydı:** Bölüm 2'de 1.1 [ÖNERİ], Bölüm 5/13'te [KARAR] ama fazlarda yok. | Karar içeriği korunur; teslim zamanı 1.1 (rıza metni KVKK [DOĞRULA] ister). Fazlar tablosuna yaz. |
| C4 | **Kısmi ödeme:** MVP'de yok, ama durum sözlüğünde "Kısmi ödeme" var; finansta "Borçlar" ekranı var. | MVP'de "Kısmi ödeme" durumunu gizle; "Borçlar" = "Bekleyen"in aynısı olduğundan birleştir. |
| C5 | **Destek talepleri:** 1.1; ama yönetim menüsü, mobil rol listeleri ve matris MVP gibi sayıyor. | MVP menü/matris "Destek talebi" satırını 1.1 işaretle; rol "Destek/Danışman" MVP'de yalnız öğrenci+bildirim yetkisiyle. |
| C6 | **MOBIL_PLAN Bölüm 11 bayat:** karanlık tema, çevrimdışı kapsam, 13 yaş altı politikası PLAN'da karara bağlanmış, mobil planda hâlâ "açık". | Lider onayıyla MOBIL_PLAN'da kapatılsın. |
| C7 | **İptal seçenekleri:** "iade / aktarım / fark ödeyerek geçiş" — "iade" hakka mı paraya mı? | Aşağıda K1. |
| C8 | **Giriş:** "şifre + ayrıca WhatsApp/SMS kodu" her girişte mi? | K9. |

## 3. Eksik kurallar (karar/spesifikasyon gerektiren boşluklar)
1. **Hak "ayırma" ile "tüketim" ayrımı yok.** Hak defteri türleri: verildi/kullanıldı/iade/telafi/aktarım/fark/düzeltme. Randevu alınınca hak ayrılmalı (rezerve), ders tamamlanınca tüketilmeli; yoksa "hak iki randevuda harcanmaz" garantisi zorlaşır. Eklenmesi gereken türler: *ayırma, serbest bırakma, tüketim, süre sonu yanma, açılış bakiyesi (CSV içe aktarım)*. → data-architect.
2. **Paket kapsamı eşleşmesi:** paket "kapsam" alanı var, kural yok. Bireysel paket grup dersine, A branşı paketi B branşına, öğretmen-özel paket başka öğretmene geçer mi? Öneri MVP: hak = (kurs/branş + bireysel|grup) çifti; öğretmen kısıtı yok.
3. **Ödeme beklerken yer tutma:** hak yoksa "paket/ödeme" yönlendirmesi var, kontenjan tutulur mu belirsiz. Öneri: önce ödeme/hak, sonra randevu; yer tutma yok (sadelik), iyzico'da kısa (10-15 dk) tutma 1.1. Kullanıcıya açık mesaj: "Ödeme sonrası yer kalmayabilir".
4. **İade formülü zemini:** "ders başı değer = paket fiyatı ÷ ders sayısı" — liste fiyatı mı, indirimli ödenen mi? Öneri: **ödenen tutar ÷ ders sayısı**. Telafi hakları iade tabanına girmez.
5. **Fark ödeyerek geçiş** hesabı (iki dersin ders başı değer farkı) ve kimin fiyatına bakıldığı tanımsız.
6. **Telafi zincirleri:** telafi dersini öğrenci geç iptal ederse? (Öneri: normal hak gibi düşer.) Telafi aynı kurs/branş ve aynı öğretmen mi? (Öneri: aynı branş, öğretmen serbest.) 60 gün dolunca? (Yanar, 7/1 gün uyarı kuralı geçerli.)
7. **Yoklama düzeltme:** öğretmen girdikten sonra yanlışı kim, ne zamana kadar düzeltir? Öneri: öğretmen 24 saat penceresinde düzeltir, sonrası yalnız yönetim; düzeltme hak defterine **ters satır** olarak yazılır.
8. **Bireysel derste öğrenci gelmedi:** öğretmen ne kadar bekler, "Katılmadı" ne zaman girilebilir? Öneri: ders başlangıcı + 10 dk (ayarlanabilir).
9. **"Geç katıldı" hak etkisi:** Öneri: hak düşer (katıldı sayılır), yalnız rapor ayrımı.
10. **Min kontrolü kenar durumu:** ders 24 saatten yakın bir zamana planlandıysa/yayınlandıysa min kontrolü ne zaman çalışır? Öneri: yayında anında değerlendir, min yoksa "kesinleşmedi" uyarısı yönetime; otomatik iptal yalnız kontrol zamanı gelecekteyse.
11. **Askıya alma / dondurma:** durum "Askıya alındı" var, kural yok (kim, süre uzar mı). Öneri MVP: yalnız yönetim, bitiş tarihi uzatma ayrı gerekçeli işlem.
12. **Deneme dersi / ücretsiz ilk ders:** akademilerde yaygın, planda yok. Öneri: yönetimin tanımladığı 0 TL "Deneme" paket türü (yeni mekanizma yok).
13. **Cayma hakkı / mesafeli satış** (iyzico ile online satış): 14 gün cayma, hizmet ifası başlamışsa orantılı iade, ön bilgilendirme formu. [DOĞRULA] hukuk; iade formülüyle çakışabilir, MVP öncesi netleşmeli.
14. **Yaş geçişleri:** yalnız "doğum yılı" yaş sınırı için yetmez (13/18 sınırı yıl içinde). Öneri: **tam doğum tarihi**; 13 ve 18 yaş dönümünde otomatik görev: yönetime "hesap aç / veli bağını gözden geçir" uyarısı.
15. **Aynı kişi birden çok rolde** (yetişkin öğrenci + çocuğunun velisi, öğretmen + veli): tek hesap, çok rol, rol değiştirici. Plan "kullanıcı, rol" diyor ama çoklu rol belirtmiyor.
16. **Hesap oluşturma/davet:** MVP'de yönetim kaydı açıyor; öğrenci/veli ilk şifre ve doğrulama nasıl kuruyor (davet bağlantısı WhatsApp ile, ilk girişte şifre belirleme + kod)? Tanımsız.
17. **İkinci veli:** ödeme yetkisi, iade alıcısı, randevu yetkisi kimde? Öneri: iki veli eşit görünürlük; ödeme yapan kayıtlı kişi iade alıcısı.
18. **Fatura/makbuz:** MVP'de ne üretilecek ([DOĞRULA] mali müşavir). Öneri MVP: "ödeme makbuzu" (bilgi amaçlı) + muhasebe için tahsilat dışa aktarma; e-arşiv entegrasyonu sonra.

## 4. Rol-yetki matrisi — eksikler
- PLAN matrisi yalnız 5 personel rolü ve 11 alanı kapsıyor. Eksik: Öğretmen/Öğrenci/Veli sütunları; eksik alanlar: Öğretmenler, Veliler, Kurslar/Branşlar, Raporlar, Yoklama, Ders kaydı, İçe aktarım, Denetim kaydı görüntüleme, Dekont dosyası.
- **Önerilen kural özeti (salt satır; tam matris Tur 3 çıktısı):**
  - Öğretmen: yalnız kendi oturumları ve o oturumların katılımcı **ad/yaş/not**'unu görür; **telefon, paket, ödeme, veli bilgisi görmez**; yoklama girer, "yapamadım" bildirir; müsaitliği göremez/giremez (yönetim girer [KARAR]).
  - Öğrenci (13-17 ve 18+): kendi randevu/hak/ödeme geçmişi; ödeme 13-17'de veli yapar, 18+ kendi.
  - Veli: yalnız bağlı çocuk(lar); 13 altı adına randevu al/iptal/öde, 13+ için salt takip + ödeme [KARAR]; veli 13+ öğrenci randevusunu **iptal edebilir mi?** AÇIK, öneri hayır (öğrenciye bildirim).
  - Finans ve Yönetici iade onayı ikisi de "düzenle": **iade/hak düzeltmede oluşturan ≠ onaylayan** ve eşik üstü tutarda Süper yönetici (ikili onay), küçük akademide kaygı yaratırsa eşik ayarla; denetim kaydı zaten zorunlu.
  - Süper yönetici: en az 2 kişi (sahip + yedek) ve yedek kurtarma yolu; 2FA yönetimde zorunlu [ÖNERİ] → SMS yerine TOTP/WhatsApp kodu da seçenek (SMS maliyeti ve SIM kaçırma).
- Özel rol MVP'de yok; matris editörü MVP'de yalnız hazır roller arasında satır bazlı aç/kapa. Her rolün mobil web ile **aynı** yetkisi (zaten ilke).

## 5. MVP / 1.1 sınırı — değerlendirme ve öneri
**Sorun:** MVP "Faz 0-4" olarak ürünün büyük kısmı: 4 rol paneli, 14 yönetim ekranı, iyzico + havale + WhatsApp + SMS + e-posta, CSV içe aktarma, ayrı web ve mobil tasarım, koyu tema, PWA, 3 rapor. Hedef/bütçe/ölçek [AÇIK]; tek geliştirici ortak (Claude). Risk: Faz 3-4'ün ucu açık kalması.

**Öneri: MVP içinde iki dilim** (kapsam eklemeden, sıralama):
- **MVP-A (Faz 0-2: "pilot"):** ders planlama, randevu, hak defteri, paket, iyzico + dekont, iptal/telafi/iade, yoklama, 4 rol paneli, manuel kayıt, **WhatsApp tekli bildirim + hatırlatma**, CSV içe aktarma. Pilot burada başlar.
- **MVP-B (Faz 3-4):** min kontrolü otomatik iptal, bildirim merkezi, 3 rapor, yedek kanal zinciri, güvenlik/yük testi, tam canlı.
Gerekçe: min-otomatik iptal ve bildirim zinciri yönetim elle yaparken pilot çalışır; hak/ödeme doğruluğu ise pilotun olmazsa olmazı.

**Ekran sadeleştirme (kullanıcıya az işlem ilkesi):**
- Finans 6 alt sayfa → MVP'de 4: *Bekleyen (dekont+ödeme kontrol), Ödemeler, İadeler, Öğrenci hesabı*. "Genel bakış" ana sayfaya, "Borçlar" Bekleyen'e.
- "Veliler" ayrı menü → Öğrenciler içinde sekme (1.1'de ayrı). "Kurslar ve Branşlar" → Ayarlar altına katla (nadir kullanım). Yönetim ana menü 14 → ~10.
- Raporlar MVP: günlük ders, tahsilat, bekleyen ödeme (PLAN'la uyumlu) + "açılış hak bakiyesi" (içe aktarım doğrulama raporu, yeni ve önemli).
- Başarı ölçütleri tanımlanmamış: pilot için 4 metrik öner — ders başına doluluk, no-show oranı, dekont onay süresi, yönetimin elle düzelttiği kayıt sayısı.

## 6. İş akışları — önerilen sadeleştirilmiş şekil
- **Öğrenci iptali (K1):** süre içinde tek adım: "Hakkın iade edildi" (hak bakiyesine döner, **orijinal bitiş korunur**). Sonra "başka derse geç" doğal akış (yeni randevu). "Fark ödeyerek geçiş" yalnız hedef ders daha pahalı pakete bağlıysa görünür. **Para iadesi ayrı akış** (finans talebi); öğrenciye iptal ekranında para iadesi seçeneği sunulmaz → hata yüzeyini azaltır. [KARAR metni değişmiyor; yorumdur → Kullanıcı onayı bekliyor: "iade" ifadesinin hak iadesi mi para mı olduğu]
- **Akademi/öğretmen iptali:** telafi hakkı otomatik; öğrenciye tek bildirim: "Telafi hakkın tanımlandı, ders seç" + derin bağlantı. Para iadesi talebi her zaman mümkün (öğrenci isterse finansa düşer).
- **Telafi:** durum "Telafi bekliyor" → randevu alınınca kapanır; 60. gün yanar. Aynı branş, öğretmen serbest.
- **Ödeme:** webhook doğrulanmadan hak yok [KARAR]; havale: ara durumlar (eksik/uyuşmazlık/yanlış hesap) yönetimde birleşik "dekont inceleme" kuyruğu.
- **Yoklama:** 24 saat içinde; girilmezse yönetici uyarısı; düzeltme ters satırla.
- **Kayıt:** MVP'de yönetim tek ekranda (satış sihirbazı) kişi + veli + paket + ödeme; davet WhatsApp'ı ile şifre/kod kurulumu.

## 7. Web / mobil kabul ölçütü taslağı (örnek, tüm akışlar için aynı biçim)
- **Öğrenci iptali:** Web: randevu satırından "İptal et" → yan panelde süre özeti ve onay. Mobil: alt sayfa, tek büyük "İptali onayla" + 6 sn geri al. İkisinde: hak bakiyesi anında güncellenir, bildirim gider, denetim kaydı yazılır.
- **Dekont onayı:** Web: tablo + yan inceleme paneli. Mobil: iş kuyruğu kartı, dekont fotoğrafı tam ekran, biyometrik yeniden doğrulama.
- **Yoklama:** Web: oturum detayında liste; Mobil: öğrenci başına 3 büyük düğme + "Hepsi katıldı" + sabit "Dersi tamamla".
(Diğer akışlar Tur 3 gereksinim paketinde aynı biçimde.)

## 8. Riskler
| Risk | Etki | Öneri |
|---|---|---|
| MVP şişkinliği | Gecikme, pilot yok | MVP-A/B dilimleme, ekran sadeleştirme |
| Hak defteri semantiği (ayırma/tüketim yok) | Çift harcama, bakiye tutarsızlığı | Tür kümesini genişlet; data-architect + QA ile Tur 2 |
| Cayma/iade hukuku belirsiz | İade formülü yeniden yazılır | Hukuk görüşmesi MVP-A'dan önce [DOĞRULA] |
| Yaş (yalnız yıl) | Yanlış 13/18 sınıflaması | Tam doğum tarihi |
| 2FA SMS maliyeti ve her girişte sürtünme | Kullanıcı şikâyeti, maliyet | Yeni cihaz + hassas işlemde kod; yönetimde TOTP |
| Ölçek [AÇIK] | Sunucu/kuyruk boyutu | Pilot sayılarını (öğrenci/öğretmen/günlük ders) kullanıcıdan iste |
| Öğretmen "Katıldı"ya dayalı hak düşümü | İtiraz/anlaşmazlık | Yoklama düzeltme ve itiraz penceresi, ters satır kaydı |

## 9. Diğer uzmanlara notlar (Tur 2 için)
- **data-architect:** hak defteri tür kümesi (madde 3.1), tam doğum tarihi, çoklu rol, süre sonu yanma görevi, açılış bakiyesi.
- **backend:** idempotent webhook ve hak ayırma transaction'ı; yaş dönümü zamanlanmış görevi.
- **ui-ux:** 3 adımlık iptal yerine tek adım (K1), finans 4 alt sayfa, menü 10 öğe.
- **qa-security:** ters satır testleri, veli izolasyonu (13 altı adına işlem), öğretmen veri sınırı (telefon görmez), ikili onay.

## 10. Lider/kullanıcıdan beklenen kararlar
1. "İptalde iade" = hak iadesi mi? (K1 yorumu) 2. İkili onay eşiği (iade). 3. Ölçek ve pilot tarihi. 4. Hukuk: cayma/iade. 5. Yaş için tam doğum tarihi.
