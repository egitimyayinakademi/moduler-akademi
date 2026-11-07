# Faz 1 Tur 2: backend-developer itirazları
Tarih: 2026-11-07. Kod yok. Okunan: PROTOKOL, kararlar 04, `faz1/01-03`, QA 07, `apps/api/src`, 0002, 0004, 0005, 0011.
**Kanıt düzeyi:** "Denendi" = bellek içi PGlite 0.5.15, `SET ROLE` ile (gerçek PG değil). "Akıl yürütme" = kod okuma; gerçek PG'de QA (02/16) şart.

## 1. İtirazlar
**B-1. backend → data-architect. İtiraz edilen karar:** 02/4 kontenjan tetikleyicisi `BEFORE INSERT OR UPDATE OF durum` + 02/6 "Öğrenci iptali: randevu → paket", "Ders iptali: oturum → randevular".
- Sorun ve gerekçe: İki ayrı kilitlenme (akıl yürütme). (a) İptalde `durum` değişir, tetikleyici oturumu günceller: sıra randevu → oturum olur, ders iptaliyle tam ters. (b) Öğrenci iptali profil almaz: iptal R1'i tutup paketi bekler; aynı öğrencinin çakışan yeni randevusu paketi tutup (adım 4) EXCLUDE'da R1'i bekler (adım 5).
- Kullanıcıya etkisi: Yoğun anda bekleme ve yeniden deneme; veri bozulmaz. Son gün iptal dalgasında görünür.
- Alternatif öneri: Tetikleyici yalnız **yer tutmayan → yer tutan** geçişte oturumu kilitlesin (`WHEN`); yer boşaltan geçiş kilit istemez. Yer tutana döndüren her yol (Faz 2 geri alma) önce oturumu kilitler. Öğrenci iptali: **profil → randevu → paket**. Ders iptali profil almaz: yeni telafi paketi yazar, mevcut pakete dokunmaz, döngü oluşmaz. QA listesine iki senaryo eklenir.
- Öncelik: Yüksek. Lider kararı: bekliyor.

**B-2. backend → product-architect, ui-ux. İtiraz edilen karar:** 01/8, K-2 ve 03/11 form alanları (ad, doğum tarihi, telefon; e-posta yok).
- Sorun ve gerekçe: Giriş **e-postayla** yapılıyor (`servis.ts:110-118`, `epostaIleBul`). Belgeler yalnız telefonu tartışıyor. Formdan açılan öğrencinin giriş kimliği yok, doğru parola bile 401 alır. K-2 seçenek 2'de telefon boş kaldığı için e-posta tek kimlik olur.
- Kullanıcıya etkisi: 13-17 yaş öğrenci, hatta 18+ öğrenci, hesap açılsa da giremez. Faz 1'in dikey diliminde "öğrenci kendi alır" yolu kapalı kalır.
- Alternatif öneri: K-2 sorusu genişlesin: "Girişi olan öğrencinin giriş kimliği ne?" a) E-posta zorunlu (kod değişmez, önerim); b) Telefon + parola: K-2/2 ile çelişir, kimlik veli numarasıyla karışır; c) Yönetimin ürettiği kullanıcı adı: yeni alan, kurtarma yok. E-postası olmayan öğrenci sorusu kullanıcıya gider. Karar 04/14'e dokunduğu için lider kararıyla kapanmaz.
- Öncelik: Kritik. Lider kararı: Kullanıcı onayı bekliyor.

**B-3. backend → product-architect (İ-1 görüşüm). İtiraz edilen karar:** 01/4 "Telafi bekliyor → İptal edildi".
- Sorun ve gerekçe: İ-1'i destekliyorum: **`telafi_bekliyor` son durum.** Ek backend gerekçesi: geçiş korunursa yeni randevu, başka dersteki eski randevuyu da kilitler ve güncellemek zorunda kalır; kilit sırası iki oturuma yayılır. Telafi dersi iptal edilirse eski satırı geri çevirmek gerekir. Son durumda hepsi gereksiz, tek bağ `ogrenci_paketi.kaynak_randevu_id`.
- Kullanıcıya etkisi: Telafi kullanıldıktan sonra "Telafi bekliyor" yazmak yanıltır, bu yüzden API ek alan döner.
- Alternatif öneri: Yanıtta `telafi: {durum: bekliyor|kullanildi|suresi_doldu, bitisAt}` (paket bakiyesi ve bitişinden türer). Durum sözlüğü değişmez; UI/UX "Telafi kullanıldı" alt satırının metnini verir.
- Öncelik: Yüksek. Lider kararı: bekliyor.

