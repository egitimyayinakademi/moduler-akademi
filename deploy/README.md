# Dağıtım: Nginx ters vekili

QA B-34 için örnek yapılandırma: `nginx/akademi.conf.example`. Henüz hiçbir sunucuya uygulanmadı ve gerçek Nginx ile sınanmadı. Gerçek sunucuda işlem yapmadan önce lider aracılığıyla kullanıcı onayı alınır.

## Yönlendirme

Ekran ve API aynı yolları paylaşır. Kural `apps/web/pwa/vekil.ts` ile aynıdır.

| İstek | `/oturum`, `/ayarlar`, `/denetim`, `/ice-aktarim`, `/personel`, `/branslar`, `/kurslar`, `/ogretmenler` | Diğer yollar |
|---|---|---|
| GET/HEAD ve `Accept` içinde `text/html` | Kabuk (`index.html`) | Kabuk (dosya varsa dosya) |
| Geri kalan her şey | API | Dosya varsa dosya, yoksa 404 |

Vite vekilinden iki fark var, ikisi de bilinçli:
- Yol sınırı kesindir: `/ayarlar-x` API'ye gitmez.
- `/saglik` dışarıya açılmaz. İzleme sunucu içinden `127.0.0.1:3001/saglik` adresine bakar.

Yeni bir API kökü eklenirse `vekil.ts` ve `akademi.conf.example` birlikte güncellenir. QA'nın `/api` öneki önerisi bu çift bakımı kaldırır (lider kararı).

## Yer tutucular

| Yer tutucu | Anlamı |
|---|---|
| `ALAN_ADI` | Tarayıcının gördüğü alan adı (dosyada birkaç yerde) |
| `/SERTIFIKA/YOLU` | `fullchain.pem` ve `privkey.pem` klasörü |
| `/YAYIN/YOLU/dist` | `apps/web` üretim derlemesinin çıktısı |
| `/ACME/YOLU` | Sertifika yenileme aracının doğrulama klasörü |

Sunucuda IPv6 varsa `listen [::]` satırlarını açın. Sunucuda başka bir `default_server` varsa çakışır, biri kaldırılır.

## Yedek (pilot öncesi şart)

Yerelde `pnpm db:yedek al` ve `pnpm db:yedek dogrula <dosya>` var, ama sunucu için yeterli değil. Pilot öncesi kurulacak (karar 8 ve 17): günlük `pg_dump` + WAL arşivi (RPO 15 dk, RTO 2 saat), ikinci yurt içi sağlayıcıda şifreli kopya, aylık otomatik geri yükleme denemesi.

## İlk Süper Yönetici açılışı (bootstrap)
Boş veritabanında hiç Süper Yönetici yoktur. İlk hesap, yetkili bir kişi tarafından sunucuda, migrasyon rolüyle (`DATABASE_URL`) açılır:

```
node scripts/ilk-super.mjs --ad "Ad Soyad" --eposta ornek@alan.tr --telefon +905XXXXXXXXX --site https://alan.adi
```

Parola oluşmaz. Hesap davet bekler; davet bağlantısı (`/davet#…`, 7 gün geçerli) yalnız betiği çalıştıranın terminaline bir kez basılır, hiçbir yere yazılmaz. Bağlantıyı güvenli bir kanaldan hesap sahibine iletin; terminal kaydını saklamayın. Aktif bir Süper varsa betik reddeder; sonraki Süper'ler uygulamadan (yeniden doğrulama ve gerekçeyle) eklenir. Kabul edilmemiş davet için betik yeniden çalıştırılabilir (eski davet kapanır). Test: `tests/guvenlik/14_ilk_super.test.mjs`.

## API ortamı

Sırlar depoya ve bu klasöre yazılmaz, sunucudaki ortam dosyasında veya sır deposunda tutulur (`.env.example` ad listesidir).

| Değişken | Değer | Neden |
|---|---|---|
| `IDEMPOTENCY_SIFRE_ANAHTARI` | base64, 32 bayt | Yanıt gövdelerini şifreler. Boşsa API üretimde açılmaz. |
| `TRUST_PROXY` | `loopback` | Nginx aynı sunucuda. Boş bırakılırsa API üretimde açılmaz. Nginx ayrı sunucuya taşınırsa onun IP'si yazılır. |
| `HOST` | `127.0.0.1` | API'ye yalnız Nginx ulaşır. |
| `PORT` | `3001` | `upstream` ile aynı olmalı. |
| `WEB_ORIGIN` | `https://ALAN_ADI` | Sonda `/` olmadan. Çerezli yazmalarda `Origin` bununla karşılaştırılır, uymazsa 403 `KOKEN_REDDEDILDI`. |
| `NODE_ENV` | `production` | Çerez `Secure` olur. |

