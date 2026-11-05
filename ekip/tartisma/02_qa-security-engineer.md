# Tur 2: qa-security-engineer itirazları ve yanıtları

Okunanlar: PROTOKOL.md, CLAUDE.md, 7 Tur 1 raporu. Yalnız önemli konular; 8 itiraz. Lider kararı alanları liderindir.

## İtiraz 1 (kimden: qa-security-engineer -> data-architect; bilgi: product-architect, backend-developer)
- İtiraz edilen karar: `ogrenci.dogum_yili` saklanır, tam doğum tarihi toplanmaz (data-architect 2. bölüm).
- Sorun ve gerekçe: 13 ve 18 sınırı yıl bilgisiyle kesin hesaplanamaz. Bu sınırlar rıza, hesap açma, veli bağı ve ödeme yetkisini belirler. Test ölçütü ("tam 13. ve 18. yaş günü") yazılamaz. Üç rapor (product, backend, QA) aynı noktaya geldi.
- Kullanıcıya etkisi: 17 yaşını bitirmemiş birine yetişkin yetkisi verilebilir veya 13 yaşını bitirmemiş çocuğa hesap açılabilir. Bu bir KVKK ve çocuk verisi ihlalidir.
- Alternatif öneri: Tam doğum tarihi alınır, yalnızca yaş sınıfı türetilir, tarih listelerde ve bildirimlerde gösterilmez. Doğum tarihi alanı yalnız yönetim ve ilgili veli görür. Alan KVKK'da "amaçla sınırlı" gerekçelendirilir.
- Öncelik: Kritik
- Lider kararı: Kullanıcı onayı bekliyor (PLAN'daki "doğum yılı alınır" ifadesi kullanıcıya ait olabilir)

## İtiraz 2 (kimden: qa-security-engineer -> data-architect ve backend-developer; bilgi: product-architect)
- İtiraz edilen karar: Hak defteri ve kontenjan için iki ayrı mekanizma öneriliyor: data-architect `FOR UPDATE` ve advisory lock, backend koşullu sayaç (`dolu = dolu + 1 ... RETURNING`). Product-architect ayrıca "ayırma / serbest bırakma / tüketim" türlerini ekliyor. Data-architect'in `UNIQUE (randevu_id) WHERE tur='kullanildi'` kısıtı bu türlerle çakışır.
- Sorun ve gerekçe: Sayaç, iptal, telafi ve toplu iptalde defterden sapabilir. Birden çok yöntem varsa yarış testi her yolu ayrı kapsamak zorunda kalır. Tür kümesi belirsizken "hak iki randevuda harcanmaz" kısıtı yazılamaz.
- Kullanıcıya etkisi: Çift hak harcama, dolu derse kayıt veya "boş görünen dolu ders". Doğrudan para ve güven kaybı.
- Alternatif öneri: (a) Tek mekanizma: oturum satırı kilidi, sayaç tutulmaz, doluluk aktif randevulardan sayılır (gerekirse türetilmiş görünüm). (b) Defter türleri Tur 3'te tek kümede kilitlenir ve her tür için "tek tek, bir kez" kısıtı yazılır. (c) QA'ya şunlar verilir: tür geçiş tablosu, her tür için benzersizlik kısıtı, 100 paralel istekle çalışan gerçek-DB yarış testi.
- Öncelik: Kritik
- Lider kararı: Revizyon bekleniyor (data-architect ve backend ortak karar)

## İtiraz 3 (kimden: qa-security-engineer -> product-architect)
- İtiraz edilen karar: İade ve hak düzeltmede "oluşturan != onaylayan", ancak "eşik ayarlanabilir"; "iptalde iade" = hak iadesi, para iadesi ayrı akış (K1).
- Sorun ve gerekçe: Eşik sıfıra çekilebilir ve kural fiilen kapanır. K1 yorumunu destekliyorum (hata yüzeyi azalır) ama eksikleri var. Hak iadesinde "orijinal bitiş korunur" derken bitiş geçmişse ne olacağı belli değil. Para iadesi için ödenen tutarın mı liste fiyatının mı esas alındığı yazılmamış; ben ödenen tutardan yanayım (product ile hemfikir).
- Kullanıcıya etkisi: Tek kişinin kendi onayladığı iade veya hak düzeltmesi, kötü niyet ve hata riskini büyütür. Muhasebe farkı ve itiraz doğurur.
- Alternatif öneri: Eşik yalnız Süper yönetici ikinci onayı için ayarlanabilir; "talep eden != onaylayan" kapatılamaz sabit kural olur. Tek yönetici olan akademi için ikinci kişi (yedek süper yönetici) zorunlu. Süresi geçmiş bitişte hak iadesi "yandı" olarak netleşir ve yönetim istisnası denetim kaydıyla yapılır.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (K1 iade anlamı [KARAR] metnine dokunur)

## İtiraz 4 (kimden: qa-security-engineer -> frontend-developer; bilgi: backend-developer, devops-engineer)
- İtiraz edilen karar: Next.js yerine Vite SPA önerisi ve Capacitor için statik paket; mobilde oturum belirteci, web'de çerez; geliştirmede MSW sahte uçlar.
- Sorun ve gerekçe: Yığın değişikliği CLAUDE.md koruma kuralına girer. Karar PLAN'da [ÖNERİ] ama lider/kullanıcı onayı şart. Güvenlik tarafında kabul şartlarım: (1) Mobil belirteç Keychain/Keystore'da, WebView localStorage'da değil. (2) Web çerezi HttpOnly, Secure, SameSite ve çerez kullanılan her yazma çağrısında CSRF koruması. (3) CSP ve güvenlik başlıkları SPA statik sunumunda da nginx'ten verilir. (4) MSW yalnız birim ve geliştirme içindir; sözleşme testleri gerçek API ve gerçek DB'ye karşı koşar, yoksa yetki sızıntıları gizlenir.
- Kullanıcıya etkisi: Belirteç sızıntısı hesap ele geçirmedir. Sahte uçla geçen testler üretimde yetki açığı bırakır.
- Alternatif öneri: Seçim ne olursa olsun yukarıdaki dört madde Faz 0 kabul ölçütü olur. Yığın kararı lider ve kullanıcıya gider; QA her iki yığın için aynı güvenlik şartını arar.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (yığın değişikliği)

## İtiraz 5 (kimden: qa-security-engineer -> devops-engineer)
- İtiraz edilen karar: Pilotta yalnız günlük `pg_dump` (Katman 1), WAL arşivi (PITR) canlıya geçişte.
- Sorun ve gerekçe: Ödeme ve hak defteri pilotta da gerçek paradır. Günlük yedekle RPO yaklaşık 24 saattir; webhook mutabakatı ödemeyi kurtarır ama randevu, yoklama ve manuel dekont onayları kaybolur. "Pilot" gerçek öğrenci ve gerçek ödeme demekse risk kabul edilmiş sayılamaz.
- Kullanıcıya etkisi: Bir günlük randevu, yoklama ve dekont onayı kaybı; öğrenci hakkı ve para uyuşmazlığı; telafisi elle ve itibar maliyetli.
- Alternatif öneri: Gerçek ödeme açıldığı gün WAL arşivi de açılır (pgBackRest/WAL-G), maliyeti düşük. Aylık geri yükleme testine "hak defteri bakiye mutabakat sorgusu geçti mi" kontrolü zorunlu eklenir (zaten var, QA kabul ölçütü yapılır). Yedek şifre anahtarının tek kişide olması da risk: ikinci kişi/ayrı kasa.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (RPO/RTO ve maliyet kabulü)

## İtiraz 6 (kimden: qa-security-engineer -> ui-ux-designer; bilgi: frontend-developer)
- İtiraz edilen karar: Mobil "Bugün" iş kuyruğunda büyük tek dokunuşluk "Onayla/İncele" düğmeleri; hata metinleri "ne oldu, neden, ne yapmalı" (Türkçe ilkeler 3).
- Sorun ve gerekçe: (a) Dekont veya iade onayı tek dokunuşla ve tutar, ad, dekont görüntüsü görülmeden verilmemeli; hızlı onay kazara onaya yol açar. (b) Giriş, kod doğrulama, parola sıfırlamada "bu e-posta kayıtlı değil" veya "kod doğru ama süre dolmuş" gibi ayrıntılı metinler hesap varlığını sızdırır. (c) 403 yerine 404 tercihim ekran metnini "bu sayfa yok" yapar; "yetkin yok" demek varlık sızdırır.
- Kullanıcıya etkisi: Kazara ödeme onayı; hesap numaralandırma ve hedefli oltalama.
- Alternatif öneri: Onay ekranında tutar, kişi ve dekont görüntüsü açılmadan "Onayla" pasif kalır; hassas onayda yeniden doğrulama web ve mobilde eşdeğer (şifre/kod; mobilde biyometri yalnız kısayol). Kimlik doğrulama hataları tek genel metin kullanır ("E-posta veya şifre eşleşmedi"). Yetkisiz kaynak için tek genel "Bulunamadı" ekranı. UI ilkelerine "güvenlik istisnası" maddesi eklenir.
- Öncelik: Yüksek
- Lider kararı: Revizyon

## İtiraz 7 (kimden: qa-security-engineer -> backend-developer)
- İtiraz edilen karar: Çocuk 18'e girince veli bağlantısının "worker işiyle otomatik pasifleşmesi"; 13-17 için "veli yalnız görüntüleme + ödeme".
- Sorun ve gerekçe: Erişim worker'ın çalıştığı ana bağlıysa, yaş dönümü ile worker arasındaki pencerede veli yetkisiz erişir; worker çökerse süresiz sürer. Yaş sınıfı kolon olarak tutulmamalı (data-architect de aynı fikirde), her isteğin yetki kararında hesaplanmalı. Ayrıca veli çocuk adına neyi görür (13+ için iç yazışma/not) tanımsız.
- Kullanıcıya etkisi: Reşit olmuş kişinin verisini eski veli görmeye devam edebilir (KVKK); ters yönde 13'ü doldurmuş çocuğa veli adına randevu açılabilir.
- Alternatif öneri: Politika fonksiyonu yaşı o anki tarihten hesaplar; worker yalnızca bildirim ve temizlik yapar, güvenlik kapısı değildir. 13+ çocuğun yazışma ve notları veliye kapalı varsayılan, açmak ayrı onaylı bir ayar. Sınır testleri (13. ve 18. gün, gece yarısı, sahte saat) kabul ölçütü.
- Öncelik: Yüksek
- Lider kararı: Revizyon

## İtiraz 8 (kimden: qa-security-engineer -> devops-engineer; bilgi: frontend-developer)
- İtiraz edilen karar: Hata izleme için Sentry "SaaS ise veri temizleme ile", DNS vekili (Cloudflare) "değerlendirilir", test ortamı aynı VPS'te ayrı Compose projesi.
- Sorun ve gerekçe: Hata yüklerinde çocuk adı, telefon ve dekont yolu gibi kişisel veri yurt dışına çıkabilir. Aynı VPS'teki test ortamı, ele geçirildiğinde canlı veritabanı, `.env` ve yedek ağına yan hareket yolu açar. Test ortamının canlı veriyle beslenmeyeceği kuralı ise denetlenmiyor. Çevrimdışı önbellek (PWA) kapsamı da KVKK için tanımsız.
- Kullanıcıya etkisi: Sızıntı veya yasal yükümlülük; test sızıntısı canlıyı etkiler.
- Alternatif öneri: Self-host hata izleme (GlitchTip) varsayılan; SaaS yalnız veri silme kuralları test edilirse. DNS yalnız DNS (gri bulut). Test ortamı ayrı kullanıcı, ayrı ağ, ayrı sır; `test.` alt alanı kimlik doğrulamalı ve IP kısıtlı; CI'de "canlı veri dökümü test'te yok" kontrolü. Çevrimdışı önbellek yalnızca program ve ders adı gibi düşük hassasiyetli alanları tutar, ödeme, veli telefonu, dekont, çocuk notu tutmaz; çıkışta silinir.
- Öncelik: Normal
- Lider kararı: Revizyon

## Kendi raporuma gelen sorulara/itirazlara yanıt
Raporlar bağımsız yazıldığı için doğrudan itiraz yok; aşağıdakiler diğer uzmanların QA'dan istediği şeylerin yanıtıdır.
- backend-developer, Redis yerine pg-boss: QA destekliyor. İş verisiyle aynı transaction'da kuyruğa yazmak outbox ve test kolaylığı sağlar; bileşen sayısı (saldırı yüzeyi) azalır. Karar backend/devops ile, ölçek gelince BullMQ soyutlamasıyla.
- frontend-developer, cihaz matrisi ve iki görünümlü e2e: Web masaüstü 1280 px, mobil 390 px emülasyon her akışta; gerçek cihaz turu yalnız Android orta sınıf + iPhone ile sürüm öncesi. Parity testi (her ekran iki kayıt) kabul ölçütüdür.
- ui-ux-designer, erişilebilirlik: Kontrast + klavye + ekran okuyucu + 44 px dokunma alanı + 200% yakınlaştırma kabul listesine alındı (axe + elle tur).
- devops-engineer, ortak güvenlik maddeleri: SSH/ağ sertleştirme, gitleaks, yedek şifreleme, dekont imzalı URL testleri CI'a bağlanacak; yetkisiz erişim matris testi her birleştirmede.
- product-architect, MVP-A/B dilimleme: Kabul ediyorum; ancak hak defteri, ödeme, yetki matrisi, yoklama, iptal/iade testleri MVP-A'nın "bitti" kapısıdır, ertelenemez. Min katılımcı otomatik iptali MVP-B'ye kayarsa tek ödün odur.
- product-architect, rol sayısı (4 tip + personel şablonları): destekliyorum; matris testi bu iki katmanı birlikte üretir.
- Açık: [AÇIK] ölçek için yük testi varsayımı 500 öğrenci / 30 öğretmen, kullanıcı gerçek sayıyı verince güncellenir.
