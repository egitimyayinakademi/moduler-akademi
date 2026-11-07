# Faz 1 gereksinimleri: ders ve randevu

Sahip: product-architect. Tarih: 2026-11-07. Dal: `faz-0-temel`. Durum: tasarım turu, kod yok.
Dayanak: PLAN v5 (2-7, 14, 15), MOBIL_PLAN 0, kararlar 04, 08, 09, QA raporu 07, prototip v3. Etiketsiz kural kaynaktan gelir; **[ÖNERİ]** bu belgenin önerisidir, **K-n** bölüm 10'daki kullanıcı kararıdır. [KARAR] maddesi değiştirilmedi.
Dilim: **1A** dikey dilim için şart, **1B** Faz 1 içinde sonra gelir, pilotu tek başına durdurmaz.

## 1. Bağımlılık: hak nereden gelir (soru a)
| Seçenek | Artı | Eksi | Sonuç |
|---|---|---|---|
| A. Faz 1'de hak denetimi yok, Faz 2'de eklenir | En az iş | Randevu akışı yeniden yazılır; PLAN 14 hak testleri Faz 2'ye kayar; iptal test edilemez | Ret |
| B. Faz 1'e üretimde "elle hak ver" ekranı | Elle deneme kolay | İki kişi onayını (karar 04/7) dolanan kalıcı kapı; Faz 2 işi öne çekilir | Ret |
| **C. Harcama Faz 1'de, kaynak test tohumu** | Tek randevu kodu; hak yarışı şimdi sınanır; `paket.hak_defteri` (0004) hazır | Faz 1 sonunda üretimde hak verilemez; zaten pilot Faz 2 sonunda başlar | **Öneri (K-1)** |

- **Hak kaynağı:** Yalnız geliştirme ve test tohumu: `paket_tanimi` + `ogrenci_paketi` + `verildi` satırı. Mevcut betik kalıbı gibi üretim ortamını reddeder. Üretimde hak veren uç veya ekran Faz 1'de **yok**.
- **Faz 1'e giren defter işlemleri:** `kullanildi` (randevu anında; karar 03/A-2: düşüm ayırmadır), `iade` (hak iadesi), `telafi`. Para etkisi yok, `tutar_kurus` boş. Ödeme ve finans akışına dokunulmaz.
- **Faz 2'de kalanlar:** paket tanımı ve satış, `verildi` üretimi, dekont, ödemeden önce yer tutma, para iadesi, hak düzeltme, aktarım, fark, `acilis`, `sure_sonu`, Paketlerim.
- **Dikey dilim testi:** kurs → öğretmen → ders yayını → öğrenci kaydı → tohum hak → randevu → son kontenjan yarışı → yoklama → tamamlama → defter ve ekran tutarlılığı. Web ve mobil genişlikte e2e; iptal dalı ve ders iptali dalı ayrı senaryo.
- **Hak yokken:** Randevu oluşmaz, `HAK_YOK` döner. Metin: "Bu ders için geçerli hakkın yok. Yönetimle görüş." Faz 2'de satış ve yer tutmaya bağlanır.

## 2. Rol bazında akışlar
- **Planlama, Yönetici, Süper:** Branş, kurs ve öğretmen tanımla → uygunluk gir → takvimde boş saatten ders aç → çakışmayı gör → yayınla → gerekirse öğrenci adına randevu → iş listesinden min altı ve yoklaması eksik dersleri izle → gerekirse ders iptal et.
- **Destek:** Öğrenci kaydı aç, veli bağla → takvimi gör → öğrenci adına randevu al veya süre içinde iptal et. Ders açamaz ve iptal edemez. **Finans:** Takvim, randevu ve öğrenciyi görür, bu fazda işlem yapmaz.
- **Öğretmen:** Bugün ve programını görür → derse girer → yoklama → dersi tamamla, ya da "Dersi yapamadım". Yalnız kendi dersleri; öğrencinin adı ve yaş sınıfı. Telefon, veli, paket, ödeme ve doğum tarihi görmez.
- **Öğrenci (13+):** Ders Bul → düşecek hakkı görür → randevu al → Randevularım → süre içinde "Hakkımı geri ver" → ders saatinde "Derse katıl".
- **13 yaş altı ve veli:** Girişleri pilotta yok, işlemleri yönetim yapar (MVP-A). Veli paneli ve çocuk adına randevu Faz 3.

## 3. Gereksinimler
Tüm yazmalar sunucuda yetkilendirilir, denetime yazılır; hata `{kod, parametreler}`. Web ve mobil işlev eşittir, düzen ayrıdır. Kayıt gereksinimleri (G-24...G-27) bölüm 7'de. Mobil, canlı veri ister; önceden okunan program ve bağlantı çevrimdışı salt okunur görünür (PLAN 5), yazma düğmesi kapanır.

