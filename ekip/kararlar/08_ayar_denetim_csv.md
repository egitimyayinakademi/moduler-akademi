# Ayarlar, denetim okuma, kalıcı idempotency, CSV ön izleme

Tarih: 2026-11-06. Sahip: backend-developer. Dayanak: PLAN 3, 4, 5, 7, 14, 15; karar 06, 07.
Kod: `apps/api/src/rota` → `apps/api/src/servis` → `apps/api/src/depo`. Şemalar: `packages/shared/src/{ayar,denetim,ice-aktarim}.ts`. Şema: `db/migrations/0009_ayar_ice_aktarim`, `0010_on_izleme_siniri_idempotency_temizlik`. Her migrasyondan sonra `db/grants/akademi_app.sql` yeniden çalıştırılır. QA düzeltmeleri (B-18...B-33): rapor `ekip/raporlar/06_qa_faz0_kalan.md`.

Yeni iş mantığı rotada olmaz: rota izin ve HTTP'yi, servis iş kuralı ve işlem sınırını, depo SQL'i taşır. `oturum/` eski düzeninde kaldı.

## API sözleşmesi
Hatalar `{kod, parametreler}`. Yetki kuralları karar 07 ile aynı (401 `KIMLIK_GEREKLI`, 403 `YETKISIZ`, 403 `YENIDEN_DOGRULAMA_GEREKLI`).

| Uç | İzin | İstek | Başarı | Hata |
|---|---|---|---|---|
| `GET /ayarlar` | `ayar.goruntule` | | 200 `{ayarlar:[{anahtar, deger, birim, surum, guncellemeAt}]}` | |
| `PUT /ayarlar/:anahtar` | `ayar.duzenle` + yeniden doğrulama | `{deger, surum, gerekce}` | 200 `{ayar}` (değer aynıysa no-op: sürüm artmaz, denetim yazılmaz) | 404 `BULUNAMADI`; 409 `CAKISMA` `{guncelSurum}`; 400 `DOGRULAMA_HATASI` `{alanlar, anahtar?, kural?, minKontrolSaat?, ucretsizIptalSaat?}` |
| `GET /denetim` | `denetim.oku` | `eylem, nesne, aktor, baslangic, bitis, imlec, limit` | 200 `{kayitlar:[{id, zaman, eylem, aktorAd, nesneTur, nesneId, ozet}], sonrakiImlec}` | 400 `DOGRULAMA_HATASI` `{alanlar}` |
| `POST /ice-aktarim/ogrenci/on-izleme` | `ogrenci.duzenle` | `text/csv` ya da `text/plain`, UTF-8, en çok 1 MiB | 200 `{kayitId, toplam, gecerli, hatali, satirlar:[{satir, durum, hatalar:[kod]}]}` | 400 `DOGRULAMA_HATASI` `{kural}`; 429 `COK_ISTEK` `{retryAfter}` + `Retry-After` |

### Ayarlar
| Anahtar | Varsayılan | Birim | Aralık |
|---|---|---|---|
| `iptal.ucretsiz_sure_saat` | 6 | saat | 1-168 |
| `telafi.gecerlilik_gun` | 60 | gun | 1-365 |
| `min_katilimci.kontrol_saat` | 24 | saat | 1-336 |
| `katilim.girme_sure_saat` | 24 | saat | 1-168 |
| `hak.bitis_bildirim_gun` | [7, 1] | gun | 1-5 yinelenmeyen öğe, 1-90 |
| `hatirlatma.saat` | [24, 1] | saat | 1-5 yinelenmeyen öğe, 1-168 |

Tam sayı zorunlu; metin sayı kabul edilmez. Listeler büyükten küçüğe saklanır. Gerekçe kırpılınca 3-500 karakter.
[KARAR] ihlali: `kural: "MIN_KONTROL_IPTALDEN_UZUN_OLMALI"`. Eşitlik de ihlaldir ("uzun olmalıdır", PLAN 4/7).

### Denetim
- `nesne` = `nesne_tur` tam eşleşme; `eylem` tam eşleşme; `aktor` uuid. `baslangic` dahil, `bitis` hariç (ISO, saat dilimli). Boş parametre süzgeç değildir. Tarih aralığı ofset sonrası 1900-01-01 ile 3000-01-01 (hariç); dışı 400 (B-26).
- `limit` varsayılan 50, en çok 100. Sıra `id` azalan. `imlec` opaktır, `sonrakiImlec` son sayfada `null`.

