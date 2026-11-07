# Tur 1 Raporu: Frontend Developer

Tarih: 2026-11-05. Kapsam: prototip-v3 analizi, frontend yığını, web/mobil ayrı düzen stratejisi, riskler, Faz 0 kurulumu. Kod yazılmadı, dosya değiştirilmedi.
Okunanlar: rol tanımı, CLAUDE.md, PROTOKOL.md, PLAN.md v4, MOBIL_PLAN.md, prototip-v3 (index.html, ui.js, mobile*.js, bulk.js, style.css, data.js, serve.js).

## 1. Prototipin teknik yapısı (bulgular)
- Saf JS, derleme yok: `index.html` 13 betiği sırayla yükler (`data.js`, `ui.js`, `admin-a/b/c`, `teacher`, `student`, `parent`, `bulk`, `mobile`, `mobile2`, `mobile3`, `tema-denetim`). Toplam ~350 KB. Her şey global (`S`, `VIEWS`, `MODALS`, `ACT`, `WIZ`, `SV`...).
- Çizim: `render()` tüm `#app` içeriğini HTML metin şablonlarıyla (`innerHTML`) yeniden yazar. Bileşen, tip, durum yönetimi, odak/ kaydırma koruması yok; her render sonrası `labelTables()` ve `autoScroll()` yama olarak çalışır.
- Yönlendirme: `location.hash` (`#/rol/sayfa/arg`), rol `route()` ile çözülür. Gerçek URL/yetki koruması yok.
- Mobil/web ayrımı: `MOB() = innerWidth <= 700`. Aynı görünüm fonksiyonu içinde `MOB() ? mobilTasarim() : webTasarim()` (mobile.js 8, mobile2.js 20, mobile3.js 13 yer). Yani ayrım CSS ile değil, JS dallanmasıyla yapılmış: bu doğru kural, ama mekanizma elle ve sızdırıcı.
- Veri: `data.js` sahte veri; `bulk.js` ortak veriyi `localStorage` anahtarına yazar, `storage` olayıyla `mobil.html` içindeki iki pencereyi eşitler. Üretimde bu rolü sunucu + SSE/WebSocket alacak.
- Tema: `:root` ve `:root[data-theme="dark"]` altında anlamlı CSS değişkenleri (`--ink`, `--surface`, `--ok/--okbg`, `--fill`...), `<head>` içinde yanıp sönmeyi önleyen satır içi betik, `akademi_theme` = auto/açık/koyu. `tema-denetim.js` WCAG AA kontrastını iki tema x iki genişlikte tarıyor. Bunlar doğrudan taşınacak varlıklar.
- Stil: tek `style.css` (~35 KB), 10+ `@media` bloğu (900/700/640/1000), 44 px dokunma alanı, 16 px form yazısı, safe-area, `viewport-fit=cover`.
- PWA: yalnızca `manifest.json` + SVG simge; service worker, PNG simge, çevrimdışı önbellek yok. Font Google Fonts `@import` ile geliyor (KVKK ve çevrimdışı için üretimde kendi sunucumuzdan verilmeli).
- Eşzamanlılık/doğruluk: sahte; hak defteri, çakışma, kontenjan istemcide taklit. Gerçek kurallar sunucuda olacak, istemci yalnızca gösterir.
- Taşınabilir değerler: ekran envanteri (rol başına menü, 14+6+8+8), durum sözlüğü, renk/ tema değişkenleri, mobil kalıplar (alt sayfa, FAB, gün şeridi, iş kuyruğu, seçim modu). Taşınmayacak: global durum, innerHTML şablonları, localStorage veri deposu.

## 2. Önerilen frontend yığını
PLAN.md 12. bölümde yığın [ÖNERİ] (Next.js + TS); [KARAR] değil. Onaylı kararlar: web + PWA + Capacitor tek arayüz kodu, PostgreSQL, modüler monolit. Önerim bu gerekçeyle bir **sapma** içeriyor, lider kararına sunuyorum.

