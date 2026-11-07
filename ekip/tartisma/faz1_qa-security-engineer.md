# Faz 1 Tur 2: qa-security-engineer itirazları ve görüşü
Tarih: 2026-11-07. Dayanak: 01_gereksinim, 02_veri_modeli, 03_ekranlar, QA 07, PLAN 3-5 ve 14, karar 04; ayrıca salt okunur `0002`, `0004`, `0005`, `db/grants`, `ayar.ts`. Kod çalıştırılmadı, veritabanına bağlanılmadı; aşağıdaki hiçbir madde sınanmış değildir. Lider kararı alanları liderindir.

## İtirazlar
**İ-1. İtiraz edilen karar:** K-2 önerisi, kod birincil veliye (01/8). Sorun ve gerekçe: İki etkeni tek personele verir. Destek hem davet bağlantısını görür (G-27; QA 07: bağlantıyı gören parolayı önce belirleyebilir) hem `veli.baglanti` ile kendi numarasını birincil veli yapabilir (G-26, telefon doğrulanmıyor). Ayrıca 18'e girişte veli koduyla açılmış oturum (mobil 30 gün) açık kalır. Ekran 11 formunda e-posta yok, oysa giriş e-postayla: numarası olmayan öğrencinin giriş kimliği de eksik kalabilir. Kullanıcıya etkisi: Çocuk hesabı tek kişiyle ele geçirilebilir. Veli çocuğun parolasını bilirse "13+ öğrencide veli randevu alamaz" [KARAR] fiilen delinir, denetimde öğrenci görünür. Alternatif öneri: Seçenek 2'yi şu koşullarla kabul ediyorum. Koşullar sağlanmazsa önerim Seçenek 1. Ayrıntı bölüm K-2. Öncelik: Kritik Lider kararı: Kullanıcı onayı bekliyor
**İ-2. İtiraz edilen karar:** G-16 bağlantı kuralı ve 01/3 "bağlantı çevrimdışı görünür". Sorun ve gerekçe: (a) 01 "30 dk", 03/8 ve 03/9 "15 dk" diyor; test yazılamaz. (b) Sabit odada zaman kapısı erişim denetimi değildir: öğrenci linki bir kez alır, sonra iptal etse de saklar, o öğretmenin başka öğrencilerinin dersine girebilir. (c) Önbellekteki link sunucu kapısını, iptali ve çıkışı atlar. (d) `takvim.goruntule` linki Finans dahil beş role açıyor. (e) `^https://` denetimi herhangi bir siteye izin verir; öğretmen hesabı ele geçirilirse tüm öğrencilere sahte sayfa gider. Kullanıcıya etkisi: Reşit olmayanların canlı dersine yetkisiz kişi girebilir. Alternatif öneri: Bölüm "Ders linki". Oda tarafı için bekleme odası zorunlu olur (kullanıcıya kurulum notu, [DOĞRULA]). Öncelik: Yüksek Lider kararı: Bekliyor (15/30 için kullanıcıya tek soru yeter)
**İ-3. İtiraz edilen karar:** K-4 a, "karar 7'nin kapsamı dışında" okuması (01/10). Sorun ve gerekçe: Metinler çakışır: karar 04/7 "tüm iade ve hak düzeltmeleri, tutar fark etmez"; karar 04/5 ve PLAN 5 "yönetici istisna verebilir, denetim kaydıyla". İstisna, para da üretebilir: `iade` +1 kullanılmayan dersi artırır, Faz 2 iade formülünün tutarını büyütür. Tek kişi tabanı şişirir, iki kişi yalnız sonucu görür. G-15 ayrıca PLAN 3'ün yeniden doğrulamasını anmıyor. Kullanıcıya etkisi: İki kişi onayı dolaylı aşılır, kasa etkisi olur. Alternatif öneri: Bölüm K-4. Öncelik: Yüksek Lider kararı: Kullanıcı onayı bekliyor
**İ-4. İtiraz edilen karar:** K-8 a ve 01/4 "geri dönüş yok", K-D7 a. Sorun ve gerekçe: Hak üreten işlemi en dar yetkili rol, onaysız ve geri alınamaz yapıyor. G-20 yoklama girilmiş dersi engellemiyor: 8 kişilik ders yapılıp "yapamadım" denirse 8 telafi çıkar. Faz 2'ye kadar düzeltme yolu da yok. Kullanıcıya etkisi: Ücretsiz ders kaçağı; ele geçirilmiş öğretmen hesabı programı bir dokunuşla siler, geri alınamaz. Alternatif öneri: Bölüm K-8. Öncelik: Yüksek Lider kararı: Kullanıcı onayı bekliyor
**İ-5. İtiraz edilen karar:** K-9 a, "elle arama listesi". Sorun ve gerekçe: (a) Yetki kırığı: Planlama dersi iptal eder (G-11) ama telefon görmez (G-24), velide `veli.goruntule` yok; iptal eden arayamaz. (b) Liste iptal sonrası tek ekran; kimin arandığı izlenmez, ölçülemez. (c) G-07 + bildirim yok: saati değişen dersi kaçıran öğrenci "Katılmadı" olur, hakkı yanar, itiraz hakkından haberi olmaz. Kullanıcıya etkisi: Akademinin değiştirdiği saat yüzünden öğrenci hak kaybeder; PLAN 14 "ekranlar tutarlı" sağlansa da iş haksız. Alternatif öneri: Bölüm K-9. Öncelik: Yüksek Lider kararı: Kullanıcı onayı bekliyor
**İ-6. İtiraz edilen karar:** G-26 "telefon tam eşleşmesiyle bağla" ve G-25 doğum tarihi düzeltmesinin tanımsız olması. Sorun ve gerekçe: B-46 (`+55XXXXXXXX` ile `+90` + aynı rakamlar aynı anahtar) Faz 0'da Düşük'tü; artık yanlış aileye bağ üretir. Faz 3'te veli paneli açılınca o bağ başka çocuğun verisini gösterir. Doğum tarihini kim, nasıl düzeltir yazılmamış: `ogrenci.duzenle` (Destek, tarihi göremez) değer değiştirerek 18 altı veli zorunluluğunu ve 13 altı hesap yasağını aşabilir. Kullanıcıya etkisi: Çocuk verisi yanlış kişiye; yaş kuralları tek düzeltmeyle aşılır. Alternatif öneri: B-46 Faz 1 ön koşuluna geçer. Var olan veli bulununca Destek'e maskeli ad gösterilir ve teyit istenir; hesap türü sızmaz. Doğum tarihi düzeltmesi yalnız `ogrenci.tam`, yeniden doğrulama, gerekçe, denetim; sınıf değişirse iş listesi ve K-2 oturum kapatma tetiklenir. Öncelik: Yüksek Lider kararı: Bekliyor
**İ-7. İtiraz edilen karar:** K-1 "üretimde hak veren uç yok, kaynak test tohumu". Sorun ve gerekçe: Kural yalnız kod düzeyinde. `akademi_app` defterde her türe INSERT yetkili (`db/grants`), K-D2 telafi için üretim koduna `ogrenci_paketi` INSERT ekliyor: "hak verme" kapısının yarısı üretimde olur. Tohum korumaları (`NODE_ENV` boşsa kabul, yerel sunucu, ad) VPS'te localhost'tan koşulursa yalnız veritabanı adına dayanır. 0014'teki `TELAFI_*` tanımları üretime meşru girer; Faz 2 kataloğu `aktif` süzmezse 0 TL paket satılır. Kullanıcıya etkisi: Ödemesiz hak; Faz 2 iade tabanı kirlenir; pilotta düzeltmesi hak düzeltme gerektirir. Alternatif öneri: Bölüm Tohum. Öncelik: Yüksek Lider kararı: Bekliyor
**İ-8. İtiraz edilen karar:** 03/6 ve 03/7 hak seçimi ("Değiştir", "çoksa seçim") karşısında G-12 "MVP'de değiştirmez". Sorun ve gerekçe: İstemciden paket kimliği alan uç hem IDOR yüzeyi hem "en yakın bitiş" [KARAR] ihlali. Defter tetikleyicisi öğrenci uyumunu tutar ama seçim kuralını tutmaz. Kullanıcıya etkisi: Süresi yakın hak yanarken uzak hak harcanır; iade tutarı değişir. Alternatif öneri: `HakSecimi` salt okunur. Randevu gövdesinde `paket_id` ve `ogrenci_id` (öğrenci ucu) yok; ek alan 400. PLAN 4/3 "görür" der, yeterli. Öncelik: Yüksek Lider kararı: Bekliyor

