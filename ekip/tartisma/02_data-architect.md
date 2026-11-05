# Tur 2 itirazları: data-architect

Kapsam: 7 raporun tamamı okundu. Biçim PROTOKOL.md itiraz biçimidir. "Lider kararı" alanını lider doldurur. Kod/şema yazılmadı.

## İtiraz 1: Düz SQL migrasyon ve RLS kapsamı (yanıt: backend-developer'ın sorusuna, ayrıca frontend/devops'a not)
- Kimden-kime: data-architect -> backend-developer (devops bilgi)
- İtiraz edilen karar: Backend raporu "ORM seçimi (Drizzle/Prisma)" ve "tetikleyici mi rol izni mi" sorusunu açık bıraktı; devops "göç aracı (Prisma/Drizzle)" varsaydı.
- Sorun ve gerekçe: `EXCLUDE USING gist`, `tstzrange`, kısmi UNIQUE, constraint trigger, RLS ve `REVOKE UPDATE/DELETE` ORM şemasında ifade edilemez; Prisma Migrate bunları kayıp/"drift" sayar. Karar: şema kaynağı `db/migrations/*.sql` (up+down+veri etkisi notu, sıralı numara), uygulama sorguları için hafif katman (Kysely veya postgres.js; ORM zorunlu değil). Tipler şemadan üretilir, Zod şemaları backend ile paylaşılır. Hak defteri değiştirilemezliği çift kilit: uygulama rolüne yalnız `INSERT, SELECT` + UPDATE/DELETE'i reddeden tetikleyici.
- RLS yeniden ölçüsü: backend "üç halka" ile yetkiyi sunucuda tuttuğu için RLS birincil değil, **ikinci kilit**. Kapsam yalnız çocuk/finans verisi taşıyan tablolara (`ogrenci`, `randevu`, `hak_defteri`, `odeme`, `dekont_dosya`, `veli_ogrenci`) uygulanır; her istek `SET LOCAL app.kullanici_id` ile (transaction havuzlamada güvenli). Politikasız tablo = erişim yok; migrasyon rolü RLS'yi atlar.
- Kullanıcıya etkisi: Doğrudan yok; veli/öğretmen verisinin başkasına sızma riski ikinci katmanla düşer, bakım yükü küçük kalır.
- Alternatif öneri: Backend ORM ister ise yalnız okuma/CRUD kolaylığı için; şema ve kısıtlar yine bende SQL. Yığın değişikliği olmadığı için lidere not.
- Öncelik: Yüksek
- Lider kararı: (bekliyor)

## İtiraz 2: Doğum yılı yetmez; tam doğum tarihi (kendi raporumun revizyonu)
- Kimden-kime: data-architect -> lider/kullanıcı (product-architect, backend-developer, qa-security-engineer ile uyumlu)
- İtiraz edilen karar: PLAN "doğum yılı alınır" ve benim Tur 1 "tam tarih toplanmaz" tercihim.
- Sorun ve gerekçe: Üç uzman (product, backend, QA) aynı noktayı yakaladı; haklılar. 13 ve 18 sınırı yıl bilgisiyle hesaplanamaz; yanlış sınıf, 18 yaşına girenin veli bağını yanlış kapatma/açma ve yanlış rıza kaydı demektir. KVKK minimizasyonu "amaçla sınırlı" ister; yaş sınırı kuralı meşru amaçtır. Ben tek tarafta kalmam: **`ogrenci.dogum_tarihi date`** (zorunlu), yaş sınıfı görünüm/fonksiyondur, `yas_gecis` zamanlanmış işi 13 ve 18. yaş günlerinde yönetime uyarı + `veli_ogrenci.bitis_at` önerisi üretir (kapatma otomatik değil, yönetim onaylı, denetim kaydı).
- Kullanıcıya etkisi: Kayıt formuna gün-ay alanı eklenir; velinin gözünde "neden tam tarih" sorusu çıkar, aydınlatma metni gerekçeyi yazar.
- Alternatif öneri: Tarihi göstermemek: arayüzde yalnız yaş sınıfı görünür, tam tarih yalnız yönetim/Finans detayında; öğretmen tarihi görmez (yaş sınıfı + ad yeterli). Şifreleme gerekmez, erişim kısıtı yeterli.
- Öncelik: Kritik (kullanıcıya ait olabilecek bir plan metnini değiştirir)
- Lider kararı: Kullanıcı onayı bekliyor