**B-4. backend → data-architect (İ-2, K-D3 yanıtım). İtiraz edilen karar:** 02/11 RLS; ayrıca kendi eski itirazım (`tartisma/02_backend`, İtiraz 6).
- Sorun ve gerekçe: Eski itirazımı daraltıyorum: **K-D3 a kabul, koşullu.** A-6 duruyor, depo henüz yok. Ama 02/11 uygulama yükünü eksik yazıyor. Denendi: (1) Aktörlü işlem bitince aynı bağlantıda `current_setting` boş metin döner; `::uuid` **22P02** verir, "aktörsüz boş görür" yanlış olur: `NULLIF(...,'')` şart. (2) Yalnız SELECT politikası varken `SELECT ... FOR NO KEY UPDATE` **hatasız boş** döner; kilit adımı "bulunamadı" sanılır: UPDATE politikası şart. Akıl yürütme: (3) Ders Bul'daki "3 yer kaldı" ve adım 3 kontenjan sayımı, öğrenci yetkisiyle eksik sayar. (4) `hak_defteri_a_randevu_bag` ve tamamlama denetimi de randevu okur. (5) PGlite süper kullanıcıyla çalışır, RLS'yi vitest kanıtlayamaz.
- Kullanıcıya etkisi: Yanlış kurulumda hata değil **boş liste**: öğrenci randevusunu yok görür. Doğru kurulumda sızıntı riski düşer.
- Alternatif öneri: `aktorIslemi` ilk commit'ten; ders depolarında `baglam?` isteğe bağlı olmaz, zorunlu `AktorTx` türü alır. `ders.oturum_doluluk(ids)` DEFINER yalnız sayı döner. DEFINER listesi kapalı: kontenjan, aralık, tamamlama, hak bağı, politika yardımcıları, doluluk; hepsi `SET search_path`, şema nitelikli, `REVOKE ... FROM PUBLIC`. Yardımcı `clock_timestamp()` kullanır (B-54 tuzağı). Veli dalı Faz 3'te, veli girişi yokken sınanamaz. Yazma izni serviste, politika yalnız satır kapsamı. Worker (Faz 3) için ayrı rol devops ile kararlaştırılır. 0015 randevu ve yoklama depoları bitince, dilim testinden önce gelir; testler `tests/pg`'de `akademi_app` ile. 1A sıkışırsa K-D3 b, G-17 sızıntı testleri ve `aktorIslemi` kalır.
- Öncelik: Yüksek. Lider kararı: bekliyor.

**B-5. backend → product-architect, QA. İtiraz edilen karar:** 01/11 "Hesap açan kod B-43, B-49, B-55, B-56 kapanmadan başlamaz".
- Sorun ve gerekçe: Dört madde aynı türde değil; toplu kapı kurs ve ders işini gereksiz bekletir. Tablo bölüm 3'te.
- Kullanıcıya etkisi: Yok; pilot engelleri pilot öncesi kapanır.
- Alternatif öneri: Kapı "kod başlamaz" değil, "G-02 ve G-27 **QA'dan geçmez**" olsun. Hiçbiri kurs, ders, randevu işini durdurmaz.
- Öncelik: Normal. Lider kararı: bekliyor.

**B-6. backend → product-architect, QA. İtiraz edilen karar:** G-02 "günceller" (`ogretmen.duzenle`: Planlama dahil), G-27 "telefon veya e-posta düzeltir" (`ogrenci.duzenle`: Destek dahil), B-43 önerisi.
- Sorun ve gerekçe: Kod telefona gider. Öğretmen rolü taşıyan Yönetici ya da Süper'in telefonunu Planlama değiştirirse ikinci etken el değiştirir: yetki yükseltme yolu. Ayrıca iletişim düzeltmesi son Süper sayımını etkiler (B-42, B-56), danışma kilidi dışında yapılamaz. Rol ekleme de aynı risk: Planlama yalnız `ogretmen` rolü ekleyebilmeli.
- Kullanıcıya etkisi: Destek, hesap kurtarmada yetkili kalır; yönetici hesaplarına dokunamaz.
- Alternatif öneri: Hedefte öğretmen dışı personel rolü varsa `ogretmen.duzenle` yetmez, `personel.duzenle` gerekir. `ogrenci.duzenle` yalnız öğrenci hesabına yazar; veli iletişimi `veli.baglanti` ile ayrı karar (K-10 yanında sorulsun). Tüm düzeltmeler yeniden doğrulama, `yazmaKilidiAl`, oturum ve kod kapatma, denetim (kişi verisiz).
- Öncelik: Yüksek. Lider kararı: bekliyor.