### CSV
- Başlık: `ad, soyad, dogum_tarihi` zorunlu; `veli_telefon, veli_eposta` isteğe bağlı. Türkçe yazım ve büyük harf kabul edilir (`Doğum Tarihi`, `Veli E-posta`). Ayırıcı başlıktan bulunur: `,` ya da `;`.
- Tarih: `YYYY-AA-GG` ya da `GG.AA.YYYY`; 1900 öncesi geçersiz. En çok 5000 satır (boş satırlar dahil), 50 sütun, hücre en çok 200 karakter. Hız sınırı: kullanıcı başına 15 dakikada 60 istek (dosya hatası da sayılır).
- `satir` tablo programındaki satır numarasıdır: başlık 1; boş satır numara tüketir, toplama girmez.
- Satır kodları: `AD_ZORUNLU, SOYAD_ZORUNLU, DOGUM_TARIHI_ZORUNLU, DOGUM_TARIHI_GECERSIZ, DOGUM_TARIHI_GELECEK, VELI_ILETISIM_ZORUNLU, VELI_TELEFON_GECERSIZ, VELI_EPOSTA_GECERSIZ, YINELENEN_SATIR, FORMUL_ENJEKSIYONU, SUTUN_SAYISI, HUCRE_GECERSIZ`.
- Dosya kuralları (kayıt oluşmaz): `GOVDE_COK_BUYUK, GOVDE_METIN_OLMALI, BOS_DOSYA, KODLAMA_GECERSIZ, KAPANMAMIS_TIRNAK, BASLIK_EKSIK, BASLIK_YINELENEN, SATIR_SINIRI, SUTUN_SINIRI`. `SUTUN_SINIRI` başlıkta ya da herhangi bir satırda 50 aşılınca gelir, `{enCok}` taşır.
- `HUCRE_GECERSIZ`: 200 karakter aşımı, sekme dışı kontrol ve biçim karakteri (`\p{Cc} \p{Cf} \p{Cs} \p{Co}`), hücre içi satır sonu (CR, LF, U+2028, U+2029). Yalnız görünmez karakterli ad ya da soyad boş sayılır (`AD_ZORUNLU`).