| No, dilim | Kim | Ne yapar | Koşul ve ortak ölçüt | Web ölçütü | Mobil ölçütü |
|---|---|---|---|---|---|
| G-01 1A | `kurs.duzenle` | Branş ve kurs ekler, düzenler, pasifleştirir. Kurs: ad, branş, varsayılan tür, süre, min, max | Kurs bir branşa bağlıdır. Ad branş içinde tekildir. Geçmişi olan silinmez. Pasif kurs sihirbazda çıkmaz, açılmış ders sürer | Branşa göre gruplu tek sayfa, yan panelde form | Gruplu katlanır liste, FAB, alt sayfada form |
| G-02 1A | `ogretmen.duzenle` | Öğretmen açar: ad, e-posta, cep, branşlar, sabit oda bağlantısı; davet üretir; günceller; pasifleştirir. Var olan personele öğretmen rolü ekler | Telefon zorunlu ve tekil. Davet kuralı karar 09 ile aynı. En az bir branş. Gelecek dersi olan öğretmen pasifleşemez, dersler listelenir. Bu servis B-43, B-49, B-56 kapanmadan yazılmaz | Liste + yan panel; davet bağlantısı bir kez gösterilir, "Kopyala" | Liste + tam ekran form; davet bağlantısı alt sayfada, "Paylaş" |
| G-03 1B | `ogretmen.duzenle` (öğretmen salt okur) | Haftalık uygunluk aralıkları girer, tek güne izin ekler | Yalnız yönetim girer [KARAR]. Uygunluk dışı ders **uyarıdır**, gerekçeyle geçilir [ÖNERİ]: akademide tek seferlik anlaşma olağandır | Hafta ızgarasında sürükleyerek seçim | Gün listesi, güne saat aralığı ekleme alt sayfası |
| G-04 1A | `takvim.duzenle` | Ders oturumu açar: kurs, öğretmen, tarih, saat, süre (45/60/90), tür, min, max, rezervasyon kapanışı, bağlantı modu; taslak ya da yayın | Kurs varsayılanları dolu gelir; yalnız o branşta yetkin öğretmen seçilir (sert kural). Bireyselde min=max=1. Geçmiş zamana ders açılmaz. Min > max reddedilir. Yayında bağlantı çözülmelidir. İsteğe bağlı: aynı işlemde öğrenci ekle (özel ders için) | Tek sayfa form + canlı özet; takvimde boş hücre tarih ve saati doldurur. Adım yok, en çok 5 alan elle seçilir | Tam ekran, sabit alt düğmeli 3 adım: ders, zaman, yayın. Taslak yazdıkça saklanır. Takvimde boş saate dokunma doldurur |
| G-05 1A | Sistem | Çakışmayı denetler | Aralık `[başlangıç, bitiş)`, iptal edilen hariç, taslak dahil. **Öğretmen çakışması aşılamaz** (`OGRETMEN_CAKISMA`, veritabanı düzeyinde). **Öğrenci çakışması** randevuyu reddeder (`OGRENCI_CAKISMA`). Yanıt çakışan ders adı ve saatini taşır (öğrenciye yalnız kendi dersi) | Özette ve alan yanında satır içi | Adımın üstünde sabit şerit; düğme çakışma varken kapalı |
| G-06 1A oluşturma | `takvim.duzenle` | Haftalık seri açar: 2-16 hafta | Her oturum bağımsız satır + seri kimliği. Önizleme her tarihi gösterir, çakışan tarih seçimden çıkarılır, kalanı tek işlemde oluşur. Seride toplu saat değişimi ve toplu iptal 1.1 (toplu işlemler) | Sihirbaz özetinde tarih tablosu | Tam ekran tarih listesi, satır başı anahtar |
| G-07 1A | `takvim.duzenle` | Taslağı yayınlar; yayındaki dersin saatini, öğretmenini, max'ını değiştirir | Saat ve öğretmen: dersten 24 saat önceye kadar serbest, sonrası gerekçeyle istisna. Max, mevcut randevunun altına inmez. Randevu varken tür değişmez. Etkilenen öğrenci listesi önizlenir; çakışan öğrenci ayrı işaretlenir. Ders "Planlama değişti" olur, `iptal_sonu` yeniden hesaplanır. Öğrencinin itiraz yolu bölüm 5 | Yan panelde önce/sonra + etkilenenler | Alt sayfada önce/sonra, etkilenenler katlanır |
| G-08 1A | `takvim.goruntule` | Takvimi gün ve hafta görünümünde izler, süzer: öğretmen, kurs, durum | Durum renk + simge + metin. Başka istemcideki değişiklik yenilemede görünür; SSE 1B | Hafta ızgarası varsayılan, sol menü; süzgeçler satır içi | Gün şeridi + gün ajandası varsayılan, hafta yatay kaydırma; filtre alt sayfası ve çipler |
| G-09 1B | `takvim.goruntule` | Ay görünümü | Salt okunur günlük ders sayısı; güne dokununca gün görünümü | Ay ızgarası, gün başına sayı | Noktalı ay özeti |
| G-10 1A | Sistem, `takvim.goruntule` | Min ve max uygular, min durumunu gösterir | Max dolunca randevu kapanır. Son yer yarışında tek kazanan, diğerine `KONTENJAN_DOLU`. İptal yeri açar. Min altı ders kontrol saatine gelince iş listesine düşer; **otomatik iptal yok** (Faz 3) | Ders satırında sayı/min/max | Ajanda satırında sayı; iş kuyruğu kartı |
| G-11 1A | `takvim.duzenle` | Tek dersi iptal eder | Başlamadan veya yapılamadıysa. Gerekçe zorunlu. Önizleme: etkilenen öğrenci ve telafi sayısı. Her randevu için `telafi` satırı aynı işlemde; tekrar çağrı ikinci telafi yazmaz. Sonrasında elle arama listesi (K-9) | Onay paneli, sonra "Etkilenenler" listesi (yetkiye göre telefon) | Alt sayfa onay, sonra liste; telefona dokununca arar |
| G-12 1A | Öğrenci (`randevu.kendi.olustur`) | Açık dersleri bulur, randevu alır | Ders yayında, kapanış geçmemiş, yer var, geçerli hak var, çakışma yok, hesap aktif. Hak: uyan haklar içinde bitişi en yakın [KARAR]; ders başlangıcı hakkın bitişinden önce olmalı. Öğrenci düşecek hakkı görür, MVP'de değiştirmez. Çift gönderim tek randevu ve tek `kullanildi` üretir (tekil anahtar). Ücretsiz iptal süresi çoktan geçmiş derste onay özeti "Bu randevu iptal edilemez" der | Süzgeçli liste + yan panel onay özeti; bağlantı randevudan önce görünmez | Gün başlıklı ajanda, tek dokunuş "+", alt sayfa onay, "Ders bul" FAB |
| G-13 1A | `randevu.duzenle` | Öğrenci adına randevu alır | G-12 kuralları aynı, 13 altı dahil. Hak ve çakışma atlanmaz. Denetim yapanı ve öğrenciyi yazar [KARAR] | Ders ayrıntısında öğrenci arama + özet | Tam ekran arama + özet |
| G-14 1A | Öğrenci (`randevu.kendi.iptal`), `randevu.duzenle` | Süre içinde iptal: "Hakkımı geri ver" | `now < iptal_sonu` ve durum Onaylandı. `iade` +1, özgün bitiş korunur. Süre dışı `IPTAL_SURESI_GECTI`. Para iadesi seçeneği bu ekranda **yok** (04/15). Aktarım ve fark Faz 2 | Satırdan yan panel: kalan süre, hak özeti, tek onay | Alt sayfa, tam genişlik "Hakkımı geri ver" |
| G-15 1A | `randevu.istisna` | Süre dışı iptal veya "Katılmadı" için istisna hak iadesi | Gerekçe zorunlu, denetim, `iade` nedeni istisna. Tek kişi mi iki kişi mi: K-4 | Randevu ayrıntısında ikincil eylem + önizleme | Alt sayfada ikincil eylem + önizleme |
| G-16 1A | `takvim.duzenle`, `ogretmen.duzenle`; öğretmen kendi kaydı [ÖNERİ] | Bağlantı girer: sabit oda (öğretmen) ya da derse özel | Özel varsa özel geçerlidir [KARAR]. Yalnız `https://`. Sabit oda değişince gelecek derslere yansır. Sunucu bağlantıyı yalnız şunlara verir: dersin öğretmeni, `takvim.goruntule`, Onaylandı randevulu öğrenciye dersten 30 dk önce başlayarak [ÖNERİ]. Bağlantı denetim ve günlüğe yazılmaz | Ders ayrıntısında "Derse gir", yeni sekme | Tam genişlik "Derse katıl", dış uygulama; açılmadan önce kalan süre |
| G-17 1A | Öğretmen (`oturum.kendi.goruntule`) | Bugün ve programını, ders ayrıntısını görür | Yalnız kendi dersi; başka ders kimliği 404. Kayıt: ad + yaş sınıfı. Yetki sızıntı testi (PLAN 14). Ders notu ve materyal Faz 1'de yok | Hafta programı + bugün listesi | Gün ajandası, kartta "Derse gir" ve "Yoklama" |
| G-18 1A | Öğretmen (`yoklama.kendi.gir`) | Yoklama girer: Katıldı, Geç katıldı, Katılmadı | Ders başladıktan sonra, bitişten `katilim.girme_sure_saat` saate kadar. Bekleme süresi yok [ÖNERİ]: gereksiz engel. Listede yalnız aktif randevular. Her seçim saklanır, tamamlanana kadar değişir. "Hepsi katıldı" kısayolu yalnız işaretler | Liste, satır başı üç seçenek, eksik sayısı | Öğrenci başına üç büyük düğme, "Hepsi katıldı", altta sabit "Dersi tamamla" |
| G-19 1A | Öğretmen; `yoklama.duzenle` | Dersi tamamlar | Tüm katılım girilmeden olmaz (`KATILIM_EKSIK`, eksik adlar). Onay özeti. Randevular Tamamlandı veya Katılmadı olur. Hak satırı **yazılmaz**, hak randevuda düşmüştür. Öğrencisiz ders tamamlanabilir | Sağ blokta özet + onay | Tam ekran özet + onay |
| G-20 1A | Öğretmen (`oturum.kendi.yapamadi`) | "Dersi yapamadım" bildirir | Kendi dersi; tamamlanmamış; dersten önce ya da yoklama penceresinde. Gerekçe zorunlu, önizleme. Ders iptal olur, katılım "Öğretmen yapamadı", telafi otomatik, iş listesine düşer (K-8) | Ayrıntıda tehlikeli ikincil düğme, onay paneli | Alt sayfa onayı, kaza dokunuşunu önleyen konumda |
| G-21 1A | `yoklama.duzenle` | Eksik yoklamayı girer, tamamlanmış yoklamayı düzeltir | Gerekçe zorunlu, denetim. Süre geçince öğretmen yazamaz, iş listesine düşer; ders "Tamamlandı" sayılmaz [KARAR]. Katıldı ↔ Katılmadı hak değiştirmez; hak için G-15 | Ders ayrıntısı, satır içi düzeltme | Yoklama ekranı aynı düzen, gerekçe alt sayfası |
| G-22 1A | Personel (`takvim.goruntule`, `randevu.goruntule`) | Genel Bakış iş listesini görür: yoklaması eksik, min altı, yapılamadı, planı değişti | Worker gerekmez, sorgu. Yetkisiz kalem görünmez. E-posta veya mesaj yok | Tek sütun liste, satırdan derse | İş kuyruğu kartları, büyük eylem |
| G-23 1A | Öğrenci; `randevu.goruntule` | Randevularını görür, telafiyi kullanır | Faz 0 sahte verisi gerçek uca bağlanır. Telafi hakkı Ders Bul'da hak listesinde bitişiyle görünür, aynı branş ve tür, öğretmen serbest | Yaklaşan ve geçmiş listesi | Günlere ayrılmış satırlar + alt sayfa |