## İtiraz 3: TCKN/VKN ve fatura (kendi raporumdaki tutarsızlığın düzeltmesi, product-architect'e)
- Kimden-kime: data-architect -> product-architect (qa-security-engineer bilgi)
- İtiraz edilen karar: Product 3.18 "makbuz + tahsilat dışa aktarma, e-arşiv sonra"; benim CSV doğrulamamda "TC/telefon biçimi" ifadesi.
- Sorun ve gerekçe: Raporum bir yerde "TCKN toplanmıyor" derken CSV doğrulamasında TC biçimi saydı; tutarsızdı. Düzeltme: **MVP'de TCKN/VKN hiçbir tabloda yok.** Makbuz için ad + tutar + tarih yeter. E-arşiv/fatura gelirse ayrı `fatura_bilgisi` tablosu (yalnız ödeyen kişi için, isteğe bağlı, uygulama düzeyinde şifreli alan, yalnız Finans/Süper yönetici okur, erişim logu). Çocuk adına TCKN toplanmaz.
- Kullanıcıya etkisi: Kayıt akışı kısa kalır, KVKK yükü azalır; fatura isteyen veliye 1.1'de ayrı adım.
- Alternatif öneri: Fatura MVP öncesi zorunluysa mali müşavirle teyit sonrası tabloyu MVP-A'ya taşı. [DOĞRULA mali müşavir]
- Öncelik: Normal
- Lider kararı: (bekliyor)

## İtiraz 4: İade formülü ve para tipi (product-architect, backend-developer, qa-security-engineer ile çakışma)
- Kimden-kime: data-architect -> product-architect, backend-developer, qa-security-engineer
- İtiraz edilen karar: PLAN "kalan hak x (paket fiyatı / ders sayısı)"; benim `numeric(12,2)` önerim; backend "tamsayı kuruş"; product "ödenen / ders sayısı".
- Sorun ve gerekçe: (a) Para tipi: backend haklı, **`bigint` kuruş + `para_birimi`**; `numeric` yuvarlama hatası ve istemci float riskini kaldırmaz. Kabul ediyorum. (b) Taban: product haklı; liste fiyatı değil **satışta ödenen net tutar (indirim sonrası)** esas. `ogrenci_paketi.birim_deger_anlik_kurus = net_tutar_kurus / ders_sayisi_anlik` satın alımda kopyalanır; yuvarlama farkı **son iadenin payına** eklenir, `Σ iade <= Σ başarılı tahsilat` kısıtı kalır. (c) Çoklu paket (QA 5.6): iade **paket bazlıdır**; her `hak_defteri` satırı `ogrenci_paketi_id` taşıdığı için bakiye ve iade hangi paketten düştüyse onun birim değeriyle hesaplanır, "en yakın bitiş" düşüm sırası zaten defterde kayıtlı. (d) Telafi ve `acilis` türü haklar iade tabanına girmez (ödemesi yok). (e) Cayma hakkı / mesafeli satış iade oranını değiştirirse formül tek fonksiyon + `iade_kural_surumu` alanıyla değişir; hukuk görüşü gelmeden formül kilitlenmesin.
- Kullanıcıya etkisi: Veli indirimli aldığı paketin iadesini ödediği tutara göre görür; "neden bu rakam" açıklanabilir.
- Alternatif öneri: Plan metni "paket fiyatı" yerine "ödenen net tutar" olarak yeniden yazılsın. [KARAR] içeriyorsa onay şart.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (plan metni değişiyorsa)