| Katman | Öneri | Gerekçe |
|---|---|---|
| Dil | TypeScript (strict) | Roller x ekranlar x durumlar çok; hak/ödeme tiplerinin sunucuyla paylaşılması şart |
| Çatı | **React 19 + Vite (SPA)** | Capacitor statik paket ister; giriş arkasında çalışan bir panel uygulamasında SEO/SSR ihtiyacı yok; derleme hızı ve sadelik |
| Alternatif | Next.js (`output: 'export'` ile) | PLAN önerisine uyar ama statik dışa aktarımda sunucu bileşeni, middleware, route handler, Server Actions kullanılamaz; Capacitor'a `server.url` ile canlı siteyi sarmak ise mağaza reddi riskini (MOBIL_PLAN §2) büyütür. Next kullanılacaksa istemci tarafı SPA gibi yazılmalı; o zaman getirisi az |
| Yönlendirme | TanStack Router (tip güvenli) veya React Router 7 | Gerçek URL, derin bağlantı (WhatsApp/push), rol korumalı rotalar, kod bölme |
| Sunucu verisi | TanStack Query | Önbellek, yeniden doğrulama, SSE gelince `invalidate`; çevrimdışı salt okunur önbellek için kalıcılaştırma eklentisi |
| İstemci durumu | Zustand (yalnızca oturum, tema, sihirbaz taslağı) | Küçük; sunucu verisi Query'de kalır |
| Form | React Hook Form + Zod | Sihirbazlar, taslak saklama; Zod şemaları backend ile paylaşılır |
| Stil | CSS Modules + prototipteki tasarım jetonları (CSS değişkenleri) | Prototip stil dilini birebir korur; çalışma zamanı maliyeti yok; Tailwind eklemek gereksiz yeni bağımlılık |
| Erişilebilir ilkel bileşenler | Radix UI (Dialog, Popover, Tabs, Switch...) | Odak tuzağı, klavye, ARIA elle yazılmamalı; alt sayfa/modal bu temel üstüne kendi stilimizle |
| Simge | Prototipteki satır içi SVG kümesi (React bileşenine) | Ek kütüphane yok |
| PWA | vite-plugin-pwa (Workbox) | Manifest, service worker, salt okunur önbellek, güncelleme uyarısı |
| Mobil kabuk | Capacitor 7 + resmi eklentiler (push, app, camera, share, haptics); biyometrik için topluluk eklentisi | MOBIL_PLAN M2 ile uyumlu |
| Eşitleme | SSE (tek yönlü yeterli) ile `queryClient.invalidateQueries` | Backend ile Tur 2'de netleşir |
| Test | Vitest + Testing Library; Playwright (iki proje: `web` 1280 px, `mobil` 390 px); axe-core; kontrast taraması (tema-denetim mantığı) | Kabul ölçütü iki ekranlı olduğu için e2e iki görünümde koşar |
| Kalite | ESLint + Prettier, `tsc --noEmit`, CI'de lint+tip+test | |
| Paket yönetimi | pnpm workspace (monorepo) | `apps/web`, `packages/ui`, `packages/shared` (tip, Zod, durum sözlüğü), backend ile aynı depo |

Yazı tipi Space Grotesk kendi sunucumuzdan (npm `@fontsource`), Google CDN yok. Tarihler `Intl`/`date-fns` + `tr-TR`, saat dilimi Europe/Istanbul; bağımlılık eklemeden önce gerekçe yazılır.

## 3. Web ve mobilde AYRI düzenleri tek kodda sürdürme
Kural: ayrışma CSS sıkıştırmasıyla değil bileşen düzeyinde. Üç katman:

1. **Paylaşılan çekirdek (tek kez yazılır):** API istemcisi, Query kancaları, Zod şemaları, yetki/menü matrisi, durum sözlüğü, iş kuralı yardımcıları (örn. iptal süresi hesabı gösterimi), i18n metinleri, tema jetonları, ilkel bileşenler (Düğme, Durum rozeti, Alan). İşlev eşitliği buradan garanti edilir.
2. **Düzen başına ayrı görünüm:** Her özellik klasöründe `web/` ve `mobile/` alt klasörü; ikisi de aynı kancaları kullanır, farklı yerleşim ve etkileşim üretir.
   ```
   features/randevu/
     api.ts  hooks.ts  model.ts        (ortak)
     web/RandevuListesi.tsx  mobile/RandevuListesi.tsx
   ```