## Kaynak sahipliği (ilk gerçek sınav)
Faz 0'da kaynak verisi ucu yoktu (QA 07 "Denenmeyenler"); izin anahtarı testleri sahipliği kanıtlamaz. `randevu.kendi.*` izni "başkasının randevusu" sorusuna cevap vermez.
- **Öğrenci:** Yabancı randevu, ders, hak, yoklama kimliği, bilinmeyenle bayt bayt aynı 404. Kimlik her zaman oturumdan. Yanıtta başka öğrenci adı, sayısı dışında kontenjan bilgisi, 23P01 `DETAIL` yok.
- **Öğretmen:** Yalnız `ogretmen_id` eşleşen ders, anlık: ders başka öğretmene geçince eski öğretmen hemen 404 alır, yoklama yazamaz. Alan beyaz listesi: ad + yaş sınıfı; telefon, veli, paket, `gerekce`, doğum tarihi yok. Beklenmeyen alan testte hata sayılır.
- **Veli:** Faz 1'de girişi yok, yani "yalnız çocuğu" uçta sınanamaz. İki sınav yapılır: tüm Faz 1 uçları veli oturumuna 403/404; RLS politikası (K-D3) gerçek PG'de iki aile, kapanmış bağ ve 18 yaş satırlarıyla. **Bu madde Faz 3'te yeniden açık sayılır, Faz 1'de "geçti" yazılmaz.**
- **Çok rollü hesap:** Personel + öğretmen: alan filtresi en genişi seçmemeli, kendi dersi dışına öğretmen yoluyla ulaşmamalı. Kendi randevusuna veya velisi olduğu öğrenciye yoklama, istisna, öğrenci adına randevu reddedilir.
- **Kapsam koruması:** Rota tablosundan otomatik üretilen matris: her uç × 8 kimlik (5 personel, öğretmen, öğrenci, anonim) × (kendi, yabancı, olmayan). Matriste olmayan yeni uç testi kırar. Tek servis politikası; RLS (K-D3 a'yı destekliyorum) ikinci kilit, kanıt yerine geçmez. `b`'ye düşülürse bu matris kapıdan çıkmaz.
- **Havuz:** `set_config(..., true)` sızıntısı: aynı bağlantıda ardışık iki aktör, işlem dışı sorgu boş döner.

## K-2: koşullar (seçenek 2 için)
1. Kod hedefini değiştiren her işlem (birincil veli değişimi, bağ kapatma, veli telefonu düzeltme) yeniden doğrulama + denetim ister, öğrencinin açık oturum ve kodlarını kapatır, iş listesine düşer. Davet üreten kişi aynı öğrencide hedef değiştiremez ya da işlem ikinci personel ister (kullanıcı kararı).
2. Oturum satırı `kod_kanali` (kendi/veli) taşır, denetime girer. 18 yaş günü (TR 00:00) `oturumCoz` veli kanalı oturumu reddeder, worker beklemez.
3. Hedef yalnız: yaş 13-17 + aktif birincil bağ + veli hesabı silinmemiş ve pasif değil + geçerli cep. Biri eksikse 07'deki aynı 401. İkinci veli asla.
4. Kota hesap başına **ve telefon başına**: üç çocuklu veliye bombalama yok. Kardeşin kodu başka hesapta geçmez.
5. Yanıt ve ekran veli numarasını, maskeli bile, göstermez (ayrı yaşayan aile, vasi). SMS'te çocuk adı yok; "öğrenci hesabı" ifadesi var.
6. Giriş kimliği çözülür: 13-17 için e-posta zorunlu mu, ekran 11 güncellenir. B-49 tetikleyicisi bu istisnayla tek koşulda yazılır. B-48 kapanır: aynı evde kod kolay, tek engel paroladır.
7. Parola sıfırlama (Faz 2) aynı hedef kuralını kullanır; veli numarasıyla sıfırlama **veliye tek başına hesap verir**, bu yüzden sıfırlama tasarımı K-2 ile birlikte onaylanır.
Karar 04/14 "hesapta telefon zorunlu" ile çelişir, dar istisna; KVKK görüşüne eklenir [DOĞRULA].

## K-4: görüş
Çelişki vardır, okuma kullanıcınındır. Önerim: a) tek kişi, iki sınırla. **Süre dışı, ders başlamadan** ve **Katılmadı** istisnası Süper/Yönetici + gerekçe + yeniden doğrulama + denetim; aktör öğrencinin kendisi veya velisi olamaz. Defterde istisna nedeni ayrı kod; Faz 2 iade önizlemesi "bu paketin N hakkı istisnadan geldi, kim verdi" gösterir ve iki kişi onayı bunu görür; aynı aktör için aylık sayaç iş listesinde. Kullanıcı bu önizlemeyi istemezse doğru seçenek b'dir.

