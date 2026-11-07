# Faz 1 Tur 2: Frontend Developer

Okunanlar: PROTOKOL, CLAUDE.md, karar 04, `faz1/01`, `03`, `02` (3, 5-8, 15), `apps/web/src` (ui, yerlesim, defineScreen, api, personel, randevu, parity), `pwa/sw-sablon.js`, e2e. Satır ve süre tahminleri ölçüm değildir. Kod yazılmadı. "Lider kararı" Tur 3'e açık.

## İtirazlar

**İ-1. İtiraz edilen karar:** `03` bölüm 6, 7, 8 ve L1'in `01` ile ayrışan kapsamı (`HakSecimi`, "Başka derse geç", "Onay bekleyen", iki dallı hak gösterimi, 15 dk).
- Sorun ve gerekçe: (a) `HakSecimi` + "Değiştir", G-12 "MVP'de değiştirmez" ve `02` bölüm 5'teki sunucu seçimiyle çelişir. (b) "Başka derse geç" `03`'te korunuyor; G-14 aktarımı Faz 2'ye koyuyor, durum makinesinde yok. (c) K-3 a ise "Onay bekleyen" segmenti, "Onayla/Reddet" kartları ve "Talebiniz alındı" hiç çalışmayan kod olur. (d) L1'in "hak dönmezse gizle" dalı, K-1 a ile gereksizleşir. (e) Bağlantı `01`'de 30 dk, `03`'te 15 dk. (f) Hak yok metni `01`'de "sen", `03`'te "siz"; "Paketlere git" Faz 1'de ölü bağlantı.
- Kullanıcıya etkisi: Kullanılamayan düğme ve yanlış metin; web ve mobilde iki katı boşa kod.
- Alternatif öneri: Faz 1: salt okunur tek hak satırı; "Başka derse geç" yok (Faz 0 sahte eylemi kalkar); onay kuyruğu yazılmaz, yalnız durum etiketi ve sözlük kalır; hak dalı tek; dakika sunucudan gelir (İ-8). Metin hitabı soru 4 sonucuna bağlanır.
- Öncelik: Yüksek
- Lider kararı: bekliyor

**İ-2. İtiraz edilen karar:** `03` "11 ekran" kapsamı ve L4 (yoklama yolları "tanımsız").
- Sorun ve gerekçe: `01`'de 1A olan işlerin ekranı yok: G-22 Genel Bakış iş listesi; G-11 sonrası "Etkilenenler" arama listesi (K-9 buna dayanıyor); `01` bölüm 5 plan itirazı "Bu değişiklik bana uymuyor"; G-21 yönetim yoklaması ve düzeltme; G-15 "Katılmadı" istisnası; G-16 öğretmenin kendi bağlantısı; G-23 telafinin görünümü; bölüm 7 Veliler arama listesi. L3 ve L4 `01` yazılmadan önceki duruma göre kalmış.
- Kullanıcıya etkisi: Pilotun bilinçli kabul ettiği elle arama akışının ekranı olmaz; yoklaması eksik ders görünmez.
- Alternatif öneri: UI/UX Tur 3'te G-numarası → ekran tablosu verir; her 1A satırı için web ve mobil yeri yazılır. Gerekirse kısa belirtim yeter, yeni bileşen şart değil.
- Öncelik: Kritik (kodlamayı başlatmaz)
- Lider kararı: bekliyor

