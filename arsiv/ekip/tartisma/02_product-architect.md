# Tur 2 — Ürün Mimarı itirazları ve yanıtları

Kaynak: 7 Tur 1 raporu. Biçim: PROTOKOL.md. [KARAR] maddeleri değiştirilmedi; ilgili yerler "Kullanıcı onayı bekliyor". Lider kararı alanları Tur 3 için boş.

## A. İtirazlar (en fazla 8)

### İtiraz 1 — Yalnız doğum yılı yaş sınırı için yetmez (data-architect -> ürün/lider; backend ve QA ile ortak)
- İtiraz edilen karar: data-architect 2.: "tam doğum tarihi toplanmaz, yaş sınıfı doğum yılından türetilir".
- Sorun ve gerekçe: 13 ve 18 sınırları yıl içinde geçilir. Yıl bilgisiyle veli bağı, girişsiz profil ve ödeme yetkisi kesin hesaplanamaz. Backend (§2) ve QA (2.1) de aynı sorunu bildirdi. Amaç sınırlı olduğundan veri minimizasyonuyla çelişmez.
- Kullanıcıya etkisi: Yanlış sınıflama, 13 yaşını yeni dolduran çocuğun velisine yanlış yetki ya da 18 olmuş öğrenciye veli erişimi.
- Alternatif öneri: Tam doğum tarihi alınır (yalnız yönetim ve sistem görür, öğretmene yaş sınıfı gösterilir). 13 ve 18 yaş dönümünden 14 gün önce yönetime "hesap aç / veli bağını gözden geçir" görevi. Yaş sınıfı kolon değil, işlev.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor ("doğum yılı alınır" PLAN ifadesini değiştirir)

### İtiraz 2 — İade birim değeri liste fiyatından değil ödenen tutardan çıkmalı (data-architect ve backend -> ürün/lider)
- İtiraz edilen karar: data (`birim_deger_anlik = fiyat/ders sayısı`), backend §3 ve QA §2.4 ("paket fiyatı ÷ ders sayısı").
- Sorun ve gerekçe: İndirimli satışta liste fiyatı üzerinden iade, ödenenden fazla para verir. data'nın `Σ iade ≤ odeme.odenen` kısıtı ile formül kendi içinde çelişir.
- Kullanıcıya etkisi: Akademi zarara girer ya da öğrenci "ödediğimden az iade" itirazı yapar. Doğrudan finans.
- Alternatif öneri: `birim_deger = satış toplamı (indirim sonrası) ÷ ders sayısı`; telafi hakları iade tabanına girmez; kuruş farkı son dersin payına yazılır (backend önerisi geçerli). Çoklu pakette iade, hakkı düşen paketin birim değeriyle yapılır. İade para değil hak olarak başlar (itiraz 3).
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (iade formülü [KARAR] ise) / Muhasebe [DOĞRULA]

### İtiraz 3 — "İptalde iade" hak iadesi mi para iadesi mi, şemada ve API'de ayrılmalı (backend, data, QA -> lider)
- İtiraz edilen karar: backend §5 ve data `iptal.secim: iade/aktarim/fark`, QA §5.4.
- Sorun ve gerekçe: Tek "iade" sözcüğü iki ayrı şeyi anlatıyor. Öğrenci iptal ekranında para iadesi seçeneği görürse hatalı beklenti ve finans yükü doğar. QA'nın "süre dışı iptal reddi mi, hak yanması mı" sorusu da aynı belirsizlikten çıkıyor.
- Kullanıcıya etkisi: Öğrenci/veli tek adımda ne olacağını anlamaz; finans her iptali para talebi sanabilir.
- Alternatif öneri: Süre içi iptal = hak iadesi (varsayılan, orijinal bitiş korunur); "başka derse geç" yeni randevu akışı; fark ödeyerek geçiş yalnız pahalı pakete geçişte görünür. Para iadesi ayrı finans talebidir, `iptal` ve `iade` kayıtları ayrı. Süre dışı: öğrenci iptali kabul edilmez (buton pasif, neden yazar); ders yoklamada "Katılmadı" olarak hak düşer; yönetim istisnayı gerekçeyle `duzeltme` satırı ile yapar. Bu QA 5.4'ün cevabıdır.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (K1 [KARAR] yorumu)