## K-8: görüş
a) kabul, şu sınırlarla: katılım satırı girilmiş derste "yapamadım" reddedilir (`KATILIM_VAR`), yönetim yoluna gider. Yanlış bildirim için Faz 1'de geri alma yok (K-D7 a'yı destekliyorum, 04/7), ama bu kısıt kullanıcıya açıkça yazılır. Bir öğretmenin 30 günlük bildirim sayısı iş listesinde görünür. Randevu başına tek telafi: `kaynak_randevu_id` tekil, tekrar çağrı ikinci satır yazmaz. Telafi `randevu_id` + `iptal_id` zorunlu.

## K-9: görüş
a) yalnız pilot ölçeği küçükse kabul; ölçek hâlâ açık, sayı bilinmeden "uygun" diyemem. Koşullar: (1) Liste kalıcı iş kalemi, satır satır "arandı" ve kim, Destek ve Yönetici'ye de düşer; Planlama adı görür, numarayı göremez. 18 altında aranacak kişi veli, K-10 ile birlikte. (2) `plan_degisti_at` taşıyan derste "Katılmadı" iş listesine "istisna adayı" düşer. (3) Öğrenci ekranında rozet, Randevularım açılışında görünür metin. (4) Dersten 2 saatten az kala iptal, yönetime kırmızı kalem. **K-9'u bu haliyle ölçemezsem kapıdan geçirmem.**