## 4. Durum makineleri (PLAN 6 sözlüğü)
**Ders oturumu.** Sözlüğün 8 durumu ekranda aynen kalır. [ÖNERİ, veri mimarı görüşüyle] Saklanan çekirdek durum dörttür; kalanı türetilir, böylece iptal sonrası "Kontenjan doldu" elle geri alınmaz.
| Saklanan | Geçiş | Kim, koşul |
|---|---|---|
| `taslak` → `yayinda` | Yayınla | `takvim.duzenle`; çakışma yok, bağlantı çözülmüş |
| `yayinda` → `taslak` | Yayından al | Randevu 0, ders başlamamış |
| `yayinda` → `tamamlandi` | Tamamla | Öğretmen ya da `yoklama.duzenle`; başlamış, katılım tam |
| `taslak`, `yayinda` → `iptal` | İptal, yapılamadı | G-11, G-20. Geri dönüş yok; taslak silinmez, iptal edilir |

Gösterim önceliği: İptal edildi > Tamamlandı > Devam ediyor (`başlangıç ≤ şimdi`, tamamlanmamış) > Kontenjan doldu (grup, sayı = max) > Kesinleşti (sayı ≥ min) > Rezervasyona açık. Taslak ayrı. **Planlama değişti** ek rozettir (`plan_degisti_at`), ders başlayınca düşer. Bitişi geçmiş tamamlanmamış ders "Devam ediyor" + "Yoklama bekliyor" görevi taşır; sözlüğe yeni durum eklenmez.