### İtiraz 4 — Yönetim menüsü 14 kalemde kalıyor (ui-ux -> ürün/lider)
- İtiraz edilen karar: UI/UX §3: "14 kalem kalır, kurulum katlanır"; Destek, Kurslar, Veliler, Finans "Hesaplar" ayrı kalemler.
- Sorun ve gerekçe: Destek talebi 1.1, Veliler ayrı sayfa gereksiz, Kurslar nadir, "Borçlar = Bekleyen". Gruplama sorunu çözer ama ekran sayısı (tasarım ve test yükü, ikisi web+mobil) düşmez.
- Kullanıcıya etkisi: Yönetici yeni kullanıcı gibi kaybolur; MVP-A gecikir.
- Alternatif öneri: MVP yönetim menüsü ~10: Bugün; Takvim, Dersler, Randevular; İnsanlar (Öğrenci/Öğretmen sekmeleri, veli öğrenci içinde); Para (Bekleyen, Ödemeler, İadeler, Öğrenci hesabı); Paketler; Bildirimler; Raporlar; Ayarlar (Kurslar/Branşlar, Personel). Destek 1.1'de görünmez. UI/UX'in "Bugün" iş kuyruğu açılışı ve rol başına sabit mobil sekme seti öneriye katılıyorum. Ayarlardaki "Ürün kararları/Durum örnekleri" üründen çıkar, durum sözlüğü yardıma taşınır (UI/UX sorusunun yanıtı).
- Öncelik: Normal
- Lider kararı:

### İtiraz 5 — Pilotta yalnız günlük pg_dump kabul edilemez (devops -> lider)
- İtiraz edilen karar: DevOps §4: "pilotta Katman 1 (günlük dump), canlıya geçişte WAL".
- Sorun ve gerekçe: MVP-A pilotu gerçek ödeme ve hak içeriyor. 24 saatlik RPO'da bir gün tahsilat ve randevu kaybı, hak defteri tutarsızlığı demek; dekont/iyzico kayıtlarıyla uzlaştırması elle sürer.
- Kullanıcıya etkisi: Öğrenci ödediği halde hakkı görünmez; güven kaybı.
- Alternatif öneri: WAL arşivi (PITR) pilot başlangıcından itibaren zorunlu (RPO <= 15 dk), geri yükleme testi pilot kapısı. RPO/RTO değerleri kullanıcıdan onaylatılır.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (altyapı bütçesi)

### İtiraz 6 — Veri katmanı denetim/izleme kapsamı MVP-A'yı şişiriyor (data-architect -> lider)
- İtiraz edilen karar: data §4-5: her kritik tablo için tarihçe tetikleyicisi, okuma izi (`erisim_kaydi`), hash zinciri, RLS, ders kaydı erişim tablosu, aylık bildirim bölümleme.
- Sorun ve gerekçe: Hak defteri, ödeme ve denetim kaydı için DB düzeyi korumaya katılıyorum. Okuma izi, hash zinciri ve RLS ise "MVP+" etiketi taşımasına rağmen Faz 0 şemasına giriyor; ders kaydı zaten 1.1 (C3).
- Kullanıcıya etkisi: Şema, test ve sorgu karmaşıklığı; pilot gecikir.
- Alternatif öneri: MVP-A zorunlu: append-only defter, idempotency kısıtları, yazma denetimi, mutabakat sorguları. RLS "ikinci kilit" olarak MVP-B (backend kabul ederse), okuma izi yalnız dekont ve öğrenci-ders-kaydı erişimi için. Hash zinciri ve bildirim bölümleme ölçek belli olunca.
- Öncelik: Normal
- Lider kararı:

### İtiraz 7 — QA kapı listesi pilot kapısıyla ayrışmalı (qa-security-engineer -> lider)
- İtiraz edilen karar: QA §1: dal kapsamı >= %90, k6, axe, OWASP ASVS L2 hepsi Faz 4.
- Sorun ve gerekçe: Pilot (MVP-A) ile tam canlı (MVP-B) arasında hangi testin hangi kapıya girdiği yazılı değil; Faz 4 yükü pilot tarihine bağlıyor.
- Kullanıcıya etkisi: Ya pilot testsiz çıkar ya da gereksiz bekler.
- Alternatif öneri: Pilot kapısı: hak/kontenjan yarış testi, webhook idempotensi, rol x uç nokta yetki matrisi, iade formülü, yoklama düzeltme ters satırı, mutabakat sorguları, yedekten geri dönme, KVKK onay akışı, W ve M ayrı kabul. Tam canlı kapısı: k6 yük, axe, tam ASVS, cihaz matrisi. Başarı metrikleri (doluluk, no-show, dekont onay süresi, elle düzeltme sayısı) pilot raporuna girer.
- Öncelik: Normal
- Lider kararı:

### İtiraz 8 — 18 yaşta veli bağının otomatik kesilmesi bekleyen işlerle birlikte tasarlanmalı (backend, data -> ürün)
- İtiraz edilen karar: backend §2 ve data: 18 olunca bağ otomatik `bitis_at`, bildirim lider/hukukla netleşecek.
- Sorun ve gerekçe: "Veli yalnız 18 yaş altı" [KARAR]; kesme doğru. Ama bekleyen ödeme, açık telafi, ikinci veli ve çocuğa ilk giriş hesabı belirsiz bırakılıyor. Kesintisiz geçiş kuralı eksik.
- Kullanıcıya etkisi: Veli ödeme sayfasında yetkisini aniden kaybeder; öğrenci hesabı hazır değildir.
- Alternatif öneri: 14 gün önce yönetim görevi ve veli/öğrenci bildirimi; doğum günü gecesi bağ kapanır; bekleyen ödeme bağlantısı öğrenciye devredilir; öğrenci hesabı o güne kadar açılır; geçmiş veli kayıtları (ödeme) veliye salt görünür kalmaz, finans kaydında kalır.
- Öncelik: Normal
- Lider kararı:

## B. Kendi raporuma gelen itirazlar ve yanıtlar
- data-architect Q6 (kısmi ödeme/iade MVP'de var mı): Hayır. "Kısmi ödeme/Kısmi iade" durumları MVP'de üretilmez ve arayüzde gizlenir. Kısıtla kapatılması uygun.
- data-architect (hak türleri): Data'nın 8 türü yeterli. Önceki "ayırma/serbest bırakma/tüketim" önerimi geri çekiyorum: randevu alınınca `kullanildi`, iptalde `iade/telafi`, yeterli ve sade. Ek talep yalnız `sure_doldu` (var) ve `acilis_bakiyesi` (var). Revizyon: raporum 3.1 kapsamı daraltıldı.
- backend (rol sayısı): Kabul. 4 hesap türü + yönetici türü hesapta personel şablonları (Süper yönetici, Yönetici, Finans, Planlama, Destek). Metne yazılacak.
- ui-ux (Ürün kararları sekmesi): Üründen çıkar (itiraz 4).
- qa (dört göz, 5.5): Kabul. Oluşturan != onaylayan; eşik üstü Süper yönetici. Eşik değeri kullanıcıdan.
- frontend (tablet aralığı): Ayrı tablet tasarımı yok. <=700 px mobil düzen, üstü web düzeni (daraltılmış menü). Ayrıntı UI/UX'te.

## C. Çelişkiler ve açık sorulara önerim
1. **Para tipi:** data `numeric(12,2)`, backend tamsayı kuruş. Öneri: tamsayı kuruş (yuvarlama hataları azalır); data-architect ile uzlaşılacak.
2. **Kuyruk:** Redis (PLAN) vs pg-boss (backend). Kullanıcı etkisi yok; yığın değişikliği CLAUDE.md gereği lider onayı ister. Küçük pilot için pg-boss'u (tek bağımlılık, outbox aynı transaction) destekliyorum.
3. **Next.js vs Vite SPA (frontend):** PLAN'da [ÖNERİ]; Capacitor statik paketi için frontend gerekçesi güçlü. Teknoloji değişikliği olduğundan lider/kullanıcı onayı bekler; ürün kapsamını etkilemez.
4. **Biyometrik yeniden doğrulama web eşdeğeri (QA 10):** Web'de parola veya WhatsApp/TOTP kodu; mobilde biyometri başarısızsa aynı yol. İşlev eşit, düzen farklı.
5. **Seri ders (QA 14):** MVP: "yalnız bu ders" ve "tüm seri" (önizlemeli toplu işlem); "bu ve sonrası" 1.1. Hak/telafi etkisi ders başına işler.
6. **Olay sırası (QA 3):** Ders 24 saatten yakın planlanırsa min kontrolü yayın anında değerlendirilir, otomatik iptal yok, yönetime "kesinleşmedi" uyarısı. Aynı dakikadaki çakışmada sunucu zamanı ve tek işlem kilidi belirler; iptal önce işlenir.
7. **Eşitleme SLA:** p95 < 5 sn kabul edilebilir (QA 9).
8. **Çevrimdışı önbellek (QA 11, frontend):** salt okunur, "güncel olmayabilir" uyarısı, ödeme/hak değiştiren işlem çevrimdışı kapalı; kapsam KVKK [DOĞRULA].
9. **Hâlâ kullanıcıdan beklenen:** ölçek ve pilot tarihi; ikili onay eşiği; cayma hakkı ve mesafeli satış (hukuk); fatura/makbuz kapsamı (muhasebe); yaş için tam doğum tarihi; K1 "iade" yorumu.