## Ders linki
- Tek değer kullanıcı kararı; sunucu uygular, istemci saat kullanmaz. 30 dk kabul.
- Pencere: `[baslangic - 30 dk, bitis)`; `durum='yayinda'` ve randevu Onaylandı. İptal, telafi, ders iptali anında kapanır.
- Link ayrı uçtan: `GET .../baglanti`, `no-store`, SW dışı. Liste, ayrıntı, randevu yanıtı, idempotency kaydı, SSE, denetim, günlükte yok. Çevrimdışı gösterilmez: internet yoksa zaten derse girilemez; PLAN 5 "salt okunur önbellek" program için kalır.
- Personel: `takvim.duzenle` ve Destek ayrıntıda görür, Finans görmez. Okuma olayı denetime yazılır, değer yazılmaz. **Kullanıcı kararlarına eklenir: çocuk dersi linkine hangi personel erişir.**
- Host izin listesi (Zoom, Meet alanları), kullanıcı bilgili URL ve 500+ karakter ret; sabit oda değişimi denetimde, değer yok.
- Değişmez test: `iptal.ucretsiz_sure_saat` en az 1 (`ayar.ts`), pencere 30 dk: normal iptal kesişmez. **Kesişen yol plan itirazı:** G-07 sonrası link alınır, itiraz edilir, telafi gelir, link elde. Öneri: link alındıktan sonra gelen itiraz otomatik telafi üretmez, yönetim iş listesine düşer; link okuma zamanı bunun için randevuda tutulur.