**Randevu.** Onay bekliyor Faz 1'de üretilmez (K-3); Faz 2 yer tutma da bunu kullanabilir, tasarım kapalı değildir.
| Geçiş | Tetik | Hak defteri |
|---|---|---|
| (yok) → Onaylandı | G-12, G-13 | `kullanildi` -1 |
| Onaylandı → İptal edildi | G-14 süre içi, G-15 istisna | `iade` +1 |
| Onaylandı → Telafi bekliyor | Ders iptali, yapılamadı, plan itirazı | `telafi` +1, bitiş = şimdi + `telafi.gecerlilik_gun` |
| Onaylandı → Tamamlandı | Tamamlama; Katıldı, Geç katıldı | Yok |
| Onaylandı → Katılmadı | Tamamlama; Katılmadı | Yok, hak düşmüş kalır [KARAR] |
| Katılmadı → İptal edildi | G-15 istisna | `iade` +1 |
| Telafi bekliyor → İptal edildi | O telafiyle yeni randevu alınınca (bağ tutulur); hak süresi dolunca Faz 2 işi | `kullanildi` -1 yeni randevuda |

Aynı derse iptalden sonra yeniden randevu **yeni satır** olur (`hak_defteri_randevu_kullanim_uq`). Ders + öğrenci başına tek aktif randevu.