**B-7. backend → product-architect, data, ui-ux. İtiraz edilen karar:** G-18 "her seçim saklanır", 02/8 "her seçim yeni `surum`"; 03 L6 tek istek.
- Sorun ve gerekçe: Yalnız-ekleme tabloda her dokunuş bir satır ve bir istek: 20 kişilik derste 20+ satır, kararsız seçimler kalıcı çocuk davranış verisi, kötü ağda sıra sorunu. L6'yı destekliyorum.
- Kullanıcıya etkisi: Telefon kapanırsa cihazda kalan seçim, başka cihazda görünmez. Sınıf içi tek cihaz için kabul edilebilir.
- Alternatif öneri: Tamamlamada tek idempotent `POST /dersler/:id/tamamla {katilimlar[]}`: oturum → randevular `id` sırasıyla, atomik. Seçimler cihazda yalnız `randevuId` + durum (ad yok). `surum` > 1 yalnız düzeltmede. `KATILIM_EKSIK` sunucuda korunur.
- Öncelik: Normal. Lider kararı: bekliyor.

**B-8. backend → product-architect, ui-ux. İtiraz edilen karar:** G-07 "çakışan öğrenci ayrı işaretlenir".
- Sorun ve gerekçe: 02/3'te denendi: tek çakışan öğrenci tüm saat değişikliğini 23P01 ile reddeder. "İşaretle ve geç" uygulanamaz; "geçilemez" olursa tek öğrenci dersi kilitler.
- Kullanıcıya etkisi: Planlama çözüm yolu olmadan hata görür.
- Alternatif öneri: Ön izleme çakışanları döner. Yazma isteği `telafiyeAlinacak[]` taşır; liste güncel çakışanlarla tam eşleşmezse `PLAN_ONIZLEME_ESKI`. Telafi ve saat tek işlemde. 03/3 onay özetine "Şu öğrenciler derse gelemeyecek, telafi tanımlanır" eklenir.
- Öncelik: Yüksek. Lider kararı: bekliyor.

## 2. İstenen diğer görüşler
**K-1: a'yı destekliyorum.** `pg-hak-defteri.ts` harcamayı zaten yazıyor; iki kez yazmak en pahalı yol. 03 L1 (hak dönmezse gizle) gereksiz olur. **Finans etkisi (kuraldan):** Para satırı, ödeme, iade formülü değişmez; `tutar_kurus` boş. Değişen: 0014 defter indeksi ve FK'leri, telafi 0 TL paketi, `ogrenci_paketi` yazma yetkisi (K-D5). Üretimde hak veren uç yok; tohum betiği üretimi reddeder. 0014 data ve QA gözden geçirmeden birleşmez.
**Mevcut harcama kodu yeniden yazılır:** `ogrenciIcinHakHarca` `bitis_at > şimdi` süzer, G-12 ders başlangıcı ister; `bitis_at, id` sırasıyla kilitler, 02/6 `id` der; `Date.now()` kullanır, karşılaştırma kilit altında DB saatiyle olmalı. 02/13 test etkisine **`apps/api/test/pg.test.ts` eksik**: hayali `randevuId` ile 10+ çağrı var, 0014 FK'sinde hepsi kırılır.