## Kararlar
| Konu | Karar | Gerekçe |
|---|---|---|
| İzinler | Yeni izin ve rol-izin satırı yok: `ayar.*`, `ogrenci.duzenle`, `denetim.oku` 0007'de var | PLAN 3 matrisi zaten tohumlu. Ayarlar: süper yönetici ve yönetici |
| `denetim.oku` | HİÇBİR role bağlı değil, uç bu yüzden şu an kimseye açık değil | Kullanıcı kararı bekliyor (B-01). Test yalnız teste özel rol kullanır ve sonra siler |
| [KARAR] kuralının yeri | Uygulamada; tüm ayar satırları `FOR UPDATE` ile sabit sırada kilitlenir | Satır bazlı sürüm tek başına iki anahtarın paralel değişimini (write skew) engellemez. Veritabanı tetikleyicisi yok: kuralı atlayabilecek tek yol uygulama rolünün elle SQL'i |
| Ayar tablosu | `kapsam` sütunu var, yalnız `genel` kabul eder | PLAN 5: ders/paket bazlı sonra. Uygulama satır ekleyip silemez, anahtar değiştiremez |
| Denetim `ozet` | Eylem bazlı izin listesi, bilinmeyen eylemde `null`. `ayar.guncellendi`: eski -> yeni; `ice_aktarim.on_izleme`: sayılar; `oturum.*`: biçimi denetlenen `neden`, `kapsam` | Ham once/sonra e-posta özeti gibi alan taşır. IP, cihaz, istek kimliği, rol, gerekçe dönmez. Gerekçe serbest metindir, kişi verisi içerebilir |
| Denetim okuma izi | Okuma işlemi denetime yazılmaz | İstenmedi; rol bağlanırken gözden geçirilmeli |
| Idempotency | `INSERT ON CONFLICT` ile atomik kapma; `bitis_at` uçuşta kilit bitişi (60 sn), tamamlanınca kayıt bitişi (24 saat) ve aynı zamanda kilit belirteci | Şema değişmedi. Süresi dolan kilidin eski sahibi yeni sahibin yanıtını yazamaz, kilidini bırakamaz |
| Idempotency yanıtları | Aynı anahtar: uçuşta 409 `IDEMPOTENCY_ISLENIYOR`, farklı parmak izi uçuşta da sonra da 422, tamamlanmış aynı istek yeniden oynatılır. Kalıcı 4xx kaydedilir, geçici durumlar bırakılır | Önceki davranış korundu. Gövdesiz 2xx (204) artık kaydedilir; önce kaydedilmeyip iş iki kez yapılıyordu |
| Depo arayüzü | `al/koy/kilitle/kilidiBirak` yerine `kap/uzat/tamamla/birak` | Eski arayüz kilit anında parmak izi taşımıyordu, `parmak_izi NOT NULL` ile uyuşmuyordu ve iki adımlıydı |
| Yanıt yazılamazsa | İstemciye işin yanıtı döner, hata günlüğe yazılır, kilit süreyle düşer | İş bitmişken 500 dönmek istemciyi tekrar denemeye iter |
| Formül enjeksiyonu | Boşluk, kontrol ve biçim karakteri (`\p{C}`: U+0085, U+200B, U+202E vb.) atlanarak baştaki `= + - @` (tam genişlik eşleri dahil) her hücrede hata | Görev tanımı. Tek istisna (lider kararı, gerçek dosyalarda yaygın): `veli_telefon` sütununda yalnız rakam, U+0020 boşluk ve parantez içeren `+90 ...` biçimi kabul edilir. Gerçek aktarımda (Faz 2) numara normalize edilip öyle saklanmalı |
| `+` ile başlayan telefonda tire ve nokta (B-31) | Reddedilir: `+90-555-123-45-67`, `+90.555.123.45.67`, `+90 (555) 123-45-67` satırı `FORMUL_ENJEKSIYONU`. `0555-123-45-67` geçerli kalır | Normalize şartına bırakmak dosyanın kullanıcının tablo programında açılma riskini kaldırmaz: `+90-555-...` aritmetik olarak hesaplanıp numarayı sessizce bozar. Reddin bedeli küçük: satır açıkça hata alır, kullanıcı boşlukla ya da `0` ile yazar. Excel ile denenmedi; karar en kötü durum varsayımıyla alındı |
| CSV DoS sınırları (B-18) | Ayrıştırıcı tek geçişli; hücre 201. karakterde kesilir, 50 sütun ve 5000 satır aşılırsa erken dosya hatası; sütun yerleri bir kez bulunur; sınırı aşan hücrenin içeriği denetlenmez; `EPOSTA_BICIMI` geri izlemesiz (kabul kümesi eskisiyle birebir, `packages/shared/test/shared.test.ts`). Ölçüm (6 GB geliştirme makinesi, gerçek soket): 1 MiB en kötü girdilerde istek en çok 173 ms, `/saglik` en çok 150 ms | 50 sütun: tanınan 5 sütun ve tablo çıktılarındaki ek sütunlara yeter |
| Ön izleme hız sınırı (B-33) | `kimlik.giris_siniri` altyapısı, kapsam `on_izleme_kullanici`, anahtar kullanıcı kimliğinin özeti; 15 dakikada 60. Ayrıştırmadan önce sayılır. İlk aşımda denetim `oturum.sinir_asildi` (`kapsam=on_izleme_kullanici`). Kod `COK_ISTEK`: `COK_FAZLA_DENEME` metni girişten söz eder | Yeni eylem kodu açılmadı, web kataloğu değişmesin |
| Kilit süresi aşımı (B-20) | Canlı işleyici kilidi süresinin üçte birinde bir uzatır (`IdempotencyDeposu.uzat`, belirteç her uzatmada değişir). Aynı anahtarlı ikinci istek 409 alır, iş ikinci kez yapılmaz. Süreç ölürse uzatma durur, kilit süresinde düşer (60 sn). Takılı işleyici için üst sınır 15 dakika. Sahiplik kaybolursa eski sahip yanıt yazamaz | Şema değişmez. **Sınır:** süreç işi işlemeye aldıktan sonra ölürse, olay döngüsü ya da veritabanı kilit süresinden uzun durursa yeniden deneme işi ikinci kez başlatabilir. Bu yüzden PLAN 14 şartı sürer: ödeme ve hak rotalarında veritabanı tekil anahtarı kabul ölçütüdür |
| Idempotency kayıt kuralı (B-21, B-22, B-23) | Geçici durumlar kaydedilmez (5xx, 408, 425, 429), aynı anahtarla yeniden denenir. Kimliksiz istek 401: `acik` + `idempotent` rota çalışmaz, ortak anonim alan yok. İkili yanıt baytı baytına saklanır. Akış yanıtı saklanamaz: durum gövdesiz kaydedilir, hata günlüğe yazılır, iş tekrarlanmaz | İşe başlamamış 409 (`IDEMPOTENCY_ISLENIYOR`) zaten kayda girmez; işleyicinin ürettiği 409 (`CAKISMA`) kaydedilir, aynı istek aynı sonucu alır |
| Yanıt gövdesi saklama (B-19) | AES-256-GCM ile şifreli (`depo/idempotency-sifre.ts`, yalnız `node:crypto`), ek doğrulama verisi satır anahtarı. Anahtar `IDEMPOTENCY_SIFRE_ANAHTARI` (base64, 32 bayt), üretimde yoksa sunucu açılmaz; geliştirme ve testte süreç başına rastgele. Çözülemeyen gövde (anahtar değişti): durum gövdesiz yeniden oynatılır, iş tekrarlanmaz. **Değerlendirilen asgari yol:** gövdeyi hiç saklamayıp yalnız durum dönmek. Reddedildi: yanıtı kaybeden istemcinin tek kurtuluşu yeniden oynatmadır ve sözleşme bunu vaat ediyor (QA ve API testleri aynı gövdeyi bekliyor); rota başına alan listesi ise henüz rota olmadan varsayımdır. **Rota kuralı (Faz 2):** idempotent rota yanıtı asgari olur (kimlik ve durum), kişi verisi taşımaz; şifreleme ikinci kilittir | Anahtar değişimi en çok 24 saatlik gövdeleri yitirir, iş tekrarlanmaz. 0010 öncesi şifresiz satır okunur ve süresiyle temizlenir. Saklama süresi ve şifreleme yeterliliği [DOĞRULA: KVKK danışmanı] |
| Idempotency temizliği (B-19) | `sistem.idempotency_temizle(adet)` (0010): süresi dolanı parti parti siler, silinen sayısını döner; `adet` kadar dönerse yeniden çağrılır. PUBLIC ve `akademi_app` çalıştıramaz, uygulama rolünde DELETE de yok | Worker yok: gelene kadar yönetim/migrate rolü günlük çalıştırır. Worker gelince pg-boss işi, ayrı yönetim bağlantısıyla çağırır. Otomatik çalıştırma henüz YOK |
| 18 yaş altı veli iletişimi | Telefon ya da e-postadan en az biri yeter | "telefonu/e-postası" böyle yorumlandı; Faz 2'de hesap açma ikisini de isterse sıkılaştırılır |
| Yinelenen | Aynı ad + soyad + doğum tarihi, Türkçe küçük harf ve boşluk normalize; ilki geçerli kalır | Yalnız dosya içi: mevcut kayıtlarla karşılaştırma Faz 2 |
| KVKK | Kayıtta ve denetimde yalnız sayılar, dosya SHA-256 özeti ve bayt. Yanıtta hücre değeri yok. Satır verisi hiçbir tabloya yazılmaz | PLAN 13. Ön izleme ucu bu yüzden `idempotent` değil; değişse de yanıtta veri yok |
| Kodlama | Geçersiz UTF-8 (`U+FFFD`) dosya hatası | Windows-1254 dosya sessizce bozuk ad üretmesin |

