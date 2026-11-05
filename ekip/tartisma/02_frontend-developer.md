# Tur 2: Frontend Developer itirazları ve yanıtları

Okunanlar: PROTOKOL, CLAUDE.md, 7 Tur 1 raporu. Format: PROTOKOL itiraz biçimi + kimden-kime. "Lider kararı" boş bırakıldı (Tur 3).

## İtiraz 1: API'nin Next.js route handler olarak yazılması
- Kimden-kime: frontend -> backend-developer (bilgi: devops, lider)
- İtiraz edilen karar: Backend R1 §1: "Next.js + TS, route handler'lar API'yi sunar; yığını değiştirmiyorum."
- Sorun ve gerekçe: PLAN §12 Next.js [ÖNERİ]; [KARAR] değil. Capacitor statik paket ister (`output: 'export'`), export'ta route handler/middleware/Server Actions çalışmaz. API'yi Next'e gömersek web ile mobil kabuğun uç noktası ayrışır, istemci "tek kod" ilkesi bozulur. Mobil `server.url` ile canlı siteyi sarmak mağaza reddi riskini artırır (devops §9, MOBIL_PLAN §2).
- Kullanıcıya etkisi: Mobil çıkış (M2) geciker veya sonradan yeniden yazım gerekir.
- Alternatif öneri: API ayrı Node süreci (aynı depo, `apps/api`, Zod şemaları `packages/shared`), arayüz Vite SPA (ya da Next export ama SPA disiplini). Worker zaten ayrı süreç; devops Compose'a bir servis eklemesi küçük maliyet. Ortak sözleşme tek yerde: Zod -> OpenAPI/tip üretimi. Data-architect düz SQL migrasyon dediği için DB tipleri arayüze sızmaz, yalnız API tipleri paylaşılır.
- Öncelik: Yüksek
- Lider kararı: (bekliyor; yığın değişimi lideredir, ben değiştirmem)

## İtiraz 2: Oturum çerezi, SSE ve Capacitor
- Kimden-kime: frontend -> backend-developer
- İtiraz edilen karar: Backend R1 §1: "MVP'de HttpOnly cookie; paketli yüklenirse token gerekir", SSE ile eşitleme.
- Sorun ve gerekçe: Capacitor paketli uygulama kendi kökeninden (`capacitor://`/`https://localhost`) çalışır; çapraz kökende SameSite çerez ve CORS sorun çıkarır. Yerel `EventSource` özel başlık (Authorization) gönderemez. "Önce çerez, sonra token" ikinci sistemi sonradan eklemek demek; oturum katmanı iki kez yazılır.
- Kullanıcıya etkisi: Mobilde oturum düşmesi, bildirim/anlık eşitleme çalışmaması.
- Alternatif öneri: Baştan iki istemci türü: web = HttpOnly çerez (aynı site, `app.` alt alanı); mobil = kısa ömürlü erişim belirteci + yenileme belirteci, Keychain/Keystore (QA §4 ile uyumlu). SSE için `fetch`-stream tabanlı okuyucu (başlık gönderebilir) veya tek kullanımlık kısa ömürlü SSE bileti. Sunucuda `oturum` kimliği soyutlaması backend'in önerdiği gibi kalır, yalnız belirteç yolu eklenir.
- Öncelik: Yüksek
- Lider kararı:

## İtiraz 3: Yaş için yalnız doğum yılı
- Kimden-kime: frontend (backend, product-architect, QA ile birlikte) -> data-architect
- İtiraz edilen karar: Data R1 §2/§5: "tam doğum tarihi toplanmaz, doğum yılı yeterli"; yaş görünümle hesaplanır.
- Sorun ve gerekçe: 13 ve 18 sınırları veli yetkisini, hesap açmayı ve veli bağlantısını belirliyor. Backend (§2), product (§3.14), QA (§2.1) yıl bilgisinin yetmediğini yazdı; ben de arayüzde "13 yaş altı mı" ayrımını göstermek için kesin sonuç isterim. İstemci yaşı hesaplamamalı, sunucu `yas_sinifi` döndürmeli.
- Kullanıcıya etkisi: Yanlış sınıflama = yanlış kişiye ödeme/randevu yetkisi veya kesilmemiş veli erişimi.
- Alternatif öneri: Tam doğum tarihi (amaç sınırlı, KVKK'ya aykırı değil, aydınlatma metninde yazılır). Formda gün/ay/yıl seçici (mobilde yerel tarih seçici). Sunucudan hazır `yas_sinifi` alanı gelir.
- Öncelik: Yüksek
- Lider kararı: Kullanıcı onayı bekliyor (PLAN "doğum yılı alınır" dediği için; [KARAR] ise değişmez)

## İtiraz 4: Yeniden doğrulamanın web eşdeğeri tanımsız
- Kimden-kime: frontend -> product-architect ve backend-developer (QA'nın §5.10 notuna katılarak)
- İtiraz edilen karar: PLAN/MOBIL_PLAN: dekont onayı vb. için mobilde biyometrik, web için tanımsız. Backend §2 "yeniden doğrulama (2FA/parola)" diyor ama arayüz akışı yok.
- Sorun ve gerekçe: İşlev eşitliği testi yazılamıyor. Ekran kodunun `Capacitor` bilmemesini istiyorum; ortak `reauth(eylem)` arayüzü gerekir.
- Kullanıcıya etkisi: Hassas işlemde (iade, hak düzeltme) web'de güvenlik boşluğu veya tutarsız akış.
- Alternatif öneri: Sunucu sözleşmesi tek: hassas uç nokta `403 YENIDEN_DOGRULAMA_GEREKLI` döner; istemci `platform.reauth()` çağırır. Web: şifre veya TOTP kodu penceresi; mobil: biyometrik, başarısızsa/yoksa aynı şifre-kod penceresi. Sunucu her durumda kısa süreli "yeniden doğrulandı" belirteci ister (biyometri yalnız yerel kapı olmaz).
- Öncelik: Yüksek
- Lider kararı:

## İtiraz 5: Statik sunum, önbellek, CSP ve sürüm başlığı
- Kimden-kime: frontend -> devops-engineer (bilgi: backend, QA)
- İtiraz edilen karar: DevOps R1 §3/§5/§7: Nginx/Compose, `X-App-Version`, Sentry SaaS olasılığı, CSP.
- Sorun ve gerekçe: (a) Backend `X-Istemci-Surum`, devops `X-App-Version` diyor; isim tek olmalı. (b) PWA'da `sw.js` ve `index.html` önbelleğe alınmamalı (`no-cache`), hash'li varlıklar `immutable`; aksi halde eski sürüm takılır (risk 6). (c) CSP: font ve betikler yalnız kendi kökenimizden; Google Fonts CDN çıkacak, `@fontsource` ile kendi sunucumuzdan. (d) Arayüzde Sentry SaaS kullanılacaksa oturum/URL temizleme ve KVKK; self-host tercih. (e) `/.well-known/` AASA ve assetlinks dosyaları SPA'nın "tüm yolları index.html'e yönlendir" kuralına takılmamalı.
- Kullanıcıya etkisi: Eski sürümde kalan kırık uygulama; mağaza derin bağlantısının çalışmaması; KVKK ihlali.
- Alternatif öneri: Tek başlık adı `X-Istemci-Surum` (Türkçe, backend ile aynı); Nginx kuralları devops yazar, sözleşme listesini ben sağlarım (önbellek, CSP, SPA fallback istisnaları). Alan adı kararı mağaza işinden önce.
- Öncelik: Yüksek
- Lider kararı:

## İtiraz 6: Yetki ve rol modeli arayüzde kimliklenmeli (4 hesap türü + personel rolleri)
- Kimden-kime: frontend -> product-architect (bilgi: backend, ui-ux)
- İtiraz edilen karar: Product C1/Backend §0: "4 temel hesap türü + personel rolleri".
- Sorun ve gerekçe: Öneriye katılıyorum, ancak menü/rota rol adına değil izin anahtarına bağlanmalı (`odeme.onayla`, `hak.duzelt`). Aksi halde "Finans/Planlama/Destek" için ekran fork'u çıkar. Çoklu rol (yetişkin öğrenci + veli, product §3.15) için rol değiştirici ve rol başına chunk gerek; bu MVP'de mi?
- Kullanıcıya etkisi: Yanlış menü, sürekli ek geliştirme.
- Alternatif öneri: Sunucu oturumla `izinler[]` ve `roller[]` döndürür; `defineScreen({ perm })` bunu okur; menü gizleme yalnız UX. Çoklu rol MVP'de rol değiştirici olarak, tek hesap. Product-architect "MVP-A/B" dilimi için kapsam bayrakları (özellik bayrağı) ile 1.1 ekranlarını rotada kapalı tutmama izin versin.
- Öncelik: Normal
- Lider kararı:

## İtiraz 7: UI/UX önerileri: ayrışmanın çerçevesi
- Kimden-kime: frontend -> ui-ux-designer
- İtiraz edilen karar: UI/UX R1 §3-4: web yan panel, mobil alt sayfa; sabit sekme seti; kısa mobil etiketler ("Haklarım").
- Sorun ve gerekçe: Yan panel ve alt sayfa tek veri bileşeni + iki kabuk olarak yapılabilir (cevabım evet). Ama (a) yan panelin URL'si olmalı (`/ogrenciler/123?panel=detay`), yoksa derin bağlantı ve geri tuşu bozulur. (b) Tablet aralığı (701-1024) tasarlanmamış: bana ya "<=700 mobil, geri kalan web, yan menü daralır" onayı ya da ayrı tablet ekranı kararı lazım. (c) Mobilde ayrı etiket gerekiyorsa metin kaynağı `etiket: {web, mobil}` olarak çift tanımlı olmalı; liste sizden gelsin. (d) "Veliler" birleşik İnsanlar sayfası ve "Bugün" iş kuyruğu iyi, ama Product menüyü ~10'a indirmek istiyor; ikiniz tek menü kümesinde anlaşın ki ekran envanteri bir kez kilitlensin.
- Kullanıcıya etkisi: Tutarsız gezinme, geç düzeltme maliyeti.
- Alternatif öneri: Tur 3'te tek "ekran envanteri" tablosu: ekran kimliği, web görünüm, mobil görünüm, izin, MVP-A/B/1.1. `defineScreen` bu tablodan üretilir. Cevaplarım: sabit sekme seti yapılandırma dosyasında okunur (rol başına); yetkisiz sekme gizlenir, yerine başkası konmaz (hemfikir).
- Öncelik: Normal
- Lider kararı:

## İtiraz 8: Kabul ölçütlerinin iki düzende koşabilmesi için sözleşme
- Kimden-kime: frontend -> qa-security-engineer
- İtiraz edilen karar: QA R1 §1-2: web ve mobil ayrı E2E koşar; çevrimdışı önbellek kapsamı açık.
- Sorun ve gerekçe: İki ayrı görünüm için iki ayrı test yazılırsa maliyet çift ve ayrışır. Ayrıca çevrimdışı önbellekte bayat veri (QA §5.11) ve çıkışta temizleme sahibi belirsiz.
- Kullanıcıya etkisi: Test bakımı yükü; bayat ders linkiyle yanlış karar.
- Alternatif öneri: Her ekranda ortak erişilebilir rol/ad seçicileri ve `data-testid` sözleşmesi; senaryolar tek tanım, iki proje (web 1280, mobil 390) koşar; düzene özgü adımlar yardımcı fonksiyonda. Önbellek politikası: yalnız son görüntülenen ders/hak salt okunur, 24 saat, "güncel olmayabilir" şeridi; çıkışta ve oturum düşmesinde tamamen silinir; ödeme ve hak değiştiren işlem çevrimdışı kapalı. Axe + kontrast taramasını (`tema-denetim` mantığı) CI'a ben taşırım, eşikleri QA belirler.
- Öncelik: Normal
- Lider kararı:

---

## Bana sorulanlara yanıtlar (itiraz gelmedi, yalnız soru geldi)
- UI/UX: Yan panel/alt sayfa tek bileşen mi? Evet: `<Detay>` veri bileşeni + `PanelKabugu` (web) / `AltSayfaKabugu` (mobil). Sabit sekme seti yapılandırmadan okunur: evet.
- Backend: SSE olayı küçük ("varlık değişti" + kimlik), istemci `invalidate` ile yeniden çeker; kabul. İdempotency-Key, ETag/sürüm (409) istemcide ortak API katmanında yönetilir.
- QA: Erişilebilirlik (kontrast + klavye + ekran okuyucu) kabul listesine girsin: kabul, Radix ilkelleri + axe ile karşılanır.
- Product: "Ürün kararları/Durum örnekleri" sekmeleri üründe yok olmalı; ben ekranı yazmam, yardım sayfasına taşımak UI/UX ile ürün arasında.

## Sahip olduğum açık sorular (hâlâ lider/kullanıcıya)
1. Vite SPA mı, Next export mu (İtiraz 1)? 2. Uygulama adı/logo gelene dek geçici jetonlar: kabul mü? 3. Tablet aralığı (İtiraz 7).