## İtiraz 5: Hak defteri türleri; "ayırma/tüketim" ayrımına itiraz (product-architect'e)
- Kimden-kime: data-architect -> product-architect (backend, qa bilgi)
- İtiraz edilen karar: Product 3.1 "ayırma, serbest bırakma, tüketim, yanma, açılış bakiyesi" türleri.
- Sorun ve gerekçe: Hak, randevu alındığında düşer (`kullanildi`); iptalde `iade` ile geri döner. Bu zaten "ayırma/serbest bırakma"dır. Yoklama sonrası ikinci bir "tüketim" satırı bakiyeyi değiştirmez, iki katı satır ve yeni yarış (ayrılmış ama tüketilmemiş) üretir. "Katıldı/Geç/Katılmadı" bilgisi `yoklama` tablosunda; hak etkisi (Geç ve Katılmadı düşer, "öğretmen yapamadı" telafi) yoklama değişince **ters satırla** (`duzeltme`/`telafi`) yazılır. Karar verilen tür kümesi: `verildi`, `kullanildi`, `iade`, `telafi`, `aktarim_cikis`, `aktarim_giris` (backend'in çifti; kabul), `fark`, `duzeltme`, `sure_doldu`, `acilis` (CSV açılış; kabul, kaynak ve parti_id'li). Tek satırın hem `randevu_id` hem `iptal_id` ile eşlenmesi UNIQUE kısıtlarıyla korunur.
- Kullanıcıya etkisi: Bakiye ekranı basit kalır: "Kalan hak" tek sayı; ayrı "ayrılmış" sayısı gösterilmez.
- Alternatif öneri: Gerçekten "iki aşamalı" gerekiyorsa (ör. ödeme beklerken yer tutma, product 3.3) bunu randevu durumuna (`beklemede`, süreli) bağla, defteri şişirme. MVP'de yer tutma yok, product'la aynı fikirdeyiz.
- Öncelik: Yüksek
- Lider kararı: (bekliyor)

## İtiraz 6: Kuyruk Redis mi PostgreSQL mi (backend ile aynı yönde; devops'a)
- Kimden-kime: data-architect -> devops-engineer (backend ile hemfikir)
- İtiraz edilen karar: PLAN/devops Compose'ta ayrı Redis; backend pg-boss önerisi.
- Sorun ve gerekçe: Outbox (`bildirim_kaydi`, `odeme_olay`) zaten veritabanında; iş kaydı ile kuyruk kaydı **aynı transaction'da** yazılabildiğinde "olay yazıldı, iş kaybolur" sınıfı hata yapısal olarak yok olur. Redis Windows geliştirme ortamında yok (devops 8, frontend riskler 11), ek yedek/izleme yükü getirir. Ben pg-boss'u destekliyorum, `sistem` şemasında kendi tablolarıyla (aylık temizlik işi, iş geçmişi 30 gün). Ölçek büyürse BullMQ'ya geçiş soyutlama arkasında.
- Kullanıcıya etkisi: Bakım ve hata yüzeyi küçülür, yedekleme tek yerde.
- Alternatif öneri: Redis yalnız oturum/hız sınırı için istenirse sonra eklenir; MVP-A'da yok.
- Öncelik: Normal
- Lider kararı: (bekliyor)