**İ-3. İtiraz edilen karar:** G-18 "Her seçim saklanır" ve `02` bölüm 8 "Her seçim yeni `surum`"; L6'nın açık sorusu.
- Sorun ve gerekçe: Dokunuş başına istek, kötü bağlantıda 8 öğrencide 8 hata yüzeyi, sıra yarışı ve anlamsız sürüm zinciri demektir. Yoklama tek karardır; hukuki anı "Dersi tamamla"dır. Bellekte durması ise yetmez: uygulama kapanırsa veri gider.
- Kullanıcıya etkisi: Öğretmen sınıfta/çıkışta bağlantı beklemez, girdisi kaybolmaz.
- Alternatif öneri: **Cihazda taslak + tek istek.** `localStorage`, anahtar `yoklama:{kullaniciId}:{oturumId}`, değer yalnız `randevuId → durum` ve o tamamlamanın Idempotency anahtarı; ad yok. Tamamlanınca, süre dolunca ve çıkışta silinir. `POST .../tamamla {randevu_surum, katilimlar[]}` tek işlem; `KATILIM_EKSIK` eksik kimlikleri döner, liste değiştiyse ekran tazelenir, girilenler korunur. İlk sürüm tamamlamada yazılır, düzeltme zinciri (`02` bölüm 8) aynen kalır. Bedeli: iki cihazda devam yok, telefon kaybolursa yeniden girilir, yönetim yarım girişi görmez. Bir randevu tek tek yazılmadığı için yönetim ile öğretmen yarışı `randevu_surum` ile çözülür. G-18 metni "cihazda saklanır" olur.
- Öncelik: Yüksek
- Lider kararı: bekliyor