## Tohum (K-1 kapısı)
- Tohum `scripts/` altında; `apps/`dan import edilmez, derleme çıktısında aranır. Ad izin listesi tam eşleşme (`akademi_dev`, `akademi_test`, `akademi_test_qa`); `NODE_ENV` boşsa da ret (Faz 0 betiğinden sıkı). Migrasyonda tohum hak yok.
- DB ikinci kilit: `tur='verildi'` Faz 1'de `akademi_app` için tetikleyiciyle kapalı, tohum ayrı rolle yazar; Faz 2 migrasyonu açar. `telafi` satırı `randevu_id`, `iptal_id` zorunlu; telafi paketi `kaynak_randevu_id` tekil ve bu kimlik gerçek, akademi iptal kaynaklı olmalı.
- Üretim kontrolü: dağıtım betiği `verildi` sayısı = ödeme bağlı sayısı (Faz 1'de 0), tohum kod öneki 0. Sahte Randevularım deposu ve geliştirme kullanıcıları derlemede yok (metin taraması). `yedek.mjs` çıktısı üretime yüklenmez (not).

## Faz 1 kabul testleri (kod öncesi yazılır, kırmızı başlar; 07'deki "kod testten önce" sorunu tekrarlanmaz)
**Ortak API (web ve mobil aynı uç, `tests/guvenlik/13_*`):** matris (yukarıda); G-01...G-27 izin eşlemesi 01/6 ile birebir; girdi kaçakları (min>max, 44 dk, geçmiş tarih, `javascript:`, 1 MiB, bilinmeyen alan) 400 ve 500 yok; hata yanıtında kişi yok; süre sınırları: `iptal_sonu` ± 1 sn, yoklama penceresi, kapanış, 24 saat, 18. yaş günü, 29 Şubat, Mart ve Ekim TR saatleri; defter ↔ randevu ↔ `kullanilabilir_hak` ↔ ekran her senaryo sonunda aynı sayı; saklı XSS (kurs, ad, gerekçe); `shared/yas.ts` ↔ `kisi.yas_sinifi()` aynı sınıf.
**Yarışlar (gerçek PG, `akademi_test_qa`, API ve DB iki katman; PGlite sayılmaz):**
| # | Senaryo | Geçme ölçütü |
|---|---|---|
| Y1 | Son yer, 100 paralel öğrenci | 1 başarı, 99 `KONTENJAN_DOLU`, 500 ve son kullanıcıya `40P01` 0, net hak -1 |
| Y2 | Aynı öğrenci aynı istek 10 paralel, aynı ve farklı anahtar | 1 randevu, 1 `kullanildi` |
| Y3 | Tek hak, iki farklı derse paralel | 1 başarı, `HAK_YOK`, bakiye eksiye düşmez |
| Y4 | İki hak, kilitliyken "en yakın bitiş" | Her koşumda en yakın paket, `SKIP LOCKED` yok |
| Y5 | Aynı öğrenci çakışan iki ders; aynı öğretmen çakışan iki ders | 1 başarı, doğru kod, DETAIL sızmaz |
| Y6 | Ders iptali + eşzamanlı randevu | İptal edilen derste aktif randevu 0; her satır tek telafi |
| Y7 | İptal + yoklama + tamamlama + "yapamadım" aynı anda | Tek son durum, tek defter sonucu |
| Y8 | Süre sonunda iptal, kilit bekletilerek | `clock_timestamp()` ile red, deterministik (`pg_locks`, 07 yöntemi) |
| Y9 | İptal çift tıklama, çift istisna, çift telafi | Net hak -1 veya 0, `harcama_no` değişmezi |
| Y10 | Saat değişimi + randevu; max düşürme + randevu | Öğrenci çakışmazsa geçer, max delinmez, kilitlenme 3 denemede biter |
| Y11 | Süreç ölür, aynı anahtarla yeniden deneme (B-20) | Hak iki kez düşmez, kullanıcı anlamlı yanıt alır |
| Y12 | Öğretmen değişimi + eski öğretmen yoklaması | Eski öğretmen 404, satır yok |
| Y13 | RR altında kontenjan ve bakiye; RLS altında kontenjan | 40001 yeniden denenir; sayım doğru |
**Web (Edge, 1280 ve 1024 px, açık ve koyu):** dikey dilim uçtan uca; yan panel odak ve klavye; takvim hafta ızgarası, boş hücre doldurma; sihirbaz çakışma kartı, sunucu reddinde form korunur; bağlantı penceresi öncesi DOM ve ağda link yok; yoklama `radiogroup` ok tuşu; yan panel açıkken süre dolunca düğme kalkar, sunucu reddi aynı metin; yetkisiz adres elle yazılınca erişim ekranı; mavi ton taraması; CSP gerçek derlemede ihlalsiz.
**Mobil (Edge emülasyonu 375 ve 320 px, yatay 844×390; dokunma):** ayrı e2e, web testinin küçültülmüşü değil: ajanda, FAB, alt sayfa, 3 adımlı sihirbaz ve taslağın sayfa yenilemede kalması; klavye açıkken alt düğme; yoklama 52 px, 320 px'te tek satır; "yapamadım" kazara dokunuşta tetiklenmez; `yerlesim.ts` yatayda mobil kabuk, form durumu korunur; çevrimdışı: yazma düğmeleri kapalı, link gösterilmez; çıkışta önbellek ve yarım form temiz; koyu ve açık tema. **Gerçek iOS, Android ve ekran okuyucu sınanmadıkça "mobil geçti" değil, "emülasyonda geçti" yazılır.** Cihazda deneme Faz 4 listesinde kalır, gizlenmez.
**Eşitlik (PLAN 14 son madde):** web'de açılan randevu mobilde, mobilde girilen yoklama web'de yenilemede aynı.

## Faz 0 pilot engellerinden Faz 1'de zorunlu olanlar
| Madde | Durum | Neden şimdi |
|---|---|---|
| B-43, B-49, B-55, B-56 | Hesap açan servisten **önce** | Faz 1 kararı zaten böyle (07) |
| B-46 (Düşük idi) | Veli bağlamadan önce | İ-6 |
| B-51 CSP | Faz 1 "bitti" öncesi, gerçek derlemede | İlk çoklu kullanıcı, saklı girdi ve çocuk verisi |
| B-48 parola | K-2 seçilirse zorunlu | Parola tek engel olur |
| SMS kotası, B-50 zaman aşımı | Kod Faz 1, sağlayıcı sözleşmesi pilot | K-2 telefon kotasını şart kılar; öğrenci hesabı SMS hacmini artırır |
| K-10 veli filtresi | Kullanıcı kararı + uca bağlanır | 07: işlev hiçbir uca bağlı değil |
| Denetim okuma izi | Kullanıcı kararı, Faz 1 sonuna | Telefon ve link görünümü de aynı soru |
| Faz 1'de kalmaz, pilotta | B-53, parola sıfırlama kodu (tasarımı K-2'yle), sunucu yedeği, Nginx/TLS, `idempotency_temizle`, hukuk ve KVKK metni | **Bunlar kapanana dek gerçek öğrenci verisi girilmez**; yerel dump şifresiz (07) |