**Katılım.**
| Değer | Kim yazar | Hak |
|---|---|---|
| Katıldı, Geç katıldı, Katılmadı | Öğretmen, `yoklama.duzenle` | Düşmüş kalır. Geç katıldı yalnız rapor farkı [ÖNERİ]; Katılmadı için prototipteki "telafi talebi" PLAN'la çelişir, kalkar |
| Öğretmen yapamadı, Akademi iptal etti | Sistem | Telafi |
| Öğrenci önceden iptal etti | Sistem | Hak iadesi |

Son üçü elle seçilemez. Girilmemiş katılım boş durumdur, sözlük değeri değildir.

## 5. İptal, telafi, ayar: Faz 1'e düşen kısım
| Ayar | Faz 1 kullanımı | Kural |
|---|---|---|
| `iptal.ucretsiz_sure_saat` | Tüketir | [ÖNERİ] Randevu anında `iptal_sonu` hesaplanıp yazılır: öğrenci gördüğü süreye tabidir, ayar değişimi eski randevuyu etkilemez. Saat değişirse yeniden hesaplanır |
| `telafi.gecerlilik_gun` | Tüketir | Telafi anında bitiş satıra yazılır |
| `katilim.girme_sure_saat` | Tüketir | Öğretmen penceresi ve iş listesi; anlık okunur |
| `min_katilimci.kontrol_saat` | Yalnız iş listesi eşiği | Otomatik iptal Faz 3. "İptal süresinden uzun" kuralı aynen sürer |
| `hatirlatma.saat`, `hak.bitis_bildirim_gun` | Okunmaz | Faz 3. Hak süresi yanma işi Faz 2; Faz 1'de süresi geçen hak yalnız kullanılmaz |

- **Plan itirazı:** Öğretmen veya saat değiştiyse öğrenci, ders başlayana kadar `iptal_sonu` geçmiş olsa da vazgeçer; sonuç **telafi** olur (PLAN 5 öğretmen değişikliği; saate genişletme [ÖNERİ]). Web: Randevu ayrıntısında "Bu değişiklik bana uymuyor". Mobil: alt sayfada aynı eylem.
- **Telafi eşleşmesi:** Aynı branş ve tür, öğretmen serbest. Telafi dersi süre dışı iptal edilemez, gelinmezse düşer. Telafi tabana girmez (Faz 2 iade formülü bunu bilmelidir).
- **Geri al ve bildirim:** Hak üreten işlemde "Geri al" değil onay özeti var. Tek ders iptali yeniden doğrulama istemez (PLAN 3 yalnız toplu iptali sayar). Bu fazda otomatik bildirim gönderilmez. Olaylar outbox'a yazılırsa Faz 3 açılışında eski olay gönderilmemelidir (backend).

## 6. İzin eşlemesi
Mevcut anahtarlar değişmez. Yeni anahtarlar `yetki.ts` + migrasyon birlikte eklenir, kararlar K-5.
| İşlem | Anahtar | Roller |
|---|---|---|
| Takvim, ders, randevu okuma | `takvim.goruntule`, `randevu.goruntule` (var) | Beş personel rolü |
| Ders aç, düzenle, iptal | `takvim.duzenle` (var) | Süper, Yönetici, Planlama |
| Öğrenci adına randevu, süre içi iptal | `randevu.duzenle` (var) | Süper, Yönetici, Planlama, Destek |
| Süre dışı istisna | **`randevu.istisna`** | Süper, Yönetici |
| Kurs, branş düzenleme | **`kurs.duzenle`** | Süper, Yönetici, Planlama |
| Öğretmen okuma | `ogretmen.goruntule` (var) | Süper, Yönetici, Planlama, Destek |
| Öğretmen, uygunluk düzenleme | **`ogretmen.duzenle`** | Süper, Yönetici, Planlama |
| Yönetim yoklaması | **`yoklama.duzenle`** | Süper, Yönetici, Planlama |
| Öğrenci kaydı; doğum tarihi okuma | `ogrenci.duzenle`; `ogrenci.tam` (var) | Süper, Yönetici, Destek; Süper, Yönetici |
| Veli bağlama | `veli.baglanti` (var) | Süper, Yönetici, Destek (04/11) |
| Veli okuma | `veli.goruntule` (var), `veliKaydiniFiltrele` | Süper, Yönetici, Destek açık; Finans maskeli (K-10) |
| Öğretmen kendi dersi | `oturum.kendi.goruntule`, `yoklama.kendi.gir` (var), **`oturum.kendi.yapamadi`**, **`ogretmen.kendi.baglanti`** | Öğretmen; sahiplik serviste |
| Öğrenci kendi | `randevu.kendi.*`, `hak.kendi.goruntule` (var) | Öğrenci; sahiplik serviste. Veli için yeni anahtar yok, Faz 3 |