**İ-4. İtiraz edilen karar:** `03` bölüm 0 sorgusu `(max-width:700px), (max-height:500px) and (pointer:coarse)` ve ekran başına "Yan çevirince" düzenleri.
- Sorun ve gerekçe: Sorun doğru teşhis edilmiş ama `max-height` görünüm yüksekliğine bağlı. Android WebView klavyede görünümü küçültürse (Capacitor'da kuvvetle olası, denenmedi) dokunmatik tablette yükseklik 500'ün altına düşer, klavye açılır açılmaz web görünümü sökülür, odak ve form gider. Ayrıca 8 ekranda ayrı yatay düzen, UI/UX'in tablette reddettiği "üçüncü tasarım"ın kendisidir. L6 "ağaç değişmez" der, ekran 1 "Hafta ızgaraya döner" der: bu ağaç değişimidir.
- Kullanıcıya etkisi: Tablette form yazarken ekran değişir, veri kaybı.
- Alternatif öneri: `mobilMi = genişlik ≤ 700 || (pointer:coarse && min(screen.width, screen.height) ≤ 500)`. `screen` klavyeden ve döndürmeden etkilenmez; telefon iki yönde de mobilde kalır. `abone`: iki `matchMedia` + `resize`. Sınır: 600-700 kısa kenarlı cihazlar dönünce yine düzen değiştirir, bu yüzden uzun formlar `saglayici` kalıbını sürdürür. Yatay kuralı **genel ve yalnız CSS**: `@media (orientation:landscape) and (max-height:500px)` mobil görünümlerde alt gezinme 48 px, `AltSayfa` sağda yarım. Ekrana özel yalnız ikisi: yoklama satırı ve sihirbazın iki sütunu. Klavye açıkken yatayda sabit alt çubuk gizlenir (yükseklik yok). Yatay Hafta ızgarası 1B'ye (İ-6).
- Öncelik: Yüksek
- Lider kararı: bekliyor

**İ-5. İtiraz edilen karar:** `03` bölüm 0 "Çevrimdışı: okuma önbellekten" (tüm ekranlar) ve G-16'yla birlikte çevrimdışı bağlantı.
- Sorun ve gerekçe: `sw-sablon.js` kuralı açık: çalışma anında `cache.put` yok, API önbelleğe girmez; MOBIL_PLAN "hassas veri önbelleğe alınmaz" diyor. Bugün ekranların tümü için çevrimdışı okuma yok ve öğrenci/telefon listesinin cihaza yazılması KVKK riskidir. Ders bağlantısını saklamak sunucunun zaman kuralını o cihazda anlamsızlaştırır.
- Kullanıcıya etkisi: Yönetici paylaşılan bilgisayarda öğrenci verisi bırakmaz; öğrenci ve öğretmen programını yine görür.
- Alternatif öneri: SW kuralı değişmez. 1A: ağ yoksa bellekteki son veri + "Bağlantı yok", yazma kapalı. 1B: yalnız öğretmen ve öğrencinin kendi programı (öğrenci adı yok) kullanıcı anahtarlı yerel kayıtta, çıkışta silinir. Bağlantı yalnız sunucu vermişse ve ders bitene kadar; QA ve lider onayıyla. Yönetim ekranlarında kalıcı önbellek yok.
- Öncelik: Yüksek
- Lider kararı: bekliyor

**İ-6. İtiraz edilen karar:** Takvimin 1A hacmi: yatay Hafta ızgarası, kaydırmayla gün değişimi, uygunluk taraması, Ay'da "3 satır + +2 daha".
- Sorun ve gerekçe: Uygunluk 1B olduğu için tarama ve "boş aralık" satırları 1A'da verisizdir. Ay `01`'de "günlük sayı", `03`'te satırlar: iki uç, iki hücre. Kaydırma hareketi iOS kenar geri hareketi ve dikey kaydırmayla çakışır; ok düğmeleri zaten var.
- Kullanıcıya etkisi: Planlama çekirdeği gecikmez; kaybedilen yalnız kolaylık.
- Alternatif öneri: 1A: web Hafta + Gün (öğretmen sütunu), mobil gün şeridi + Gün + ardışık Hafta. 1B: Ay (web ve mobil tek uç: gün başına sayı + sorun), uygunluk, yatay ızgara, kaydırma hareketi. Soru 2'de A'yı destekliyorum; G-08 metni de buna göre değişmeli.
- Öncelik: Normal
- Lider kararı: bekliyor

**İ-7. İtiraz edilen karar:** Çakışma kartındaki "Dersi aç" ve boş saat çipleri; G-05 mobil "düğme kapalı"; G-06 "satır başı anahtar".
- Sorun ve gerekçe: "Dersi aç" pencere içinde ikinci katman ister, `useOdakTuzagi` iç içe sınanmadı, form riske girer. Boş saat çipleri ayrı hesap ucu ister. G-05'teki kapalı düğme `03`'ün "pasif olmaz" ilkesiyle çelişir; `03` doğru. Satır başı anahtar, "Çakışanları atla" tek seçiminden pahalı ve hata açar. `istek` hata parametrelerinde yalnız düz metin ve sayı tutar: dizi sessizce düşer, seri listesi hata gövdesinde gelemez.
- Kullanıcıya etkisi: Az eylem, kayıpsız form; çakışan tarih, ders ve saat yine görünür.
- Alternatif öneri: **Yan etkisiz `POST /oturum/onizleme`** (200 + `cakismalar[]`, hata değil). Öğretmen, tarih, saat, süre, tekrar dolunca 400 ms sonra çağrılır; eski yanıt atılır (`AbortSignal`). "Kontrol ediliyor…" 300 ms'den uzun sürerse görünür, sonuç tek `aria-live="polite"` bölgesinde. Kayıtta `OGRETMEN_CAKISMA` düz parametre taşır; seride form korunur, önizleme yeniden çağrılır. Web sağ sütun, mobil adım 2 korunur. "Dersi aç" ve çipler 1B. Temiz sonuç düğmeyi kilitlemez, karar sunucuda.
- Öncelik: Yüksek
- Lider kararı: bekliyor

**İ-8. İtiraz edilen karar:** Kuralın istemcide türetilmesi: `01` bölüm 4 gösterim durumu, `03` "15 dk", iptal süresi, "doğum tarihi girilince sunucu yaş sınıfını döner".
- Sorun ve gerekçe: Web ve mobilde iki kez yazılan zaman ve yetki koşulu ayrışır; cihaz saati yanlışsa düğme yalan söyler. Yaş için ayrı uç ise doğum tarihini gereksiz ağa taşır; `packages/shared/yas.ts` hazır (`apps/web` bugün bu pakete bağlı değil, çalışma alanı bağımlılığı eklenir, dış kütüphane değil).
- Kullanıcıya etkisi: Süre sınırında tutarlı ekran; iki yerleşimde aynı davranış.
- Alternatif öneri (backend ile): Okuma yanıtlarında `sunucuSaati`; ders ve randevu satırında `eylemler[]`, `gosterimDurumu`, `iptalSonu`, `baglantiAcilisAt`. Öğretmen yanıtında öğrenci alanı olmaz, istemci süzmez. Yaş sınıfı form için istemcide `yasSinifi()`, kayıtta sunucu yeniden hesaplar. L7 kabul: tek `IPTAL_SURESI_GECTI`, `{saat}` ayardan; `{ders, tur, baslangic, bitis}` ISO, biçim istemcide.
- Öncelik: Yüksek
- Lider kararı: bekliyor

## Görüşler

**Takvim kütüphanesiz yazılır: evet.** Hazır takvimin web düzeninin mobilde ayrı çizilmesine, durum jetonlarına ve Türkçe metne katkısı az; FullCalendar'ın kaynak (öğretmen) sütunu hatırladığım kadarıyla ücretli sürümde (doğrulanmadı), o nedenle aday değil. Tahmini iş: saf `takvimMat` (hafta, gün aritmetiği, İstanbul) ve blok yerleşimi (çakışan sütunlar, süpürme) 150-200 satır + birim test; tek `ZamanIzgarasi` (Hafta ve Gün yalnız sütun tanımıyla ayrılır) 200-250; mobil gün şeridi + ajanda 150; toplam 1A yaklaşık 600 satır + test, kabaca Personel'in iki görünüm + çekirdeği kadar. Ay 1B'de +150. Sürükle-bırak olmaması asıl tasarruf.
`TarihSecici` ve `SaatSecici`: yerel `<input type=date/time>`, yeni takvim yazılmaz. Risk: masaüstü açılır takvimde mavi. `accent-color: var(--fill)` var, ama açılır pencereye etkisi Edge ve Chrome'da denenmedi; mavi çıkarsa UI/UX ile metin girişli küçük seçici konuşulur. Kuralı sessizce esnetmem.

**Hafta ızgarası erişilebilirliği.** Tam `role="grid"` (96+ boş hücre, gezinme) önermiyorum: maliyetli, ekran okuyucuda gürültülü.
- Her gün `role="group"` + ad; içinde zaman sıralı `<button>` bloklar, ad: "Salı 14:00-15:00, Fizik grup, Ayşe H., 5/8, Kesinleşti".
- Yalnız bloklarda dolaşan sekme: bir Tab ile ızgaraya girilir, ↑↓ aynı gün, ←→ komşu gün, Enter ayrıntı; ~40 satır. 60 ders 60 Tab olmaz.
- Boş saat tıklaması yalnız işaretçi kolaylığıdır, `aria-hidden` katman; klavye eşdeğeri "Yeni ders" (tarih ve saat alanı). "Şimdi" çizgisi `aria-hidden`.
- Kısa blok: 1 saat en az 56 px, 45 dk ad + simge; ayrıntı hover'da değil yan panelde. `pointer:coarse` iken blok en az 44 px.
- %200 yakınlaştırma 640 px'e düşer, mobil düzene geçer (içerik akışı sağlanır); durum yine `saglayici` ile korunur.
- Yoklama `radiogroup` için stillendirilmiş yerel `radio`: ok tuşu, boş başlama ve odak bedava gelir.
- Renk, simge ve metin birlikte; `soft` üstü "soluk metin" tamamlanan blokta AA altına inmemeli, `tokens.test` kapsamına eklenir. Yeni renk tonu gerekmiyor, mavi yok.

**Veri alma katmanı: gerekli, kütüphanesiz.** Personel'deki `canli` ref + `useState` kalıbı hızlı ‹ › ile eski haftanın yeni haftayı ezmesini engellemez, ekranlar arası tazeleme de vermez. `shared/sorgu.ts` (~120 satır): `useSorgu(anahtar, getir)`, önceki veriyi tutar ("ızgara yerinde kalır"), eski isteği iptal eder, bellek önbelleği + anahtar önekiyle `gecersizKil`, sekmeye dönünce tazeler. `useYazma`: niyet başına tek Idempotency anahtarı, yeniden denemede aynı anahtar. `istek` eklemeleri: `signal`, ek başlık, gerekirse `PATCH`. Bugün webde Idempotency başlığı hiç yok; API `config.idempotent` rotalarında zorunlu kılıyor. Kalıcı depolama yok (İ-5). 120 satırı aşar veya sonsuz liste gibi ihtiyaç doğarsa TanStack Query gerekçesiyle lidere gelirim; şimdi eklemem. Depo kalıbı yerine `features/x/api.ts` (Personel gibi); `depoBaglami` kalkar.

**Küçük altyapı notları (`03`'te görünmüyor).**
- Android geri tuşu: `AltSayfa` ve `AdimKabugu` geçmişe yazmıyor; geri tuşu sihirbazı terk eder. `useGeriIleKapat` (~30 satır) şart.
- Klavye üstünde alt düğme iOS'ta `visualViewport` ister (~30 satır).
- "Hafif titreşim" Capacitor aşamasına; 1A'dan çıkar.
- Rota: `/ogretmenler/:id`, `/dersler/:id/yoklama` için menü etkinliği şu an tam eşleşme, `Yakinda` da; değişir.
- Personel'in 377 satırlık tek kancası örnek alınmaz; sihirbaz, yoklama ayrı `reducer` + saf denetim.
- Ana paket bugün tek parça 357 KB (eski `dist`); takvim ve yönetim `React.lazy` olur. `parity.test` `typeof === "function"` beklediği için `lazy` nesnesine izin verecek şekilde gevşer, "ikisi farklı bileşen" kuralı kalır.

**Parity ve e2e yükü.** Personel kalıbı (iki yerleşim, ~490 satır e2e) 11 ekranda ~5000 satıra ve tek işçili, 6 GB makinede dakikalarca koşuma gider; bugünkü toplam 823. Öneri:
- Kural ve yerleşim hesabı birim testte; çekirdek kancalar sahte uçla Vitest'te.
- `e2e/ortak/`: metinler iki yerleşimde aynı olduğundan tek senaryo + küçük `surucu` (web/mobil farkı), iki projede koşar. Sahte uçla ekran başına tek ana yol + tek hata.
- Yerleşime özgü yalnız: yoklama 320 px, sihirbaz adımları, alt sayfa, yan panel.
- Gerçek API: yalnız dikey dilim, iptal dalı, ders iptali dalı (`01` bölüm 1).
- Üçüncü proje `mobil-yatay` 844x390: `tasmaYok` + sihirbaz, yoklama ve randevu onayında yön değişiminde durum korunur.
- `parity.test`: yeni her izinli ekran menü karşılığıyla listeye girer. `yardimci.genisligiAyarla` `pointer` ve `screen`'i de taklit eder; jsdom `screen` sıfır döndüğünden aksi hâlde yanlış sonuç riski var.

## Ekran sırası önerisi
Ön koşul: `01` bölüm 11 ve kullanıcı K-1, K-3, K-6 ile soru 2, 4, 6 (İ-1'i belirler).
0. Altyapı: `yerlesim`, `istek`, `sorgu`, geri tuşu, `Segment`, `YanPanel`, `AjandaListesi`, `AdimKabugu`, `SabitAltCubuk`, `Fab`, `DersDurumu`, `Doluluk`, durum sözlüğü.
1. Kurslar ve Branşlar.
2. Öğretmenler (uygunluksuz, Personel + Davet kalıbı; B-43, B-49, B-56 sonrası).
3. Sihirbaz + Dersler listesi ve ayrıntısı (takvim olmadan planlama çalışır).
4. Öğrenciler (asgari, B-55 kararıyla).
5. Randevular yönetim (öğrenci adına; dikey dilimin ilk kapanışı).
6. Öğretmen Bugün + Yoklama (mobil önce).
7. Ders Bul + Randevularım gerçek uca (son kontenjan yarışı).
8. Takvim Hafta ve Gün, öğretmen Program (salt okunur aynı ızgara).
9. Genel Bakış iş listesi, Etkilenenler, plan itirazı, yönetim yoklaması (İ-2 belirtimiyle).
10. 1B: Ay, uygunluk, yatay ızgara, kaydırma, kendi programı için yerel kayıt, SSE.
Her adımda web ve mobil birlikte biter; biri eksikse ekran kayıt edilmez (`defineScreen` zaten derlemeyi durdurur).
