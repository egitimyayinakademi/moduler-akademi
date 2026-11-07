# Backend Geliştirici: Tur 1 Bağımsız Analiz

Kaynaklar: PLAN.md v4, MOBIL_PLAN.md, CLAUDE.md, PROTOKOL.md. Kod yazılmadı. Etiketler: [PLAN] plandaki karara uyar, [ÖNERİ] benim önerim, [İTİRAZ] Tur 2'ye taşınacak.

## 0. Önce çelişki: "4 rol" mu, 8 rol mu?
- Görev tanımı ve CLAUDE.md "yönetici/öğretmen/öğrenci/veli" diyor. PLAN.md Bölüm 3 ise Süper yönetici, Yönetici, Finans, Planlama, Destek, Öğretmen, Öğrenci, Veli diyor (matris, hassas işlem kuralları buna göre yazılı).
- [ÖNERİ] Veri modelinde 4 **temel hesap türü** (yönetici/öğretmen/öğrenci/veli) + yönetici türü hesapta **personel rolü** (süper yönetici, finans, planlama, destek) olarak ele alınır. Böylece iki metin de doğru kalır. Lider netleştirsin; yetki matrisi buna bağlı.

## 1. Mimari ve teknoloji [PLAN: Bölüm 12 uyumlu]
- **Modüler monolit**, tek repo, tek dağıtım birimi + ayrı worker süreci. Yığın: Next.js + TypeScript (route handler'lar API'yi sunar), PostgreSQL, Redis kuyruğu. Yığını değiştirmiyorum.
- Modül sınırları (klasör düzeyinde, birbirinin tablosuna doğrudan yazmaz, servis çağırır): `kimlik`, `kisiler`, `ders` (oturum, randevu, yoklama), `paket-hak` (defter), `finans` (satış, ödeme, iade, dekont), `bildirim`, `sistem` (ayar, denetim, içe aktarım).
- Katmanlar: route handler (ince) → servis (iş kuralı, transaction sınırı) → depo (SQL/ORM). Doğrulama Zod ile, girdi şeması tek yerde; aynı şema istemci tipini üretir.
- Worker işleri: hatırlatma (24 sa/1 sa), min katılımcı kontrolü, hak/telafi son kullanma ve 7g/1g uyarıları, bildirim gönderimi (outbox), iyzico mutabakatı, 30 gün sonra ders kaydı bağlantısı kaldırma, bekleyen ödeme kontrolü.
- [İTİRAZ, düşük] Redis ek bir bileşen (VPS'te bakım, yedek, izleme). Yük küçükse **PostgreSQL tabanlı kuyruk (pg-boss)** aynı işi tek bağımlılıkla yapar ve işi, iş verisiyle aynı transaction'da kuyruğa atabilir (outbox için büyük avantaj). Plan Redis diyor; ölçek [AÇIK] olduğundan data-architect ve devops ile Tur 2'de tartışılsın. Ölçek büyürse BullMQ'ya geçiş soyutlama arkasında mümkün.
- Anlık eşitleme: SSE (WebSocket'ten basit, Nginx arkasında kolay, tek yönlü bildirim yeterli). Olaylar küçük: "varlık değişti" + kimlik; istemci veriyi API'den yeniden çeker (yetki sızıntısı olmaz). Redis yoksa PG LISTEN/NOTIFY.
- Oturum: sunucu tarafı oturum tablosu + HttpOnly/Secure/SameSite cookie. Capacitor'da kabuk sunucu adresinden yüklenirse aynı cookie işler; paketli yüklenirse token + yenileme gerekir. [ÖNERİ] Mobil sürüm 1.1'de olduğundan MVP'de cookie, ama oturum katmanını "oturum kimliği" soyutlamasıyla yaz (cihaz listesi, uzaktan çıkış zaten isteniyor).
- Parola: argon2id. Yönetim hesabında TOTP 2FA zorunlu; öğrenci/veli/öğretmen için e-posta+şifre sonrası WhatsApp/SMS kodu (6 hane, 5 dk, 5 deneme, hız sınırı, kod hash'li saklanır).
- Para: tüm tutarlar **tamsayı kuruş** (integer), ondalık float yok. Saat: DB'de UTC, iş kuralı Europe/Istanbul; "ders başlangıcından 6 saat önce" hesapları tek yardımcı fonksiyonda.

## 2. Yetkilendirme modeli
- Üç savunma halkası, hepsi sunucuda: (1) oturum + rol, (2) **eylem izni** (`ogrenci.duzenle`, `odeme.onayla`, `iade.onayla`, `hak.duzelt` ... PLAN matrisinden üretilen izin tablosu; matris ayarlanabilir olduğundan DB'de rol→izin), (3) **kaynak sahipliği** (satır düzeyi: bu öğrenci bu veliye bağlı mı, bu ders bu öğretmenin mi).
- Her endpoint bir `politika(kullanici, eylem, kaynak)` fonksiyonundan geçer; politika yoksa varsayılan **ret**. İstemcideki menü gizleme güvenlik sayılmaz.
- Kapsamlar:
  - Öğrenci: yalnız kendi randevu/hak/ödeme; yalnız yayındaki açık oturumları görür.
  - Veli: yalnız `veli_ogrenci` bağlantısındaki çocuk. **Veli bağlantısı yalnız 18 yaş altı öğrenci için geçerli**; çocuk 18'e girdiğinde bağlantı otomatik pasifleşir (worker işi), veli erişimi kesilir, bildirim ve KVKK etkisi lider/hukukla netleşir.
  - Veli randevu yetkisi: yalnız 13 yaş altında; 13-17'de salt görüntüleme + ödeme. Servis katmanında `kimAdinaIslem` kuralı olarak kodlanır (13 yaş altı çocuğun kendi hesabı yok; işlem veli hesabından çocuk profili adına).
  - Öğretmen: yalnız kendi oturumları ve o oturumların katılımcılarının gerekli alanları (telefon/ödeme görünmez).
  - Personel: izin matrisi. Hassas işlemler (iade, hak düzeltme, ödeme reddi, yetki değişimi, toplu iptal): gerekçe zorunlu, onay özeti, **yeniden doğrulama** (2FA/parola), denetim kaydı aynı transaction'da. Kimse kendi yetkisini yükseltemez; son süper yönetici silinemez.
- **Risk: yaş hesabı.** PLAN "doğum yılı alınır" diyor. 18 ve 13 sınırları yıl bilgisiyle kesin hesaplanamaz (aynı yıl doğanlar, yıl sonu). [İTİRAZ, product-architect/data-architect] Ya tam doğum tarihi alın ya da sınırı muhafazakâr uygulayın (yıl bazında "18 olabilir" ise veli bağlantısı yönetim onayıyla kalkar). Tavsiyem tam doğum tarihi (KVKK minimizasyonuyla çelişmez, amaç sınırlı).
- Test: her endpoint için rol×kaynak matrisi otomatik üretilen yetkisiz erişim testi (qa ile ortak).

## 3. Ödeme: iyzico + manuel
Etki notu (finans akışı): hak tanımlama yalnız ödeme "başarılı" durumuna geçişte, tek transaction'da. Gözden geçirenler: data-architect, qa-security-engineer.
- **iyzico (checkout form):** sipariş oluştur (`satis` + `odeme: bekleniyor`, benzersiz `conversationId`/`basketId`) → iyzico form token → callback/webhook. Hak, **yalnız doğrulanmış sunucu bildirimiyle** verilir: imza doğrula, ardından iyzico'dan ödeme sorgusunu (retrieve) çağırıp tutar/durum/para birimi sipariş kaydıyla eşleştir (webhook gövdesine güvenme). Tarayıcı dönüşü (redirect) hak vermez, yalnız durumu gösterir.
- **Tekrar koruması:** `odeme.saglayici_ref` UNIQUE; webhook işleyicisi `INSERT ... ON CONFLICT DO NOTHING` + durum makinesi (bekleniyor → başarılı geçişi bir kez). Hak defteri satırında `kaynak_odeme_id` için kısmi UNIQUE indeks ("hak_verildi" satırı ödeme başına bir). PLAN Bölüm 14'ün ilk kuralı böylece veritabanı düzeyinde garanti.
- Belirsiz sonuç (zaman aşımı, kullanıcı sekmeyi kapattı): durum "ödeme kontrol ediliyor"; yeniden ödemeye izin vermeden önce iyzico sorgusu. Worker 5 dk/30 dk/24 sa aralıklı mutabakat yapar; hâlâ belirsizse yönetime uyarı.
- **İade:** tutar = kalan hak × (paket fiyatı ÷ ders sayısı), kuruşa yuvarlama kuralı tek yerde (öneri: son dersin payı farkı alır, toplam iade fiyatı geçmez). iyzico iade API'si idempotent çağrılır (`iade` kaydı önce yazılır, sonra API; başarısızsa "iade bekliyor" kalır, yeniden denenir). Hak defterine negatif satır aynı transaction'da.
- **Manuel (havale/dekont):** dekont yükleme (tür/boyut doğrulama, virüs taraması opsiyonu, rastgele isimle özel depoda, imzalı kısa ömürlü URL, doğrudan statik servis yok). Durumlar: kontrol ediliyor → onay / eksik bilgi / tutar uyuşmazlığı / yanlış hesap / reddet. Onaylayan finans/yönetim, gerekçe + denetim. Aynı dekont dosyasının özeti (hash) iki ödemede kullanılırsa uyarı. Onay → aynı hak tanımlama servisi (iyzico ile ortak kod yolu, tek `odemeyiBasariliYap()`).
- Kart verisi sunucuya hiç gelmez; log'lara ödeme gövdesi yazılmaz (maskeleme).
- Veli ödemesi: ödeyen kullanıcı ≠ hak sahibi öğrenci; `odeme.odeyen_kullanici_id` ve `ogrenci_id` ayrı tutulur.

## 4. WhatsApp bildirim tasarımı
- **Outbox deseni:** iş olayı (ör. randevu onaylandı) ile `bildirim_kaydi` satırı **aynı transaction'da** yazılır; worker kuyruktan gönderir. Olay kaybolmaz, çift gönderim olmaz.
- Tekrar önleme anahtarı: `(olay_turu, olay_kimligi, alici_id, kanal)` UNIQUE. Hatırlatma "24 sa" ve "1 sa" ayrı olay türü.
- Kanal sırası: WhatsApp (onaylı şablon, kullanıcının izni `onay` tablosunda) → başarısızsa e-posta/uygulama içi → yönetim uyarısı. Giriş kodu: SMS (WhatsApp da seçenek). Kod mesajı bildirim kuyruğundan geçer ama öncelikli ve kısa ömürlü.
- Şablon kayıt defteri: şablon adı, dil (tr), parametre listesi, Meta onay durumu. Kod yalnız onaylı şablon adını çağırır; parametre sayısı derleme/test zamanında doğrulanır. Serbest metin yalnız 24 saatlik müşteri hizmet penceresi içinde (MVP'de gerekmez, kullanma).
- Sağlayıcı soyutlaması: `MesajKanali` arayüzü (WhatsAppCloud, YerliSaglayici, Sms, Eposta). Sağlayıcı kararı [AÇIK]; Meta Cloud mu yerli mi seçimi koda sızmaz. Durum geri bildirimi (iletildi/okundu/hata) webhook ile `bildirim_kaydi` günceller; imza doğrulanır.
- Hız sınırı/yeniden deneme: üstel geri çekilme, 5 deneme, kalıcı hata sınıflandırması (numara yok, izin yok → yedek kanala hemen düş). Toplu iptalde yüzlerce mesaj için kuyruk hız ayarı.
- Gizlilik: mesajda en az kişisel veri (çocuğun adı ve ders saati; ödeme tutarı/borç ayrıntısı bağlantıya bırakılır). Derin bağlantı kısa ömürlü olmaz ama girişi gerektirir (bağlantıda sır yok). Ticari ileti (kampanya) ile bilgilendirme ayrımı: şablon kategorisi alanı; kampanya şablonu İYS/rıza kontrolü olmadan gönderilmez [DOĞRULA].
- 13 yaş altı: bildirim yalnız veliye. 2 veli bağlıysa ikisine (PLAN kararı).

## 5. Ders hakkı, iptal ve telafi iş mantığı
- **Hak defteri (append-only):** satır türleri: `hak_verildi`, `kullanildi`, `iade`, `telafi`, `aktarim_cikis/giris`, `fark`, `duzeltme`, `suresi_doldu`. UPDATE/DELETE yetkisi DB rolünde kapalı (tetikleyici veya izin). Bakiye = satırlardan hesap; performans için salt okunur görünüm/materialized değer, kaynak her zaman satırlar.
- **Hak tüketimi:** birden fazla geçerli paket varsa bitiş tarihi en yakın olan (PLAN). Aynı öğrencide eşzamanlılık: işlem başında öğrencinin paket satırlarına `SELECT ... FOR UPDATE` (veya öğrenci başına `pg_advisory_xact_lock`). Böylece bir hak iki randevuda harcanmaz. Randevu→hak bağı: `randevu.hak_satiri_id` UNIQUE (kullanıldı satırı randevu başına bir).
- **Kontenjan yarışı:** oturum satırı kilidi veya `UPDATE oturum SET dolu = dolu+1 WHERE id=? AND dolu < max RETURNING` (koşullu atomik artış); sıfır satır dönerse "Son yer az önce doldu" mesajı. Aynı öğrenci aynı oturuma çift randevu: UNIQUE (oturum, öğrenci) aktif durumlarda.
- **Çakışma:** randevu/oturum oluşturmada öğretmen ve öğrenci için zaman aralığı çakışması PostgreSQL `EXCLUDE USING gist (tstzrange)` kısıtıyla DB'de de garanti; servis, çakışan dersi ve saati kullanıcıya döndürür (sessiz kabul yok).
- **Ücretsiz iptal (varsayılan 6 sa):** süre içinde öğrenci seçer: iade / başka derse aktarım / fark ödeyerek geçiş. Süre dışı iptal reddedilir. Seçim sonucu tek transaction: randevu iptal + defter satırı(ları) + gerekirse iade kaydı + bildirim outbox + denetim.
- **Akademi/öğretmen iptali ve "yapamadım":** hak kaybolmaz, `telafi` satırı (60 gün, ayarlanabilir; son kullanma tarihi satırda). Toplu iptal: önce etkilenen liste önizleme endpoint'i (yazmaz), sonra onay + gerekçe ile uygulama; uygulama tek iş (idempotent, iş kimliği) ve kısmi başarısızlıkta yeniden çalıştırılabilir.
- **Min katılımcı:** worker ders başlangıcından 24 sa (ayarlanabilir) önce kontrol eder; min sağlanmamışsa otomatik iptal + telafi + bildirim. Ayar doğrulaması: kontrol süresi > ücretsiz iptal süresi, değilse ayar kaydedilmez (PLAN kararı).
- **Yoklama:** Katıldı/Geç/Katılmadı; tüm katılım girilmeden "tamamlandı" olmaz; 24 sa içinde girilmezse yönetici uyarısı, ders tamamlandı sayılmaz. "Katılmadı" veya geç iptal → hak düşer (satır `kullanildi` kalır), yönetim istisna için `duzeltme`/`iade` satırı ekler (gerekçe + denetim).
- **Süre sonu:** `suresi_doldu` satırı worker ile günlük; 7g/1g uyarı bildirimi. Paket geçerlilik başlangıcı = ödeme onayı tarihi. Kısmi ödeme/taksit yok (hak ancak tam ödemede).
- **Ders saati değişikliği / öğretmen değişikliği:** 24 sa öncesine kadar yönetim; sonrası istisna (denetim). Öğretmen değişince öğrenciye bildirim; itiraz → iptal+telafi akışı.
- Randevu/ödeme/paket durumları için açık **durum makineleri** (izinli geçiş tablosu); izin dışı geçiş 409. Sözlük PLAN Bölüm 6'dan kod sabitine.

## 6. API sınırları
- Stil: REST/JSON, `/api/v1/...`, kaynak odaklı (`/randevular`, `/odemeler`, `/hak-defteri`). Çıktıda iç kimlik yerine opak/uuid. Sürümleme: mağaza uygulamaları eski kalabileceğinden istemci `X-Istemci-Surum` gönderir; sunucu "güncelle" uyarısı döndürebilir (MOBIL_PLAN 5), kırıcı değişiklikte v2.
- Her yazma çağrısı `Idempotency-Key` kabul eder (özellikle randevu, ödeme başlatma, iptal, onay); mobilde ağ kopması çift işlem üretmesin.
- Hata sözleşmesi: makine kodu + Türkçe kullanıcı mesajı (`KONTENJAN_DOLU`, `CAKISMA`, `IPTAL_SURESI_GECTI`...). Çakışma için `ETag/versiyon` (iyimser kilit): "kayıt az önce değişti" 409.
- Sayfalama imleç tabanlı; liste uçlarında rol kapsamı filtresi sunucuda (veli çocuk filtresi istemciden gelen parametreye güvenmez).
- Dış uçlar ayrı ve minimal: iyzico webhook, WhatsApp durum webhook'u, SMS durum, dekont indirme (imzalı URL). Bunlar oturumsuz, imza/gizli anahtar doğrulamalı, IP/oran sınırlı.
- CSV içe aktarım: iki aşamalı (yükle → doğrulama raporu/kuru çalıştırma → onay → uygula), satır başına hata, tek içe aktarım kaydı, geri alınabilir (içe aktarılan kayıtlar `ice_aktarim_id` ile işaretli). Hak bakiyeleri defter satırı olarak (`duzeltme`/`acilis` türü) girilir, doğrudan bakiye yazılmaz.
- Denetim kaydı: servis katmanında, hassas işlemlerle aynı transaction; kim/ne/önce-sonra/gerekçe/IP/cihaz. Değiştirilemez (ekleme-yalnız).
- Günlükleme: yapılandırılmış log, kişisel veri ve tokenlar maskeli; istek kimliği her yerde.

## 7. Riskler (öncelik sırasıyla)
1. **Hak/ödeme tutarsızlığı** (çift hak, kaybolan webhook): çözüm: DB kısıtları + idempotency + mutabakat işi + Bölüm 14 testleri. Kritik.
2. **Yaş/veli sınırı belirsizliği** (yalnız doğum yılı): yukarıda İTİRAZ.
3. **Rol sayısı çelişkisi** (4 vs 8): yetki matrisi başlamadan netleşmeli.
4. **Dış bağımlılık gecikmesi** (iyzico, Meta şablon onayı): sağlayıcı arayüzleri + sahte (fake) uygulamalarla geliştirme; sandbox hesabı kod dışı işler listesinde şimdi başlamalı.
5. **WhatsApp teslim garantisi yok:** yedek kanal + yönetim uyarısı + bildirim merkezi tek doğruluk kaynağı.
6. **Dekont dosyası güvenliği / KVKK** (çocuk ve finans verisi): özel depo, erişim denetimi, saklama süresi [DOĞRULA].
7. **Eşzamanlılık hataları** (kontenjan, hak): gerçek PostgreSQL ile paralel entegrasyon testi şart (mock yetmez).
8. **Redis/worker tek hata noktası:** outbox sayesinde iş kaybolmaz, worker ayakta izleme (devops); VPS tek makine olduğundan yedekten dönüş testi.
9. **Saat dilimi/yaz saati hataları** ders saatinde: tek zaman yardımcısı + test.
10. **Kapsam şişmesi:** MVP sınırı dışındaki (taksit, hakediş, Zoom otomasyonu) servislere şimdiden yer açma; yalnız arayüzleri ayır.

## 8. Diğer uzmanlara sorular (Tur 2 için)
- data-architect: hak defteri değiştirilemezlik (tetikleyici mi rol izni mi), `EXCLUDE` çakışma kısıtı, ORM seçimi (Drizzle/Prisma) ve geri alınabilir migrasyon biçimi, kuyruk (Redis vs pg-boss).
- qa-security-engineer: paralel hak/kontenjan testleri, webhook yeniden oynatma testleri, yetkisiz erişim matris üretimi.
- product-architect: rol modeli (4+personel rolleri), doğum tarihi alanı, 18 yaşa girişte veli bağlantısı, kısmi iadede yuvarlama kuralı.
- devops-engineer: worker süreç izleme, gizli anahtar yönetimi, dekont depolama ve yedeği.