## 7. Öğrenci ve veli kaydı: asgari ekran (soru b)
**Sınır:** Yalnız randevu alınabilecek kişiyi oluşturmak. Satış sihirbazı ve CSV'nin gerçek aktarımı Faz 2, veli paneli Faz 3. Ön koşul (QA 07): B-43, B-49, B-55, B-56.
| No, dilim | Kim | Ne yapar | Koşul ve ortak ölçüt | Web ölçütü | Mobil ölçütü |
|---|---|---|---|---|---|
| G-24 1A | `ogrenci.goruntule` | Öğrenci arar, ayrıntı görür: profil, randevular, veli, salt okunur hak bakiyesi | Prototipin 8 sekmesi yok. Doğum tarihi yalnız `ogrenci.tam`; diğerine yaş sınıfı. Telefon Finans ve Planlama'ya kapalı [ÖNERİ] | Liste + yan panel | Liste + tam ekran, üç bölüm tek kaydırma |
| G-25 1A | `ogrenci.duzenle` + `veli.baglanti` | **Tek form** yeni öğrenci: ad, soyad, doğum tarihi, KVKK onayı alındı + tarih; yaş sınıfına göre alanlar açılır | 18 altı veli olmadan kayıt tamamlanmaz [KARAR]. Yaş sunucuda hesaplanır. Ad + soyad + doğum tarihi aynıysa uyarı. Kayıt ödeme veya randevu değildir. KVKK işareti [DOĞRULA] | Tek sayfa form, yaş sınıfı canlı | Tam ekran, 2 adım: kişi, veli/hesap |
| G-26 1A | `veli.baglanti` | Veli bağlar: **telefonu tam eşleşmeyle arar**; varsa bağlar, yoksa ad, soyad, telefon, ilişki ile açar. Detaydan ikinci veli ekler, bağı kapatır | Telefon zorunlu, e-posta isteğe bağlı; Faz 3 girişi için istenir. Hesap `davet_bekliyor`, **davet üretilmez**. En fazla 2 veli; ikinci veli gerekçe ister; her bağlama denetimde (04/11). Yazma listeleme yapmaz, hesap türü sızmaz | Form içi arama satırı | Form içi arama, sonuç alt sayfası |
| G-27 1A | `ogrenci.duzenle` | Öğrenci hesabı ve davet: 13-17 ve 18+; telefon veya e-posta düzeltir | Bağlantı bir kez gösterilir, personel elle iletir; WhatsApp yok. Düzeltme yeniden doğrulama ister, açık oturum ve kodları kapatır (B-43) | Ayrıntıda "Davet oluştur", "Kopyala" | Alt sayfa, "Paylaş" |

- **Yaşa göre:** 13 altı hesapsız (`girissiz`), veli zorunlu, randevu yönetim adına. 13-17 hesaplı (telefon K-2), veli zorunlu, randevu kendi veya yönetim. 18+ hesaplı, telefon zorunlu, veli yok.
- **Veliler menüsü:** Asgari arama listesi; `veliKaydiniFiltrele` kullanılır, uçta alan seçimi tekrarlanmaz (karar 09). Ayrı veli detayı yok, öğrenciye geçer.
- **Yaş dönümü:** 18'e girince veli yetkisi her istekte yaşla hesaplanır, [KARAR] böylece worker olmadan sağlanır. `0002` yorumu ("otomatik kapanmaz") PLAN 4 ile çelişir: veri mimarı düzeltir. 13'e giren öğrenci yönetim iş listesine "hesap açılabilir" olarak düşer.
- **Parola sıfırlama:** Faz 1 dışında ama öğrenci hesabıyla kaçınılmaz ihtiyaç olur; pilot engeli (QA 07 madde 8), Faz 2 sonundan önce kapanmalı.