## İtiraz 7: Yedek RPO ve KVKK silme (devops-engineer'a)
- Kimden-kime: data-architect -> devops-engineer
- İtiraz edilen karar: Devops "pilotta yalnız günlük `pg_dump`, canlıda WAL/PITR" (RPO hedefi 15 dk ama pilotta fiilen 24 saat).
- Sorun ve gerekçe: Hak ve ödeme verisi pilotta da gerçek paradır; gece yedeği arası bir günlük başarılı ödeme/hak/dekont onayı kaybolabilir. iyzico olayları yeniden oynatılabilir ama manuel dekont onayı, hak düzeltmesi ve yoklama oynatılamaz. WAL arşivi (pgBackRest) kurulumu pilot başlamadan yapılmalı. İkinci nokta: yedek saklama (14 gün + 8 hafta + 6 ay) ile KVKK silme/anonimleştirme çatışır; "silme talebi listesi, geri yüklemeden sonra yeniden uygulanır" kuralı runbook'a girsin. Üçüncü: Türkçe karşılaştırma için `citext` yerine **normalize edilmiş e-posta** (uygulamada küçük harf + NFC) üzerinde `UNIQUE (lower(eposta))`; arama için ICU `tr-x-icu` collation ve `unaccent`; `I/İ` hatası citext'te gizli kalır. Uzantılar: `btree_gist`, `pgcrypto`, `pg_trgm`, `unaccent`.
- Kullanıcıya etkisi: Olası maliyet küçük (WAL arşiv alanı), ama "dünün parası" kaybı riski kalkar.
- Alternatif öneri: Pilot için RPO 15 dk kabul edilmediyse gerekçesi ve kabul eden kişi yazılsın. Aylık geri yükleme betiği benim üç mutabakat sorgumu da çalıştırsın.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (bütçe/kabul)

## İtiraz 8: Kayıt/rol/kişi modeli ve çok rolü kabul; QA'nın yaş ve seri sorularına yanıt
- Kimden-kime: data-architect -> qa-security-engineer, product-architect, backend-developer
- İtiraz edilen karar: Backend/product "4 ana tür + personel rolü" ve "tek hesap çok rol"; QA 5.2, 5.14, 5.15.
- Sorun ve gerekçe: Şemam zaten `kullanici` ve `kullanici_rol` (çoktan çoğa) ile uyumlu; kabul: `kullanici.tur` (yonetici|ogretmen|ogrenci|veli) yok, rol kümesi yeterli, personel alt rolleri de `rol` satırı. Ek: veli bağı **18. yaş günü** otomatik değil, yönetim onaylı kapanır (iş + uyarı); kapanınca bekleyen ödemeler veliye açık kalır (`odeyen_kisi_id` satıştadır). Seri ders: `seri_id` ile "yalnız bu / bu ve sonrası / tüm seri" ayrı **iptal kapsamı** alanıdır (`iptal.kapsam`); her oturum bağımsız hak etkisi üretir, kısmi başarısızlık için iş kimliği idempotent. İkinci veli: ödeme/randevu yetkisi `veli_ogrenci` üzerinde bayrak (`odeme_yetkisi`, `randevu_yetkisi`), varsayılan ikisine de eşit; ihtilafta son işlem geçerli, her ikisine bildirim.
- Kullanıcıya etkisi: Tek hesapla hem öğretmen hem veli olunabilir; 18 yaşında veliye ani erişim kesilmesi olmaz.
- Alternatif öneri: İkinci velinin yetkisini MVP'de tek tuş "eşit"e kilitle; bayraklar şemada hazır kalsın.
- Öncelik: Normal
- Lider kararı: (bekliyor)

## Bana gelen itirazlara özet yanıt
- Backend (RLS backend'i bağlar): kabul, bkz. İtiraz 1; RLS ikinci kilit, kapsamı daraltıldı.
- Product (hak türleri, 3.1): kısmen kabul (acilis, aktarım çifti), ayırma/tüketim reddi (İtiraz 5).
- Product/backend/QA (doğum tarihi): kabul (İtiraz 2).
- Backend (kuruş): kabul (İtiraz 4a).
- QA (append-only, yarış testi): şema kısıtları yazılı: `UNIQUE(randevu_id) WHERE tur='kullanildi'`, `UNIQUE(iptal_id,tur)`, `UNIQUE(idem_anahtari)`, bakiye >= 0 tetikleyicisi, EXCLUDE; QA bunlara 100 paralel istek testini yazsın.
- UI/UX (menü sadeleştirme, "Veliler" sekme): veri modeline etkisi yok; ayrı "Veli" kaydı kalır, arayüz sekmesi serbest.