**Kilit ve 40P01 uygulaması:**
- Tek dış sarmalayıcı `aktorIslemi(b, fn)`: `sql.begin` + aktör + `SET LOCAL lock_timeout = '3s'`. Yeniden deneme yalnız en dışta; iç savepoint'te yakalanmaz (`begin` iç içe savepoint açıyor, kod okundu).
- `40P01`, `40001`: bağlantı bırakılır, 50-300 ms rastgele bekleme, en çok 3 deneme. `fn` tekrar çalışabilir olmalı: işlem dışı yan etki ve bellek birikimi yasak, denetim işlem içinde. Yan etki commit sonrası.
- Tükenince ve `55P03`: `SUNUCU_MESGUL` 503 + `Retry-After` (`hata-isleyici` bugün yalnız 429'da yazar). 5xx idempotency'de kaydedilmez, aynı anahtarla yeniden denenir.
- Tek `pgHataCevir`: kısıt adı → kod. Yanıta kısıt adı gitmez (bugünkü `CAKISMA {kisit}` ders uçlarında kullanılmaz). **`hata-isleyici.ts:23` `{err}` ile tüm hatayı günlüğe yazar; 23P01 `DETAIL` öğrenci kimliği taşır:** günlük filtresi şart.
- 23P01 sonrası işlem ölüdür; çakışan ders parametresi geri alma sonrası ayrı okumayla alınır.
- **Havuz riski:** `max: 10`. Son yerde onlarca istek oturum kilidinde bağlantı tutar; `oturumCoz` ve diğer kullanıcılar da kuyruğa girer. Önlem: işlem öncesi kilitsiz hızlı ret (dolu, kapalı), kısa işlem, `lock_timeout`. 100 paralel testinde gecikme de ölçülsün. Ölçülmedi.

**Servis ve API uygulanabilir:** Rota → servis → depo kalıbına oturuyor, 02'nin kısıtlarıyla çelişen uç yok. Notlar:
- `izin` tek anahtar alır, VEYA yok: öğrenci ve personel yolları **ayrı rota** (`/ben/...` ve yönetim). Sahiplik serviste, yabancı kimlik 404.
- `/oturum` giriş oturumu; ders için `/dersler`, `DersServisi` (ad çakışması). İzin adı `oturum.kendi.*` kalır.
- Görünüm rol başına izin listesi fonksiyonu (`personel.ts gorunum` kalıbı). Öğretmen DTO'sunda telefon, veli, paket alanı tür olarak yok.
- Bağlantı liste DTO'larına girmez: ayrı uç, `no-store`, idempotent değil.
- **Idempotent:** randevu al, iptal, ders iptali, tamamla. **Değil:** davet üreten (belirteç saklanmaz, karar 09). 4xx yanıt 24 saat tekrar oynar: `KONTENJAN_DOLU` sonrası yeni deneme **yeni anahtar** ister (frontend sözleşmesi).
- Kapasite: takvim aralığı en çok 42 gün; liste sayfalı; canlı çakışma kontrolü salt okunur ve hız sınırlı.
- Yeni izinler yalnız migrasyonda: `yetki.ts`'te anahtar listesi yok (01/6 düzeltilir).

| Servis | Başlıca uçlar | G |
|---|---|---|
| Kurs | `GET/POST/PUT /branslar`, `/kurslar`, `.../pasiflestir` | 01 |
| Öğretmen | `GET/POST/PUT /ogretmenler`, `/:id/branslar`, `/:id/davet`, `/:id/pasiflestir` | 02, 16 |
| Ders | `POST /dersler`, `/dersler/kontrol`, `/seriler`, `/seriler/on-izleme`, `/dersler/:id/yayinla`, `PUT /dersler/:id`, `/:id/on-izleme`, `/:id/iptal`, `GET /takvim`, `/dersler/:id`, `/:id/baglanti` | 04-08, 10, 11, 16 |
| Randevu | `GET /ders-bul`, `/ben/randevular`, `POST /ben/randevular`, `/ben/randevular/:id/iptal`, `/plan-itirazi`; `GET/POST /randevular`, `/:id/iptal`, `/:id/istisna` | 12-15, 23 |
| Yoklama | `GET /ben/program`, `/ben/dersler/:id`, `POST /ben/dersler/:id/tamamla`, `/yapamadim`, `/ben/baglanti`; `POST /dersler/:id/tamamla`, `PUT /randevular/:id/yoklama`; `GET /is-listesi` | 16-22 |
| Öğrenci | `GET/POST/PUT /ogrenciler`, `/:id/veliler`, `/:id/davet`, `/:id/iletisim`; `GET /veliler` | 24-27 |

## 3. Ön koşullar: gerçekten ön koşul mu?
| Bulgu | Hüküm | Gerekçe | Paket |
|---|---|---|---|
| B-56 | **Bağımlılık değil,** ucuz olduğu için hemen | Tek koşul + test. Faz 1 e-postasız Süper açmaz | P1 |
| B-49 | **Yalnız G-02, G-27 için gerçek.** K-2 ile aynı migrasyon | K-2/2 çıkarsa telefonsuz aktif öğrenci geçmeli; tetikleyici ve `kullanici_davet_telefon` buna göre yazılır. Sonra yazılırsa iki kez değişir | P3, P6 |
| B-55 | **Kullanıcı kararı;** yalnız telefonsuz 13-17 akışını durdurur | 18+ ve kendi numaralı 13-17 ilerler. Kod işi `SmsKodGonderici`, hedef çözümü, kota. B-2 ile birlikte | P6 |
| B-43 | **Ön koşul değil, aynı paket** | G-02 "günceller" ve G-27 zaten bu uç. Gerçek kişi girmeden kapanmalı (B-6 kuralıyla) | P3 |

## 4. Üç belge arası çelişkiler
| # | Konu | Çelişki | Backend'in ihtiyacı, öneri |
|---|---|---|---|
| Ç1 | Bağlantı açılışı | G-16 30 dk / 03/8-9 15 dk | Sunucu `baglantiAcilisAt` döner, UI saymaz. Tek değer ürün seçer |
| Ç2 | Hak seçimi | G-12 değiştirmez / 03/6-7 `HakSecimi`, "Değiştir" | İstekte paket kimliği yok, [KARAR] en yakın bitiş. 03 düzeltilir |
| Ç3 | Başka derse geç | G-14 aktarım Faz 2 / 03/8 korunur | Faz 1'de uç yok, 03'ten çıkar |
| Ç4 | Onay bekliyor | K-3 a / 03/6-7 Onayla, Reddet | K-3 a ise uç yok, ekran gizli |
| Ç5 | Seri iptal | G-06 1.1 / 03/3 "Bu ve sonrakiler" | Faz 1'de yalnız tek ders |
| Ç6 | Ders notu | G-17 yok / 03/10 korunur; 02'de kolon yok | 03'ten çıkar |
| Ç7 | 13 altı | 01/2 yönetim yapar / 03/11 "veli hesabından" | 01 geçerli; metin düzelir |
| Ç8 | Plan itirazı | 01/5, 02 var / 03'te ekran yok | Uç hazır; UI eklenir |
| Ç9 | Uygunluk | G-03 sürükle / 03/5 sürükleme yok | Backend etkisiz: aralık listesi |
| Ç10 | Hata kodları | 01 `IPTAL_SURESI_GECTI`, `HAK_YOK` / `hata.ts` `SURE_DISI_IPTAL`, `BAKIYE_YETERSIZ` | P1'de tek katalog, 02/6 kodlarıyla (L7) |
| Ç11 | Metin | 03/10 "hakkı düşer" / G-19 hak randevuda düştü | "Hakkı geri verilmez" (UI/UX) |

## 5. İş paketi önerisi
Büyüklük: S ≤1, M 2-3, L 4-6 iş günü; backend + veri + test, frontend hariç. **Tahmindir, kalibre değil.** 1A toplamı kabaca 25-35 gün; 1B 3-5 gün.
| Paket | İçerik | Bağımlı | Boyut |
|---|---|---|---|
| P0 | Kararlar: K-1, K-2 + B-2, K-3, K-4, K-5, K-6, İ-1, K-D1-D6 | Yok | Kod yok |
| P1 | B-56; `aktorIslemi`, yeniden deneme, `pgHataCevir`, günlük filtresi, hata kataloğu, paylaşılan Zod sözleşmesi | P0 kısmi | M |
| P2 | 0012 (`btree_gist`, kurs, öğretmen, oturum), test kurucusu, depolar | P1, K-D1 | M |
| P3 | G-01, G-02 + B-43, B-6 kuralı, B-49 | P2, K-5 | M-L |
| P4 | G-04-G-08 (randevusuz), G-16 yazma, takvim, seri | P3 | L |
| P5 | 0013, 0014, K-D6 sıfırlama, fikstür ve `pg.test.ts`, tohum betiği. **Finans gözden geçirme** | P4, K-1, K-6, İ-1 | M-L |
| P6 | G-24-G-27, B-55, B-2 | P2, P3 kalıbı, K-2, K-10 | L |
| P7 | G-10, G-12-G-15, G-23 | P5; P6'yı beklemez, öğrenci tohumla gelir | L |
| P8 | G-07 randevulu, G-11, G-20, plan itirazı, telafi | P7 | M |
| P9 | G-16 okuma, G-17-G-19, G-21, G-22 | P7 | M-L |
| P10 | 0015 RLS, politika ve doluluk testleri | P7-P9 depoları, K-D3 | M |
| P11 | Dikey dilim, 02/16 + B-1 senaryoları, QA onayı | P6, P8-P10 | M |
| P12 (1B) | 0016, G-03, G-09, SSE, K-7 | P11 | M |

**Paralel:** P6, P4-P5 ile yürür. Frontend, P1 sözleşmesi ve P3'ten sonra uç uç bağlanır. **İlk kesilecek:** G-12 Ders Bul ekranı değil, P10 (K-D3 b koşuluyla); P7'nin öğrenci yarış testleri kalır.
**Kapsam dışı (benim):** `db/` ve tetikleyiciler data-architect'te; B-1 ve B-4 onun uygulaması. Kısıt adları ortak sözleşme.
