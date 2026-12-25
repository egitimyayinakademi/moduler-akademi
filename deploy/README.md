# Dağıtım: Docker + Caddy (ortak sunucu)

**Durum: hiçbir sunucuya uygulanmadı.** Geliştirme makinesinde Docker yok.

Denenenler (2026-11-23):
- `Caddyfile.web`: resmî Caddy 2.11.9 (Windows) ile `caddy validate` geçti. Yerelde derlenmiş `apps/web/dist` ve sahte bir API ile 30 yönlendirme denemesi koşuldu: aşağıdaki "Dağıtım denetimi" tablosundaki satırların `curl` ile denenebilen hepsi beklenen sonucu verdi (kabuk/API ayrımı, önbellek başlıkları, tek HSTS, 404 davranışı, sıkıştırma, istemci adresinin tek değer olarak iletilmesi, günlükte sorgu dizgisi yok). İki sınır: sahte API gerçek API değildir, ve ana Caddy bu denemede yoktu.
- `compose.prod.yaml` YAML olarak, `db-hazirla.sh` kabuk sözdizimi olarak, web derlemesi (`pnpm --filter @akademi/web build`) gerçekten koşularak denendi.
- **Denenmeyenler:** `Dockerfile` hiç derlenmedi, compose hiç çalıştırılmadı, PostgreSQL 18 kapsayıcısı, `db-hazirla.sh`'nin ilk açılışta çalışması, `migrate` ve ana Caddy'ye bağlantı sunucuda ilk kurulumda doğrulanır.

Sunucuda işlem yapmadan önce kullanıcı onayı alınır.

## Sunucu durumu (2026-11-23, kurulum aşama 1)

Sunucuda (`/opt/akademi`) yapılanlar, hepsi gerçekten çalıştırıldı ve doğrulandı:
- Kod kopyalandı, `/opt/akademi/.env.production` sunucuda üretildi (`chmod 600`, parolalar sunucuda rastgele üretildi, hiçbir yere yazılmadı). Dosya bir daha ezilmez: veritabanı birimi bu parolalarla başlatıldı.
- `akademi-api:uretim` (736 MB) ve `akademi-web:uretim` (93 MB) imajları derlendi. İlk derlemede `Dockerfile.dockerignore` test klasörlerini dışarıda bırakıp `tsc`'yi bozmuştu, düzeltildi.
- `akademi-db` (PostgreSQL 18.6) çalışıyor, healthy. `akademi_migrate` ve `akademi_app` rolleri süper kullanıcı değil. Migrasyon 0001-0015 uygulandı, `akademi_app.sql` yetkileri verildi, 33 tablo.
- İlk denemede API **başlamadı, beklendiği gibi** (gerçek kod göndericisi yoktu). Karar 46 ile e-posta kanalı eklendi: `SMTP_URL` ve `EPOSTA_GONDEREN` girilince API açıldı ve sağlıklı.

**YAYINDA (2026-11-23):** `https://online.yapozelders.com` açık. `akademi-web` ve `akademi-api` çalışıyor, ana Caddy'ye `/opt/yap-ozel-ders/ops/sites/akademi.caddy` eklendi (sertifikayı Caddy aldı). Ilk Süper yönetici `ilk-yonetici.ts` ile açıldı ve e-posta kodlu giriş kullanıcı tarafından denendi, çalışıyor. SMTP: `bildirim@yapozelders.com` (Alastyr, `demeter.alastyr.com:465`; SPF ve DKIM uygun). Dış doğrulama: HTTPS geçerli, `http` 308 ile yönleniyor, JSON yolu 401, `/saglik` 404, tek HSTS, diğer siteler etkilenmedi. Yapı Özel Ders ve Yayın Akademi kapsayıcılarına ve dosyalarına dokunulmadı. Geri alma: `akademi.caddy` silinip `caddy reload`.

Sunucu kaynakları yayından sonra: disk %74 (9,9 GB boş; derleme önbelleği temizliği onaya bağlı), kullanılabilir bellek 2,4 GB. Alastyr hosting faturası ödenmemiş görünüyordu (28 Kasım): hosting askıya alınırsa posta kutusu ve giriş kodları durur.

