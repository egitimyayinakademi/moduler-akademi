# Tur 2: UI/UX Tasarım Uzmanı itirazları ve yanıtları

Okunanlar: PROTOKOL, CLAUDE.md, 7 Tur 1 raporu. Biçim: PROTOKOL itiraz biçimi. [KARAR] maddelerine dokunulmadı.

## İtiraz 1 (ui-ux -> product-architect, backend-developer)
- İtiraz edilen karar: "Ödeme beklerken yer tutma yok; ödeme sonrası yer kalmayabilir mesajı" (product 3.3). Kısa tutma 1.1'e atılmış.
- Sorun ve gerekçe: Kullanıcı dersi seçer, öder, sonra "yer kalmadı" görür. Bu ürünün en kötü an'ı; para yatmış, ders yok, iade akışı gerekir. Mesajla uyarmak sorunu çözmez, kullanıcıya taşır.
- Kullanıcıya etkisi: Öğrenci/veli güven kaybeder; yönetime iade ve destek yükü biner; havale/dekont akışında (saatler süren) sorun daha da büyür.
- Alternatif öneri: İyzico akışında 10-15 dk yer tutma MVP-A'ya alınsın. Backend'de atomik sayaç + son kullanma, worker bırakır (zaten kontenjan sayaç tasarımı var). Arayüz: "Yerin 14:52'ye kadar ayrıldı" geri sayım şeridi. Havale için yer tutma yok, ekranda açık söylenir ("Dekont onaylanınca yer garanti olur"); ödeme sonrası dolmuşsa otomatik telafi/iade seçeneği sunulur.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 2 (ui-ux -> backend-developer)
- İtiraz edilen karar: "Hata sözleşmesi: makine kodu + Türkçe kullanıcı mesajı sunucudan döner" (backend 6).
- Sorun ve gerekçe: Türkçe arayüz metni UI/UX'in sorumluluğu (CLAUDE.md). Mesaj sunucuda olursa web ve mobil için ayrı uzunluk/ton yazılamaz, hata üçlüsü (ne oldu, neden, ne yapmalı) ve çocuğun adıyla veli metni kodu değiştirmeden düzenlenemez. Aynısı WhatsApp şablonları için geçerli: Meta onayı sonrası metin değişmez, ilk metin yanlış yazılırsa günlerce bekleriz.
- Kullanıcıya etkisi: Tutarsız ton, "Hatalı giriş yaptın" gibi suçlayıcı mesajlar, mobilde taşan metin.
- Alternatif öneri: Sunucu yalnız kod + parametre döner (`KONTENJAN_DOLU`, `{ders, saat}`); metinler istemcide tek metin kaynağında (`packages/shared`, web/mobil ayrı varyant alabilir). WhatsApp/SMS/e-posta şablon metinlerini ben yazarım, Meta'ya göndermeden önce benim onayımdan geçer. Şablon listesi Faz 0 çıktısına girsin.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 3 (ui-ux -> data-architect)
- İtiraz edilen karar: "Tam doğum tarihi toplanmaz, yalnız doğum yılı" (data 2, 5).
- Sorun ve gerekçe: Product, backend ve QA aynı sınır sorununu bağımsız buldu: 13 ve 18 yaş sınırı yıl bilgisiyle kesin hesaplanamaz. Yanlış sınıflama = yanlış veli yetkisi. Veri minimizasyonu gerekçesi güçlü ama amaç sınırlı ve meşru. Formda gün/ay/yıl alanı kullanıcıya ek yük değil.
- Kullanıcıya etkisi: Yanlış kısıt: 13 yaşını yeni dolduran çocuğun velisi hâlâ randevu alabilir ya da 18 yaş dönümünde veli erişimi yanlış kesilir. Yönetimde "bu yaş doğru mu?" belirsizliği.
- Alternatif öneri: Tam doğum tarihi; arayüzde "Yaş sınırlarını doğru uygulamak için" tek satır açıklama. Yaş dönümünde yönetim "Bugün" kuyruğunda "Defne 13 yaşına girdi: hesap/veli ayarını gözden geçir" kartı görür. Plan metnindeki "doğum yılı" ifadesi kullanıcı kararıysa değişiklik onay ister.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (PLAN'daki ifade [KARAR] ise)

## İtiraz 4 (ui-ux -> kendi önerim; QA ve product ile uzlaşı)
- İtiraz edilen karar: Kendi raporumdaki "6 sn Geri al her onayda" ilkesi (Bölüm 6, yoklama, toplu işlem).
- Sorun ve gerekçe: Para ve hak hareketlerinde (dekont onayı, iade, hak düzeltme, toplu iptal) 6 sn geri alma görsel olarak vaat eder ama gerçek geri alma çoğu zaman imkânsız: hak tanımlandı, WhatsApp gitti, iyzico iadesi çağrıldı. Hak defteri append-only olduğu için "geri al" ters satır olur ve denetim izini kirletir.
- Kullanıcıya etkisi: Yanlış güven; kullanıcı geri aldığını sanır, bildirim zaten gitmiştir.
- Alternatif öneri: Geri al yalnız yan etkisiz işlemlerde (taslak, yoklama işaretleme, seçim) kalır. Para/hak/bildirim üreten işlemlerde gecikmeli gönderim yok; bunun yerine onay özeti ("12 öğrenciye telafi hakkı tanımlanacak, 12 WhatsApp gidecek") + gerekçe + sonuç ekranı. Toplu iptalde önizleme (backend zaten önizleme ucu öneriyor) tek koruma.
- Öncelik: Yüksek
- Lider kararı: (boş)

## İtiraz 5 (ui-ux -> qa-security-engineer, frontend-developer)
- İtiraz edilen karar: "Biyometrik yeniden doğrulama yalnız mobilde tanımlı" (QA 5.10) ve frontend'in ek-parametre `platform/` arayüzü.
- Sorun ve gerekçe: QA haklı: işlev eşitliği bozuluyor. Yönetim web'de hassas işlemde ne görecek tanımsız.
- Kullanıcıya etkisi: Webde sessiz atlama (güvenlik açığı) ya da mobilde yedek yol olmaması (biyometri kapalı kullanıcı kilitlenir).
- Alternatif öneri: Tek "Güvenlik onayı" adımı, iki yüz: web = şifre veya kod alanı (yan panelde), mobil = biyometri istemi, "Şifreyle onayla" yedek bağlantısı. Hassas işlem listesi tek kaynaktan (backend izin tablosu) gelir, iki platform aynı işlemlerde sorar. Erişilebilirlik ölçütüne (QA'ya yanıt): kontrast WCAG AA, klavye ile tüm akışlar, ekran okuyucu etiketleri, 44 px dokunma alanı, hareket azaltma; hepsi kabul listesine girsin, ben ölçütleri yazarım.
- Öncelik: Normal
- Lider kararı: (boş)

## İtiraz 6 (ui-ux -> frontend-developer)
- İtiraz edilen karar: Düzen eşiği "<=700 mobil; 701-1024 web daraltılmış" ve `defineScreen` tek kayıtta çift görünüm (frontend 3).
- Sorun ve gerekçe: Çift kayıt zorunluluğunu destekliyorum (işlev eşitliği derleme zamanında). Ama tablet için "web daraltılmış" yetmez: dik tablette yan menü + tablo kalabalık, alt gezinme gerekir. Ayrıca 700 px eşiğini yalnız genişlikle bağlamak, geniş telefon yatay modunda (~800 px) web düzenini getirir.
- Kullanıcıya etkisi: Öğrenci/öğretmenin en sık kullandığı cihaz sınıfında (tablet, yatay telefon) ne mobil ne web hissi.
- Alternatif öneri: Üç aralık, iki düzen: <=700 ve (dokunmatik + yükseklik <=500) = mobil düzen; 701-1024 = web düzen, yan menü yalnız simge rayı, tablo yerine satır listesi, detay sağ panel yerine ekranın yarısı; >1024 tam web. Yan panel ve alt sayfa tek veri bileşeninin iki kabuğu olur (sorunuza evet). Rol başına sabit sekme seti yapılandırma dosyasından okunsun (sorunuza evet); yetki yalnız kalemi gizler, yerine başkasını koymaz. Radix ve kütüphane odak halkaları jetonla mavisiz yapılsın.
- Öncelik: Normal
- Lider kararı: (boş)

## İtiraz 7 (ui-ux -> product-architect)
- İtiraz edilen karar: Yönetim menüsünü ~10 kaleme indirme ve "Veliler Öğrenciler içinde sekme" (product 5).
- Sorun ve gerekçe: Sadeleştirme yönünde hemfikiriz; benim 5 grup önerim ile sizin 10 kalem önerimiz çakışmıyor ama birleşmeli. Fark: ben Öğrenci/Veli/Öğretmen'i tek "İnsanlar" sayfası yapıyorum; siz öğretmeni ayrı bırakıyorsunuz. Öğretmen yönetimi (müsaitlik, branş) ders planlamayla iç içe, kişi kaydından farklı.
- Kullanıcıya etkisi: Müsaitlik girmek için kişi listesinde aramak zorunda kalmak; ya da iki yerde aynı iş.
- Alternatif öneri: Ortak çözüm: Bugün, Program (Takvim/Dersler/Randevular), İnsanlar (Öğrenci, Veli sekmeli; Öğretmen müsaitliği Program içinde "Öğretmenler" görünümü), Para (Finans 4 alt sayfa + Paketler), Ayarlar (Kurslar/Branşlar, Bildirimler, Raporlar, Destek 1.1, Personel). "Ürün kararları" ve "Durum örnekleri" ayar sekmeleri üründen çıkar; durum sözlüğü Yardım'a taşınır (sorunuza yanıt). Destek menüsü 1.1 işaretli, MVP'de görünmez. Aynı kişinin çok rolü (yetişkin öğrenci + veli) için üstte rol değiştirici tasarlayacağım; Tur 3'e girer.
- Öncelik: Normal
- Lider kararı: (boş)

## İtiraz 8 (ui-ux -> product-architect)
- İtiraz edilen karar: Öğrenci iptalinde "tek adım hak iadesi; para iadesi ayrı akış, iptal ekranında seçenek sunulmaz" (product 6, K1 yorumu).
- Sorun ve gerekçe: Tek adım yaklaşımı UX açısından iyi; ama K1 [KARAR] metni "iade / aktarım / fark ödeyerek geçiş" üç seçeneği kullanıcıya vermiş. Hak iadesi mi para iadesi mi belirsizken ekranı kilitlemek erken. Bir de yetişkin öğrenci "paramı istiyorum" yolunu iptal ekranında bulamazsa destek açar.
- Kullanıcıya etkisi: Aranan seçeneği bulamayan kullanıcı, yanlış anlaşılan iptalde hak kaybı sandığını yaşar.
- Alternatif öneri: Varsayılan tek büyük eylem "Hakkımı geri ver", altında ikincil metin bağlantıları "Başka derse geç" ve (varsa) "Para iadesi iste" (finans talebi açar). Fark ödeyerek geçiş yalnız hedef ders daha pahalıysa görünür. Üç seçenek kart olarak sunulmaz. Yorum kullanıcıya sorulana kadar prototipte iki ikincil bağlantı da bulunur.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (K1 [KARAR] yorumu)

## Gelen sorulara kısa yanıt
- Frontend: Yan panel/alt sayfa tek bileşen iki kabuk: evet. Sabit sekme seti yapılandırmadan: evet. Tablet: İtiraz 6.
- Product: Ürün kararları/Durum örnekleri üründen çıkar, durum sözlüğü Yardım'a (İtiraz 7). MVP-A/B dilimlemesine uyumluyum; 1.1 ekranları menüde görünmez.
- QA: Erişilebilirlik ölçütü kabul listesine girsin (İtiraz 5); iptal reddi/hak yanması çelişkisi (QA 5.4) için metin: süre dışında "İptal süresi geçti. Katılamıyorsan öğretmeni bilgilendir; hak kullanılmış sayılır." ve yönetici istisnası ayrı ekran.
- Devops/frontend: Google Fonts kendi sunucumuzdan (KVKK ve çevrimdışı); "Güncelle" uyarısı ve bakım penceresi ekranları için metin ben yazarım.