## 8. Telefonu olmayan 13-17 yaş öğrenci (soru c, B-55)
Bugün: telefon zorunlu ve tekil (04/14, `0005`), veli numarasıyla öğrenci açılamaz, telefonsuz giriş 401. Oturum web'de 14, mobilde 30 gün: kod her açılışta istenmez.
| Seçenek | Artı | Eksi |
|---|---|---|
| 1. Kendi numarası zorunlu | Kod değişmez, en temiz güvenlik | Numarası olmayan öğrenci programını ve bağlantısını göremez; yönetime yük; 13-14 yaşta yaygın olabilir |
| **2. Kendi numarası yoksa kod birincil velinin telefonuna** | Tekil indeks ve hesap modeli temiz kalır; öğrenci hesabı [KARAR] korunur; veli girişten haberdar olur; oturum süresi sayesinde kod seyrek | Ayrı evde veli gecikme yaratır; 18'de kendi numara gerekir; kod metni hangi hesap için olduğunu söylemeli (çocuk adı yazmadan); veli numarasına hesap başı kota şart; `0011` kontrolü ve `SmsKodGonderici` değişir |
| 3. Öğrenci hesabında tekilliği gevşet, veli numarası yazılsın | Kod akışı aynı | Telefon kimlik olmaktan çıkar, B-46 türü çakışmalar büyür, veri kirlenir, kurtarma ve arama belirsizleşir |
| 4. Telefonu yoksa girişsiz kalsın | Kod değişmez, `girissiz` hazır | "13-17 kendi hesabıyla" [KARAR] ile çelişir; veli paneli Faz 3 olduğu için öğrenci ders bağlantısına hiç ulaşamaz |
| 5. Velide kod + cihaz hatırlama | Sürtünme en az | Her girişte kod [KARAR] değişir; biyometri ve cihaz güveni 1.1 işi |

**Öneri: Seçenek 2.** Kod hedefi: öğrencinin numarası varsa o, yoksa birincil velininki; ikinci veli hedef değildir. Veli bağı kapanırsa kod gidemez, giriş 401, hesap yönetim iş listesine düşer. 18'e girmeden iş listesinde uyarı. Yalnız 13-17 için geçerli. Kullanıcı kararı K-2.

## 9. MVP kesimi (soru d)
Liste tek parti için büyük. Sıra öneriyorum; PLAN kapsamından hiçbir şey çıkarılmıyor, yalnız K-3 davranış kesiyor.
| Parça | Öneri | Gerekçe |
|---|---|---|
| Kurs, öğretmen + yetkinlik, tek ders, takvim gün + hafta, çakışma, min/max, randevu + hak, iptal + telafi, bağlantı, öğretmen programı, yoklama, tamamlama, öğrenci kaydı | **1A, kesilmez** | Dikey dilim ve PLAN 14 |
| Seri oluşturma | **1A, kesmeyin** | Akademi programı haftalıktır; 8 dersi tek tek girmek asıl sürtünme. Maliyeti küçük: bağımsız satırlar |
| Seride toplu değişiklik, toplu iptal | 1.1 | PLAN'da toplu işlemler 1.1; tek tek yapılır |
| Grubun kalan derslerine tek hamlede kayıt | K-7 | Gerçek ihtiyaç, kapsam eklenir |
| Ay görünümü, öğretmen uygunluğu, SSE anlık eşitleme | 1B | Ay salt okunur; çakışma derslerden denetlenir, uygunluk uyarı katmanıdır; yenileme tutarlılığı bozmaz |
| Manuel onay modu | **Faz 2 ile, pilotta otomatik** (K-3) | Ayar anahtarı yok; onay kuyruğu ister; bildirim olmadan öğrenci beklediğini bilmez |
| Ders notu, materyal, ders kaydı | Sonra veya 1.1 | Çekirdek dışı |
| Öğrenci "Ders Bul" | 1A kalsın; zaman sıkışırsa ilk ertelenecek ekran | Yönetim adına randevu dilimi taşır, ama öğrenci yarışı burada sınanır |