Kararlar: `ekip/kararlar/04_kullanici_onaylari.md` madde 42-45. Hedef adres `https://online.yapozelders.com`, sunucu Hosting Dünyam Cloud Server #2 (Yapı Özel Ders ve Yayın Akademi ile ortak, hepsi Docker + Caddy). Sunucuda yalnız production kurulur. Bu sistem için yedek alınmaz (karar 45).

## Mimari

```
İnternet → ana Caddy (yap-caddy-1, 80/443, sertifika) → akademi-web (Caddy, :80) → akademi-api (:3001) → akademi-db (PostgreSQL 18)
```

- **Ana Caddy** sunucudaki mevcut kapsayıcıdır (`yap-caddy-1`, Caddy 2.11.6). Ana Caddyfile `import /etc/caddy/sites/*.caddy` ile `/opt/yap-ozel-ders/ops/sites/` klasörünü okur; bizim için bu klasöre yeni bir `akademi.caddy` dosyası konur (`akademi.caddy.example`). Mevcut hiçbir dosya düzenlenmez. Sunucuda doğrulandı (2026-11-23).
- **akademi-web** kabuğu (derlenmiş `apps/web`) sunar ve API yollarını `akademi-api`'ye iletir. Yönlendirme mantığı bu klasördedir (`docker/Caddyfile.web`), böylece ana Caddy'nin yapılandırması küçük kalır.
- **akademi-api** ve **akademi-db** yalnız `ic` ağındadır (10.77.77.0/24), dışarıya port açmaz. Yalnız `akademi-web` ayrıca ana Caddy'nin ağına bağlanır.
- Sunucuda başka projelerin kapsayıcılarına (`yap-*`) dokunulmaz, canlı `yap-db` kullanılmaz.

Dosyalar (`deploy/docker/`): `Dockerfile` (hedefler `web`, `api`), `Dockerfile.dockerignore`, `compose.prod.yaml`, `Caddyfile.web`, `db-hazirla.sh`, `env.production.example`, `akademi.caddy.example`.

Eski Nginx örneği `nginx/akademi.conf.example` yerinde duruyor (QA B-34, ayrı bir Nginx sunucusu için); bu sunucuda kullanılmaz.

## Yönlendirme

Ekran ve API aynı yolları paylaşır. Kural `apps/web/pwa/vekil.ts` ile aynıdır.

| İstek | `/oturum`, `/ayarlar`, `/denetim`, `/ice-aktarim`, `/personel`, `/branslar`, `/kurslar`, `/ogretmenler` | Diğer yollar |
|---|---|---|
| GET/HEAD ve `Accept` içinde `text/html` | Kabuk (`index.html`) | Kabuk (dosya varsa dosya) |
| Geri kalan her şey | API | Dosya varsa dosya, yoksa 404 |