3. **Rota tablosunda çift kayıt:** `defineScreen({ id, perm, web: lazy(...), mobile: lazy(...) })`. Bir ekran ikisini de vermeden TypeScript derlemez; böylece "mobilde eksik özellik yok" kuralı derleme zamanında zorlanır. Ekran envanteri ile parity testi (Playwright) her kayıt için iki görünümde de açılış + temel görevi koşar.

Düzen seçimi: `useLayout()` = `matchMedia('(max-width: 700px)')` + (Capacitor'da platform) ; `<Shell>` bir kez seçer (web: yan menü + üst bar; mobil: alt gezinme + üst başlık + FAB + alt sayfa tutamacı). Ekranlar `layout === 'mobile' ? mobile : web` değil, kendi kod parçasını (lazy chunk) yükler; telefona web kodu inmez. Yeniden boyutlandırmada durum (form girdisi, filtre, kaydırma) Query/Zustand'da olduğu için kaybolmaz; prototipteki `render()` ile sıfırlanma sorunu biter.
- Aralık kararı gerekli: prototip 700 px altını "mobil", 701-1000 aralığını "web ama alt gezinme/dokunma uyumlu" yapıyor. Tablet için ayrı tasarım yok; UI/UX'ten netleştirmesini isteyeceğim (öneri: <=700 mobil düzen, 701-1024 web düzeninin daraltılmış yan menüsü).
- Mobil alt sayfa, FAB, seçim modu, gün şeridi ajandası, iş kuyruğu "mobil ilkel bileşen" paketi olarak `packages/ui/mobile` altında; web tablo, yan panel, hafta ızgarası `packages/ui/web` altında. Yeni özellikte ikisi birlikte eklenmeden PR geçmez (kontrol listesi).
- Kod bölme: rol bazlı (admin/teacher/student/parent) + düzen bazlı chunk; öğrenci telefonda yalnızca kendi rolünün mobil chunk'ını indirir.
- Telefona özgü ekler (kamera ile dekont, biyometrik, push, takvime ekle, paylaş) tek `platform/` arayüzü arkasında: `capture()`, `share()`, `biometric()`; web'de tarayıcı karşılığı veya gizli, Capacitor'da eklenti. Ekran kodu `Capacitor` import etmez.

## 4. Riskler
| # | Risk | Etki | Önlem |
|---|---|---|---|
| 1 | Next.js önerisi ile Capacitor statik paket uyumsuzluğu | Mimari sonradan değişir | Kararı Faz 0 başında kilitle (§2). Seçim Vite SPA değilse bile istemci SPA disiplini |
| 2 | İki düzen = iki kat ekran işi, zamanla ayrışma | Eşitlik bozulur, bütçe şişer | Ortak kanca katmanı, çift kayıt zorunluluğu, parity e2e, ilkel bileşen paketleri |
| 3 | 350 KB prototip kodunun "kopyala" tuzağı | Global durum ve innerHTML borcu üretime taşınır | Prototip yalnızca görsel/etkileşim referansı; kod portlanmaz, ekranlar yeniden yazılır |
| 4 | iOS PWA push yalnızca ana ekrana eklenince çalışır; Capacitor push APNs/FCM gerektirir | Bildirim beklentisi | M1'de push varsayma, Web Push'u "temel" say; gerçek push M2/1.1 (PLAN ile uyumlu) |
| 5 | App Store "web sarmalayıcı" reddi | Mağaza gecikmesi | Native özellikler (push, biyometrik, kamera, derin bağlantı, önbellek); demo hesap hazırla |
| 6 | Service worker önbelleği eski sürümde kalır, sunucu API'si değişir | Kırık uygulama | Sürüm başlığı + "güncelle" uyarısı (MOBIL_PLAN §5), güncelleme akışı testi |
| 7 | Yetkiyi istemcide gizleyip güvenmek | Güvenlik açığı | Menü gizleme yalnızca UX; her uç nokta sunucuda denetlenir (backend/QA ile) |
| 8 | Çevrimdışı önbellekte hassas veri (çocuk bilgisi, ödeme) | KVKK | Önbellek kapsamı ve çıkışta temizleme backend/QA ile netleşir; ödeme ve hak değiştiren işlem çevrimdışı engelli |
| 9 | Koyu/açık tema x web/mobil x 4 rol matrisi test yükü | Kontrast regresyonu | Kontrast taramasını CI'ye taşı; durum renkleri jetonlardan |
| 10 | Mavi/turkuaz kaçınma kuralı kütüphane varsayılanlarıyla delinebilir (focus halkası, seçim rengi, Radix/axe örnekleri) | Marka ihlali | Tüm vurgu/odak rengini jetona bağla; stil denetimi (mavi ton tarayıcı) CI'de |
| 11 | Windows geliştirme ortamı, Docker yok; Redis Windows'ta yok | Yerel çalıştırma | Frontend etkilenmez (API'ye proxy); Redis/worker konusu devops/backend'e not |
| 12 | Kapsam şişmesi (prototip > MVP) | Gecikme | Bölüm 2 kesimine göre özellik bayrakları; 1.1 ekranlarını rotada kapalı tut |