## Faz 2'ye kalanlar
**Gerçek aktarım bu fazda YOK.** Bu uç `kisi` tablolarına yazmaz. Faz 2: satır verisini kalıcılaştırmadan onaylı aktarım akışı, `asama` kümesini genişletme, mevcut kayıtlarla yineleme, veli hesabı ve bağlantısı, öğretmen ve paket CSV'leri.

## Açık işler
1. **Ayar tüketicisi yok:** Değerler henüz hiçbir iş kuralını etkilemez; iptal, telafi, min kontrol ve hatırlatma akışları Faz 1-3'te buradan okuyacak.
2. **Idempotency kullanan üretim rotası yok:** Depo `server.ts`'e bağlı, altyapı testlerle sınandı; ilk gerçek kullanıcı ödeme/randevu rotaları.
3. **Ölü idempotency satırı:** `parmak_izi` değişmez (grants) ve uygulama silemez: süresi dolmuş satırı yalnız aynı istek yeniden kapar, farklı istek temizlik silene kadar 422 alır. Temizlik işlevi 0010'da var ama **zamanlanmış çalıştırması yok**: worker gelene kadar yönetim işi, üretimden önce devops'a bağlanmalı.
4. **Kilit aşımında kalan risk:** Uzatma canlı işleyiciyi korur; süreç ölümü ve uzun duraklama için iş kuralları ayrıca tekil anahtarla korunmalıdır (PLAN 14).
5. **Üretim ortam değişkeni:** `IDEMPOTENCY_SIFRE_ANAHTARI` dağıtıma ve `.env.example`'a eklenmeli (devops); yoksa üretim sunucusu açılmaz.
6. **B-25 kabul edildi (2026-11-21, kararlar/04 madde 33):** [KARAR] kuralı veritabanında yok, bilinçli sınır yazılı kabul. Pilot öncesi yeniden değerlendirilir.