Vite vekilinden iki fark var, ikisi de bilinçli: yol sınırı kesindir (`/ayarlar-x` API'ye gitmez); `/saglik` dışarıya açılmaz (izleme kapsayıcı içinden bakar).

Yeni bir API kökü eklenirse `vekil.ts` ve `docker/Caddyfile.web` birlikte güncellenir.

Nginx örneğinden bir fark daha: istek gövdesi sınırı yalnız API'dedir (Fastify `bodyLimit`, 1 MiB, aynı hata sözleşmesi). Aşırı büyük gövde API'ye kadar gelir. Ağ geçidinde de sınır istenirse sonra eklenir.

## İstemci adresi (hız sınırı için kritik)

`akademi-web`, ana Caddy'nin `X-Forwarded-For` değerine güvenir (yalnız özel adreslerden gelirse) ve API'ye **tek değer** olarak gerçek istemci adresini yazar. API yalnız `10.77.77.0/24` ağından gelen bu başlığa güvenir (`TRUST_PROXY`). Ana Caddy'ye `trusted_proxies` eklenmez, yoksa sahte başlıkla hız sınırı aşılır. Ana Caddy'nin kendi erişim günlüğü sorgu dizgisini içerebilir (ortak yapılandırma, bizim değil); API belirteci sorguda taşımaz.

## İlk Süper Yönetici açılışı (bootstrap)
Boş veritabanında hiç Süper Yönetici yoktur. İlk hesap, yetkili bir kişi tarafından sunucuda, migrasyon rolüyle (`DATABASE_URL`) açılır:

```
node scripts/ilk-super.mjs --ad "Ad Soyad" --eposta ornek@alan.tr --telefon +905XXXXXXXXX --site https://alan.adi
```

Parola oluşmaz. Hesap davet bekler; davet bağlantısı (`/davet#…`, 7 gün geçerli) yalnız betiği çalıştıranın terminaline bir kez basılır, hiçbir yere yazılmaz. Bağlantıyı güvenli bir kanaldan hesap sahibine iletin; terminal kaydını saklamayın. Aktif bir Süper varsa betik reddeder; sonraki Süper'ler uygulamadan (yeniden doğrulama ve gerekçeyle) eklenir. Kabul edilmemiş davet için betik yeniden çalıştırılabilir (eski davet kapanır). Test: `tests/guvenlik/14_ilk_super.test.mjs`.

## API ortamı

Sırlar depoya yazılmaz, sunucuda `/opt/akademi/.env.production` içinde tutulur (`docker/env.production.example` ad listesidir, `chmod 600`).

| Değişken | Değer | Neden |
|---|---|---|
| `POSTGRES_PAROLASI`, `MIGRASYON_PAROLASI`, `UYGULAMA_PAROLASI` | uzun, harf ve rakam | Süper kullanıcı, `akademi_migrate` (sahip), `akademi_app` (yalnız DML) |
| `IDEMPOTENCY_SIFRE_ANAHTARI` | base64, 32 bayt | Boşsa API üretimde açılmaz |
| `WEB_ORIGIN` | `https://online.yapozelders.com` | Sonda `/` yok. Çerezli yazmalarda `Origin` bununla karşılaştırılır |
| `ANA_CADDY_AGI` | Docker ağ adı | Ana Caddy'nin bağlı olduğu ağ |
| `TRUST_PROXY` | `10.77.77.0/24` (compose'ta sabit) | Yukarıdaki bölüm |
| `NODE_ENV` | `production` (compose'ta sabit) | Çerez `Secure` olur |

## Bilinen engeller

- **API'nin açılması için giriş kodu kanalı gerekir.** Pilot kanalı e-posta (karar 46): kod yazıldı (`apps/api/src/moduller/kimlik/eposta-saglayici.ts`), ama gerçek bir SMTP hesabı ve `SMTP_URL` + `EPOSTA_GONDEREN` olmadan `akademi-api` üretim kipinde başlamaz (aşağıda "E-posta kodu"). SMS adaptörü yok (karar 04/14); e-posta da SMS de yoksa API açılmaz.
- **`scripts/migrate.mjs` gerçek PostgreSQL'de sınandı mı?** Dosya başlığına göre bazı bölümleri gerçek PostgreSQL'de sınanmamıştı; 0015'e kadar migrasyon QA turunda `akademi_dev`, `akademi_test`, `akademi_test_qa` üzerinde koşuldu. PostgreSQL 18 kapsayıcısında ilk koşuda doğrulanır.
- **`btree_gist`:** 0012 `CREATE EXTENSION btree_gist` çalıştırır. Güvenilir uzantıdır, `akademi_migrate` (veritabanı sahibi, süper değil) ile kurulur; resmî imajda `pg_available_extensions` ile denetlenir.

## E-posta kodu (giriş kodu kanalı, karar 46)

Kod, hesabın giriş e-postasına düz metin olarak gider (konu "Akademi giriş kodunuz", bağlantı yok). SMTP bağlantısı şifrelidir: `smtp://` STARTTLS'i zorunlu tutar, `smtps://` doğrudan TLS kullanır; şifresiz bağlantı ve TLS 1.2 altı kabul edilmez. Zaman aşımları 10-15 sn. SMTP hatası kodun gitmediği anlamına gelir; giriş yanıtı değişmez (kullanıcı yeniden dener), günlükte adres, kod ve sağlayıcı iletisi yoktur.

Önkoşul: gönderim yapabilecek bir SMTP hesabı. Alan adının e-postası şu an `alastyr.com` üzerinde (MX, SPF ve DKIM orada), bu yüzden gönderen adresi `yapozelders.com` alan adından olacaksa o posta hizmetinin SMTP bilgisi kullanılır. Başka bir hizmetten gönderilecekse SPF kaydı güncellenmeden iletiler istenmeyen posta klasörüne düşebilir. Hesabı siz oluşturursunuz.

Bilgileri **yalnız sunucuda, kendi terminalinizde** girin, sohbete yazmayın. Betik değerleri sessiz sorar ve yalnız iki satıra dokunur:

`ssh -t -i <anahtar> root@193.35.154.84 "bash /opt/akademi/deploy/docker/eposta-ayarla.sh"`

Sonra API yeni ayarla yeniden oluşturulur: `docker compose -f deploy/docker/compose.prod.yaml --env-file /opt/akademi/.env.production up -d api`. Kod güncellemesi (yeni `nodemailer` bağlılığı) imajın yeniden derlenmesini gerektirir: aynı komuta `--build` eklenir.

**Bilinen zayıflık:** giriş e-postası aynı zamanda ikinci faktör kanalıdır. E-posta hesabını ele geçiren ve parolayı da bilen biri kodu da alır. Pilotta kabul edildi (karar 46); SMS veya uygulama tabanlı ikinci faktör ölçek büyürken yeniden değerlendirilir.

## İlk Süper yönetici (QA B-53)

Üretimde ilk Süper yönetici hesabı, personel eklemek zaten bir Süper istediği için başka yoldan açılamaz. Bunun için tek kullanımlık, denetimli, etkileşimli bir açılış betiği var: `apps/api/scripts/ilk-yonetici.ts` (çekirdek: `apps/api/src/moduller/kimlik/ilk-yonetici.ts`).

Sunucuda, **kendi terminalinizde** (`-it` şart; boru ya da yönlendirme kabul edilmez):

`ssh -t -i <anahtar> root@193.35.154.84 "docker exec -it akademi-api ./node_modules/.bin/tsx scripts/ilk-yonetici.ts"`

Betik e-posta, ad soyad, cep telefonu ve parolayı sorar (parola görünmez, iki kez). Güvenceler:
- Yalnız sistemde **hiç aktif Süper yönetici yokken** çalışır; ikinci çalıştırma reddedilir. Eşzamanlı iki çalıştırmada biri başarılı olur (veritabanı kilidi).
- Hesap, rol ve denetim kaydı (`sistem.ilk_super_olusturuldu`) tek işlemde yazılır. Denetim kaydında e-posta, telefon ve parola yoktur, yalnız hesap kimliği.
- Parola yalnız bellekte tutulur, `scrypt` özeti olarak saklanır; ekrana, günlüğe ve sohbete çıkmaz. Parola politikası web ile aynıdır (en az 10 karakter, e-postayı içeremez).
- Uygulama rolüyle (`akademi_app`) çalışır, ek yetki istemez.
- İlk giriş e-posta koduyla yapılır: hesabın e-postasına erişimin kanıtı budur (e-posta kanalı, karar 46).
- Telefon, veritabanı kuralı (`kullanici_aktif_telefon`) gereği zorunludur ve tekildir.

Betiği çalıştıran kişi sunucuya zaten root olarak erişebiliyor; bu betik o yetkiyi aşmaz, yalnız elle SQL yazma ihtiyacını ve parola özetini elle üretme riskini ortadan kaldırır.

## Kurulum adımları (onaydan sonra)

1. Kodu sunucuya `/opt/akademi` altına koyun (depo kopyası). `/opt/akademi/.env.production` dosyasını `env.production.example`'a göre doldurun, `chmod 600`.
2. `ANA_CADDY_AGI=yap-edge` (sunucuda doğrulandı: `yap-caddy-1` `yap-edge` ve `yap_default` ağlarına bağlı). Sunucudaki mevcut ağlar 172.17-172.22 aralığında, `10.77.77.0/24` ile çakışma yok (2026-11-23); değişirse hem `compose.prod.yaml` hem `TRUST_PROXY` birlikte değişir.
3. Veritabanını başlatın (ilk açılışta roller ve veritabanı `db-hazirla.sh` ile oluşur):
   `docker compose -f deploy/docker/compose.prod.yaml --env-file /opt/akademi/.env.production up -d --build db`
4. Migrasyon: `docker compose -f deploy/docker/compose.prod.yaml --env-file /opt/akademi/.env.production --profile arac run --rm migrate`
5. Uygulama rolünün yetkileri: `docker exec akademi-db psql -U akademi_migrate -d akademi -f /grants/akademi_app.sql`
6. API ve web: aynı komut `up -d --build` ile (SMS engeli kalkmadan API başlamaz, `docker logs akademi-api`).
7. Ana Caddy: `akademi.caddy.example` dosyasını `/opt/yap-ozel-ders/ops/sites/akademi.caddy` olarak koyun, sonra `docker exec yap-caddy-1 caddy validate --config /etc/caddy/Caddyfile`; hata yoksa `docker exec yap-caddy-1 caddy reload --config /etc/caddy/Caddyfile`. Reload açık bağlantıları düşürmez. Hata varsa dosyayı silip yeniden yükleyin; mevcut siteler etkilenmez.
8. Aşağıdaki denetimleri koşun.

İlk derleme imaj ve önbellek için diskte birkaç GB yer tutar (boş alan ~13 GB). Derleme sonrası kullanılmayan önbellek `docker builder prune` ile temizlenir (silme olduğu için onayla).

## Zamanlı işler (worker, Faz 3 dilim 2)

`worker` kapsayıcısı (aynı imaj, `src/worker.ts`) pg-boss ile üç iş çalıştırır: ders hatırlatması (dakikada), hak bitiş uyarısı (10 dakikada), minimum katılımcı kontrolü (5 dakikada, **varsayılan AÇIK**: pilot kararı; `OTOMATIK_MIN_IPTAL=0` kapatır). Bildirimler yalnız uygulama içi.
Kurulum sırası (migrasyon 0027 uygulandıktan ve `akademi_app.sql` yeniden çalıştırıldıktan sonra): `... --profile arac run --rm kuyruk` (pgboss şeması, kuyruklar, uygulama rolüne DML; migrasyon rolüyle), sonra `... up -d worker`. Worker DDL yapmaz, yeni kuyruk eklenirse `kuyruk` adımı tekrarlanır. Günlük: `docker logs akademi-worker`.

Süre sonu (0029): `sure-sonu` kuyruğu her gün 00:05 UTC (03:05 TR) çalışır; 0029 + grants sonrası `kuyruk` adımı yeniden çalıştırılmalı, sonra worker yeniden başlatılır. İlk turda geçmişte süresi dolmuş tüm aktif paketlerin kalan hakkı düşülür (tur başına 500 paket).

Kartla ödeme (0030, `ekip/faz3/06_kart_odeme.md`): `.env.production` içine `IYZICO_API_KEY`, `IYZICO_SECRET_KEY`, `IYZICO_BASE_URL` (canlı `https://api.iyzipay.com`) kullanıcı tarafından girilir; boşsa kartla ödeme kapalıdır. 0030 + grants + `kuyruk` adımı (yeni `kart-mutabakat` kuyruğu), sonra api ve worker yeniden oluşturulur. Dekont dizini artık `akademi_dekont` biriminde (`DEKONT_DIZIN=/veri/dekont`); imaj yeniden derlenmeli.
Otomatik iptal açıkken grup dersi, yayında olup `min_katilimci.kontrol_saat` (varsayılan 24) kala asgarinin altındaysa **sistem** adına iptal edilir; ödenmiş randevulara telafi hakkı yazılır, yer tutma (ödenmemiş) randevularda hak doğmaz, öğrenci/öğretmen/personele bildirim gider. Kapatmak için `OTOMATIK_MIN_IPTAL=0` ve `up -d worker`. Geri alma yok: iptal edilen ders elle yeniden planlanır.

## Giriş kodu geçici kapatma (acil durum, 2026-12-14)

E-posta sunucusu çalışmadığı için giriş kodu gönderilemezse `.env.production` içine `GIRIS_KODU_KAPALI=1` yazılıp `up -d api` yapılır: doğru şifre tek başına oturum açar, kod gönderilmez, denetimde `oturum.kod_atlandi` kalır, API açılışta uyarı yazar. İkinci faktör yoktur; e-posta düzelince satır silinip `up -d api` ile geri açılır.

## Geri dönüş

- **Yayın hatası:** `docker compose ... stop web api`, `/opt/yap-ozel-ders/ops/sites/akademi.caddy` dosyasını silip `caddy reload`. Diğer siteler etkilenmez.
- **Veritabanı:** `docker compose ... down` **veriyi silmez** (birim kalır). `down -v` veya `docker volume rm akademi_akademi_db` **tüm veriyi geri getirilemez siler**: bu sistem için yedek yok (karar 45). Canlıda `migrate.mjs down` çalıştırmayın.

**HSTS geri alınamaz:** Tarayıcı başlığı bir kez görürse HTTP'ye bir yıl dönmez. `includeSubDomains` yalnız `online.yapozelders.com` ve onun alt alan adlarını kapsar, `yapozelders.com` üst alanını veya `test` alt alanını etkilemez.

**Web sürümü:** `sw.js`, `index.html` ve `assets/` aynı imajdan gelir, yani birlikte değişir. Yeni sürümde imaj yeniden derlenir.

## Dağıtım denetimi

`B=https://online.yapozelders.com`. Beklenenler koddan çıkarıldı, henüz koşulmadı.

| Komut | Beklenen |
|---|---|
| `curl -si -H 'Accept: text/html' $B/ayarlar` | 200, HTML, `Cache-Control: no-cache`, `Vary: Accept` |
| `curl -si -H 'Accept: application/json' $B/ayarlar` | 401 JSON, `Cache-Control: no-store` |
| `curl -si -H 'Accept: */*' $B/oturum/ben` | 401 JSON |
| `curl -si -X POST -H 'Accept: text/html' $B/oturum/cikis` | HTML değil, API'nin JSON hatası |
| `curl -sI $B/sw.js` | 200, `Cache-Control: no-cache` |
| `curl -sI $B/assets/VAR_OLAN_DOSYA` | `max-age=31536000, immutable` |
| `curl -si $B/assets/yok.js` | 404, HTML kabuğu değil, `immutable` başlığı yok |
| `curl -si $B/saglik` | 404 |
| `curl -sI $B/ayarlar` içinde `strict-transport-security` sayısı | `1` (çift başlık yok) |
| `curl -si -H 'X-Forwarded-For: 203.0.113.9' $B/oturum/ben`, ardından `docker logs akademi-api` | API'nin gördüğü adres istemcinin gerçek adresi, `203.0.113.9` değil |
| `curl -si http://online.yapozelders.com/ayarlar` | 308 veya 301, `https://...` (ana Caddy yapar) |
| `docker exec akademi-api wget -qO- http://127.0.0.1:3001/saglik` | `{"durum":"ok"}` |

Tarayıcıda: `/ayarlar` ve `/denetim` sayfasını yenileyin, ham JSON görünmemeli. Sonra giriş, çıkış ve service worker güncellemesini deneyin.

## Açık konular

- **CSP** (kararlar/23): kabuk ve statik dosyalar `Caddyfile.web` içindeki `(ilke)` ile gelir; API kendi ilkesini yazar. Yeni dış kaynak (yazı tipi, betik, görsel) eklenirse ilke de değişir.
- **Günlük saklama süresi:** Docker günlükleri 10 MB × 3 dosya ile sınırlı (`compose.prod.yaml`). Erişim günlüğü IP tutar, süre ve döndürme [DOĞRULA: KVKK].
- **Ağ geçidi gövde sınırı** yalnız API'de (yukarıda).
- **Gözden geçirme:** QA güvenlik incelemesi bekliyor (yetki, istemci adresi güvenilirliği, başlıklar).