## 5. Faz 0 kurulum adımları (onaydan sonra; frontend payı)
1. Karar kilidi: yığın (Vite SPA vs Next export), tablet aralığı, TanStack vs React Router. Lider + backend + devops ile Tur 2.
2. Monorepo iskeleti (pnpm workspace): `apps/web`, `packages/ui`, `packages/shared`; `.nvmrc` Node 24; git deposu, `.gitignore`, README.
3. TypeScript strict, ESLint, Prettier, Vitest, Playwright (web+mobil projeleri), CI betiği (lint, tip, test, kontrast).
4. Tasarım jetonları: `style.css` değişkenlerini `tokens.css` olarak taşı (açık+koyu), tema başlatma satırı (`<head>` içi, FOUC yok), auto/açık/koyu seçici, `color-scheme`. Fontu kendi sunucudan ver.
5. Temel bileşen kitaplığı: Düğme (hap), Alan, Durum rozeti (renk+simge+metin), Kart/Bento bloğu, Sekme, Tablo (web), Satır listesi (mobil), Alt sayfa, Modal, FAB, Bildirim ("Geri al" 6 sn), boş/yükleniyor/hata durumları. Küçük bir ekran (örn. Giriş) ile iki düzende doğrula.
6. Kabuk: `<Shell>` web ve mobil, rol menüsü (matristen), rota korumaları, `defineScreen` çift kayıt kuralı, 404/yetkisiz ekranı.
7. API istemcisi + Query + oturum akışı (backend sözleşmesi hazır olunca; o zamana kadar MSW ile sahte uçlar). Giriş (şifre + kod), yönetimde 2FA ekranı.
8. PWA kabuğu: manifest, PNG simgeler (maskable), service worker, salt okunur önbellek iskeleti, güncelleme uyarısı. Capacitor yalnızca `cap init` ve boş iOS/Android klasörü olarak ertelenir (M2).
9. Erişilebilirlik tabanı: axe e2e'de, klavye gezintisi, 44 px dokunma alanı, odak halkası (mavisiz).
10. Dikey dilim kanıtı: bir ekranı (örn. "Randevularım") hem web hem mobil düzeniyle, gerçek API'ye bağlı, iki temada, e2e testli bitir; kalan ekranlar bu şablonla çoğaltılır.

## 6. Diğer uzmanlardan beklentiler (Tur 2 için)
- UI/UX: ekran başına web+mobil tasarım eşleştirme tablosu, 700-1024 px kararı, bileşen envanteri ve jeton adları, Türkçe metin kaynağı.
- Backend: OpenAPI/Zod ortak sözleşme, SSE olay biçimi, oturum çerezi mi belirteç mi (Capacitor'da çerez/SameSite sorunu: öneri `HttpOnly` çerez web, belirteç + güvenli depolama mobil, ya da ikisi için aynı çerez + CORS düzeni).
- DevOps: statik varlıkların sunumu (Nginx), alan adı + Universal Links/App Links dosyaları, sürüm/uyumluluk başlığı.
- QA: iki görünümlü kabul testleri, cihaz matrisi.

## Açık sorular (liste)
1. Vite SPA yerine Next.js ısrarı var mı? (PLAN yalnızca [ÖNERİ] diyor.)
2. Tablet için ayrı düzen gerekli mi?
3. Çevrimdışı önbelleğe hangi veriler girebilir (KVKK)?
4. Uygulama adı/logo gelene dek geçici "Akademi" jetonları kabul mü?