API de üretimde HSTS gönderir. Çift başlık olmasın diye Nginx API'nin başlığını gizleyip aynı değeri kendisi yazar. Değer değişirse `guvenlik.ts` ile birlikte değişmeli.

**Bilinen engel:** Gerçek kod sağlayıcısı olmadan API üretim kipinde açılmaz (karar 07, açık iş 3). Bu engel kalkmadan aşağıdaki API satırları üretim kipinde koşulamaz.

## Uygulama ve geri dönüş

1. Önceki yapılandırmayı yedekleyin.
2. Yer tutucuları doldurup dosyayı yerleştirin, `nginx -t` çalıştırın. Hata varsa yeniden yüklemeyin.
3. `nginx -s reload`. Bu işlem açık bağlantıları düşürmez.
4. Aşağıdaki denetimleri koşun.

**Geri dönüş:** Yedeği geri koyun, `nginx -t`, `nginx -s reload`. Bu yapılandırma veritabanına dokunmaz.

**HSTS geri alınamaz:** Tarayıcı başlığı bir kez görürse HTTP'ye bir yıl dönmez. `includeSubDomains` tüm alt alan adlarını kapsar. Alt alan adlarının hepsi HTTPS değilse yayından önce alan adını ayırın ya da değeri hem burada hem `guvenlik.ts`'de değiştirin.

**Web sürümü:** `sw.js`, `index.html` ve `assets/` aynı anda değişmeli, yoksa service worker kurulumu eksik dosyada başarısız olur. Her sürümü ayrı klasöre açıp `root`'un gösterdiği bağlantıyı değiştirin. Geri dönüş, bağlantıyı önceki klasöre çevirmektir.

## Dağıtım denetimi

`B=https://ALAN_ADI`. Beklenenler koddan çıkarıldı, henüz koşulmadı.

| Komut | Beklenen |
|---|---|
| `curl -si -H 'Accept: text/html' $B/ayarlar` | 200, HTML, `Cache-Control: no-cache`, `Vary: Accept` |
| `curl -si -H 'Accept: application/json' $B/ayarlar` | 401 JSON, `Cache-Control: no-store` |
| `curl -si -H 'Accept: */*' $B/oturum/ben` | 401 JSON |
| `curl -si -X POST -H 'Accept: text/html' $B/oturum/cikis` | HTML değil, API'nin JSON hatası |
| `curl -sI $B/sw.js` | 200, `Cache-Control: no-cache` |
| `curl -sI $B/assets/VAR_OLAN_DOSYA` | `max-age=31536000, immutable` |
| `curl -si $B/assets/yok.js` | 404, HTML kabuğu değil |
| `curl -si $B/saglik` | 404 |
| `curl -sI $B/ayarlar \| grep -ci strict-transport` | `1` (çift başlık yok) |
| `head -c 1048577 /dev/zero \| curl -si -X POST -H 'Content-Type: text/csv' --data-binary @- $B/ice-aktarim/ogrenci/on-izleme` | 400, `GOVDE_COK_BUYUK` |
| `curl -si -H 'X-Forwarded-For: 203.0.113.9' $B/oturum/ben`, ardından API günlüğü | `remoteAddress` istemcinin gerçek adresi, `203.0.113.9` değil |
| `curl -si http://ALAN_ADI/ayarlar` | 301, `https://ALAN_ADI/ayarlar` |

Tarayıcıda: `/ayarlar` ve `/denetim` sayfasını yenileyin, ham JSON görünmemeli. Sonra giriş, çıkış ve service worker güncellemesini deneyin.

## Açık konular

- **CSP eklenmedi.** `index.html` satır içi tema betiği taşıyor (`apps/web/index.html`) ve `Kabuk.tsx`'te satır içi stil var. Dar bir ilke uygulamayı bozar, özet tabanlı ilke gerçek derlemeyle denenmeli.
- **Günlük saklama süresi:** Erişim günlüğü IP tutar, süre ve döndürme [DOĞRULA: KVKK]. Hata günlüğü istek satırını sorgu dizgisiyle yazabilir; belirteç zaten sorguda taşınmaz.
- **Gözden geçirme:** QA güvenlik incelemesi bekliyor.