## 10. Kullanıcıya sorulacak kararlar
| No | Soru | Seçenekler | Önerim | Gerekçe |
|---|---|---|---|---|
| K-1 | Hak harcama, hak iadesi ve akademi telafisi Faz 1'e alınsın mı? (PLAN 15 iptal/telafiyi Faz 2'de sayıyor) | a) Evet, kaynak test tohumu; b) Faz 2'de | a | Randevu iki kez yazılmaz. Para iadesi, hak düzeltme ve iki kişi onayı Faz 2'de kalır |
| K-2 | Telefonu olmayan 13-17 yaş öğrenci nasıl girer? | Bölüm 8, 1-5 | 2: kod birincil veliye | Karar 04/14'ün dar istisnası; öğrenci hesabı korunur |
| K-3 | Manuel randevu onayı pilotta olsun mu? | a) Pilotta yalnız otomatik; b) Faz 1'de ikisi | a | PLAN "onay modu" der, ama bildirim yokken öğrenci beklemede kalır |
| K-4 | Süre dışı istisna hak iadesi iki kişi onayı ister mi? | a) Tek kişi + gerekçe + denetim, Süper/Yönetici; b) İki kişi | a | PLAN 4/5 "denetim kaydıyla" der; karar 04/7 para iadesi ve hak düzeltmeyi kapsar. Karar 04/7'nin bu okuması sizden onay ister |
| K-5 | Öğretmen ve kurs kaydını kim düzenler? Matris yalnız "görüntüle" diyor | a) Süper, Yönetici, Planlama; b) Süper, Yönetici | a | Uygunluk ve program Planlama'nın işi, matris boşluğu kapanır |
| K-6 | Paket hakkı hangi derste geçer? | a) Branş + tür (bireysel/grup); b) Yalnız tür; c) Kurs + tür | a | Akademide matematik paketi fiziğe geçmez, kursa bağlamak gereksiz kısıt olur |
| K-7 | Öğrenci grubun kalan derslerine tek hamlede yazılabilsin mi? | a) Faz 1B'de, yalnız yönetim, her ders için ön izleme; b) 1.1; c) Öğrenci de | a | Tek tek randevu hem yönetimi hem öğrenciyi yorar. Hak baştan bağlanır, iptal ders bazında sürer |
| K-8 | "Dersi yapamadım" yönetim onayı olmadan telafi üretsin mi? | a) Hemen, gerekçe + denetim; b) Yönetim onayı | a | Ders olmadı; öğrenciyi bekletmek hak ekranını yanıltır. Risk: yanlış bildirim, yönetim iş listesinden görür |
| K-9 | Pilotta iptal ve saat değişikliği öğrenciye nasıl ulaşır? Otomatik bildirim MVP-B'de | a) Etkilenenler listesiyle elle arama, ekranda rozet; b) Kritik olaylar için SMS'i öne çek | a, ölçek büyükse b | Plan değişmez. Ancak bu pilot için bilinçli kabul edilmeli: ders iptali otomatik duyurulmaz |
| K-10 | Veli iletişim alanı: Destek açık, Finans maskeli doğru mu? (karar 09 varsayımı, QA 07 madde 12) | a) Evet; b) Finans da açık | a | Veri asgarisi; tahsilat Faz 2'de gerektirirse tek satır |

## 11. Ön koşullar ve notlar
- **Hesap açan servisten önce:** B-43, B-49, B-55, B-56 kapanır. Yaş sınıfı adları `shared/yas.ts` ile `kisi.yas_sinifi()` arasında farklı (`13_alti` / `yas_13_alti`): hizalanmalı.
- **Veri mimarı:** Çekirdek durum modeli; öğretmen çakışması için `EXCLUDE` kısıtı; `iptal_sonu`; `hak_bakiye` görünümü `sum(adet)` ile telafinin kendi bitişini ayıramaz, oysa telafi paket süresini aşabilir: kullanılabilir hak tanımı ve randevu → kaynak satır bağı gerekir. 0004'te FK'siz `randevu_id` burada bağlanır.
- **Backend:** Randevu yazması idempotent ve tekil anahtarlı (karar 08 rota kuralı: yanıtta kişi verisi yok). `clock_timestamp()` tuzağı kapanış ve kontenjan denetimlerinde geçerli. Süre karşılaştırması sunucu saatiyle, `Europe/Istanbul`.
- **UI/UX:** Mobil yoklama ve iş kuyruğu öncelikli. Prototipin "Ürün kararları", "Durum örnekleri" ve "Katılmadı → telafi talebi" metinleri alınmaz.
- **QA:** Son kontenjan, çift gönderim, hak tükenmesi yarışları; öğretmen için öğrenci alanı sızıntısı; yabancı ders ve öğrenci kimliği; süre sınırında iptal; ders iptali ile eş zamanlı randevu; `https://` dışı bağlantı; koyu ve açık tema. Bağlantı zamanı kuralı yanıt gövdesinde sınanır, arayüzde değil.
- **Lider:** K-1, K-3 onaylanırsa PLAN 15 ve 2 metni güncellenir. Faz 0 Randevularım `model.ts` durumları PLAN 6 adlarına geçirilir.

## Özet
1. Hak harcaması, hak iadesi ve akademi telafisi Faz 1'e; kaynak üretimde değil test tohumunda. Üretimde elle hak verme kapısı açılmaz.
2. Para iadesi, hak düzeltme, satış, yer tutma, aktarım ve fark Faz 2'de kalır.
3. Faz 1 kaydı: tek formlu öğrenci kaydı, telefonla veli bağlama, öğrenci daveti; 13 altı girişsiz, işlemler yönetimde.
4. B-55 önerisi: numarası olmayan 13-17 öğrencide kod birincil veliye gider (K-2).
5. Seri oluşturma kesilmez; ay görünümü, uygunluk ve SSE 1B; manuel onay pilotta yok; toplu seri işlemleri 1.1.
6. Pilotta otomatik bildirim yok: iptal ve saat değişimi elle aranır, bu bilinçli kabul edilmeli (K-9).
7. Matriste öğretmen ve kurs düzenleme izni boş; dört yeni personel anahtarı öneriliyor (K-5).
8. Kullanıcıdan 10 karar bekleniyor; hesap açan kod B-43, B-49, B-55, B-56 kapanmadan başlamaz.