## 01, 02, 03 arasında kalan tutarsızlıklar (sahipleri çözsün, test bunlara bağlı)
- Yoklama kaydı: G-18 "her seçim saklanır", 02/8 yeni `surum`; 03 L6 "tamamlamada tek istek". Tek karar; cihazda kalırsa çocuk verisi çıkışta silinir.
- Ders notu: 03/10 korunur, G-17 Faz 1'de yok. Onay bekleyen: 03/6 ve 03/7 metinleri K-3 a ile üretilemez. Hak düşme metni: 03/10 "hakkı düşer" diyor, hak randevuda düşmüştür.
- İ-1 (02): `telafi_bekliyor` son durum önerisini destekliyorum: ekran ve bakiye ayrışmasını tek kaynaktan önler.

## Faz 1 "bitti" kapısı (hepsi ölçülür, biri eksikse onay yok)
1. Tek commit üzerinde tek seferde, sırayla: `pnpm test`, `pnpm db:test`, `pnpm e2e`, `tests/pg`, `tests/guvenlik` (`--test-concurrency=1`). Başarısız 0. Sayılar rapora yazılır; lider sonucu kanıt sayılmaz, QA kendi koşar.
2. Faz 1 güvenlik testinde `todo` 0; devreden `todo`lar kalan bulgu numarasıyla listelenir, ön koşul olanlar (B-43, B-46, B-49, B-55, B-56, B-51) `todo` değil, yeşil. `tests/pg/05` B-12 `todo`su kalkar.
3. Sahiplik matrisi: rota tablosundaki uçların %100'ü; yabancı kaynakta veri sızıntısı 0; öğretmen yanıtı beyaz liste dışı alan 0.
4. Y1-Y13 üst üste 3 koşum geçer; Y1 her koşumda tam 1 kazanan; deterministik kilit testleri olasılık testlerinin yerine sayılmaz.
5. Defter değişmezi: her senaryo sonunda randevu başına net hak yalnız -1 veya 0; hak sayısı sorgu = API = ekran (web ve mobil).
6. Web e2e ve mobil e2e ayrı dosya, ayrı rapor: dikey dilim + iptal dalı + ders iptali dalı, açık ve koyu tema. Mavi tarama 0.
7. Link: pencere dışı, iptal, yabancı, Finans için yanıt gövdesi, önbellek, SW, günlük, denetim, idempotency taramasında link 0.
8. Tohum: üretim bayrağıyla 3 ret senaryosu; derleme çıktısında tohum, sahte depo 0; `akademi_app` ile `verildi` yazma reddi; `apps/api/src` metin taramasında `verildi` üretimi 0.
9. Gizlilik: günlük, denetim, hata gövdesinde telefon, kod, belirteç, link, doğum tarihi, 23P01 ayrıntısı 0 (arama desenli test).
10. Performans (geçici eşik, ölçek açık [ÖNERİ]): 500 ders + 5000 randevu tohumunda hafta takvimi, Ders Bul, öğretmen Bugün p95 < 300 ms, randevu yazma p95 < 500 ms, tek API süreci; `EXPLAIN` indeks kullanımı (02/14 kanıtlamadı). Ölçek gelince eşik yenilenir. Makine 6 GB: paketler ardışık.
11. Migrasyon: 0012-0015 up ve down üç veritabanında (`akademi_dev`, `akademi_test`, `akademi_test_qa`) + grants; `akademi_migrate` ile `btree_gist`; yedek al + `dogrula`, ardından uygulama rolüyle randevu okuma; `akademi_test` K-D6 kararı uygulanmış.
12. K-1, K-2, K-4, K-6, K-8, K-9, K-10, K-D7, K-D8 kararları `ekip/kararlar/` içinde; PLAN güncel; açık Kritik ve Yüksek 0; Orta bulgu sahipli ve tarihli.
13. Denenmeyenler listesi raporda açıkça yazılı: gerçek cihaz, gerçek SMS, Nginx/TLS, veli uçları (Faz 3). "Bitti" Faz 1 kapsamı içindir, pilot onayı değildir.
