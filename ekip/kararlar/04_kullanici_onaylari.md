# Kullanıcı onayları

Tarih: 2026-11-05. Onay veren: kullanıcı (sohbette "Üçünü onayla").

| # | Konu | Onaylanan karar |
|---|---|---|
| 1 | Doğum bilgisi | Tam doğum tarihi (`dogum_tarihi date`) tutulur; yaş sınıfı (13/18 sınırı) sunucuda hesaplanır, öğretmen ve destek yalnız yaş sınıfını görür. PLAN'daki "doğum yılı" ifadesi bununla yer değiştirir. |
| 2 | Teknoloji yığını | Vite + React + TypeScript SPA, ayrı Node API (Fastify veya Hono) + worker, pnpm monorepo, PostgreSQL, pg-boss. Web'de çerez, mobilde belirteç + güvenli depolama. PLAN'daki Next.js [ÖNERİ] yerine geçer. |
| 3 | K1 | Öğrenci iptalinde "iade" = hak iadesi (ana eylem "Hakkımı geri ver"); para iadesi ayrı talep akışıdır. |

| 4 | İade formülü | Ödenen net tutar ÷ paket ders sayısı × kullanılmayan ders; yuvarlama farkı son iadeye; telafi ve açılış hakları tabana girmez; formül sürümlü. Cayma/iade hukuku için hukuki görüş ayrıca alınacak [DOĞRULA]. |
| 5 | İptal kuralı | Süre dışı iptal reddedilir; süre içi iptalde hak iade olur; yoklamada gelmeyenin hakkı düşer; yönetici istisna verebilir. |
| 6 | MVP kesimi | MVP-A (Faz 0-2: giriş, roller, program, randevu, yoklama, hak defteri, manuel ödeme, ödeme öncesi yer tutma) → pilot; MVP-B (Faz 3-4: iyzico, WhatsApp, raporlar, veli akışları). |
| 7 | Onay eşiği | Tüm iade ve hak düzeltmelerinde iki farklı kişi onayı (talep eden ≠ onaylayan, tutar fark etmez). |
| 8 | Yedek hedefi | RPO 15 dk / RTO 2 saat: WAL arşivi + günlük yedek, ikinci yurt içi sağlayıcıda şifreli kopya, aylık geri yükleme testi. |
| 9 | Maliyet | Kademeli. Faz 0'da yalnız ücretsiz yerel geliştirme; VPS/alan adı pilot öncesi, Apple/Google/macOS CI mağaza paketi zamanı; her kalem için kullanıcıya liste ve fiyat sunulur, satın alımı kullanıcı yapar. |

## Faz 0 sonu kararları (2026-11-06)

| # | Konu | Onaylanan karar |
|---|---|---|
| 10 | Denetim kaydını okuma (`denetim.oku`) | Süper yönetici ve Yönetici. |
| 11 | Veli bağlama (`veli.baglanti`) | Süper yönetici, Yönetici ve Destek. Her bağlama denetime yazılır, ikinci veli gerekçe ister. |
| 12 | Personel ve Yetkiler ekranı | Faz 0'da yapılır: liste, ekleme, rol verme, pasifleştirme; yalnız Süper yönetici. Özel rol tanımı yok. "Personel" ve "Ayarlar" ayrı menü kalemidir. |
| 13 | Denetimde gerekçe | Denetim okuyana görünür, yalnız kayıt ayrıntısında; listede ve aramada yok. Gerekçe alanında "kişi bilgisi yazmayın" uyarısı olur. |
| 14 | Pilotta giriş kodu | SMS, MVP-A'ya alınır. Yerli sağlayıcı sözleşmesini kullanıcı yapar. Hesapta telefon zorunlu olur. WhatsApp ve diğer bildirimler MVP-B'de kalır. |
| 15 | Para iadesi talebi | Paketlerim ekranından, paket bazında. Randevu ekranından kaldırılır; süresi geçen randevu bunu etkilemez. |
| 16 | Menü izinleri | Öğretmenler: Süper, Yönetici, Planlama, Destek. Veliler: Süper, Yönetici, Destek, Finans. Ders raporu: Süper, Yönetici, Planlama. Finans raporu: Süper, Yönetici, Finans. Her menünün kendi izni olur; veli iletişim bilgisinde alan filtresi sunucuda uygulanır. |
| 17 | Yedek altyapısı (B-52) | Faz 0'da yerel yedek ve geri yükleme denemesi (`scripts/yedek.mjs`). Sunucu tarafı (WAL arşivi, ikinci sağlayıcıda şifreli kopya, aylık otomatik deneme, RPO 15 dk / RTO 2 saat) VPS gelince, pilot öncesi şart olarak yapılır. |

## Faz 1 kararları (2026-11-07)

Gerekçe ve seçenekler: `ekip/faz1/01_gereksinim.md` bölüm 8 ve 10, `03_ekranlar.md` bölüm 12, `ekip/tartisma/faz1_*`, `10_faz1_lider_kararlari.md`.

| # | Konu | Onaylanan karar |
|---|---|---|
| 18 | Hak Faz 1'de | Hak düşme, hak iadesi ve telafi Faz 1'de. Hak yalnız geliştirme ve testte verilir; canlıda hak veren ekran yok. Para, satış, para iadesi, hak düzeltme Faz 2'de. |
| 19 | Öğrenci girişi | Girişi olan öğrencide e-posta zorunlu. Kendi numarası yoksa (yalnız 13-17) kod birincil veliye gider; QA'nın 7 koşuluyla (`tartisma/faz1_qa-security-engineer.md`, K-2): kod hedefi değişimi yeniden doğrulama ister, 18 yaş gününde veli kanalı oturumu kapanır, ikinci veli hedef olmaz, telefon başına kota, numara gösterilmez, parola kuralı sıkılaşır (B-48), parola sıfırlama aynı kuralla tasarlanır. Karar 14'ün dar istisnasıdır; KVKK görüşüne eklenir [DOĞRULA]. |
| 20 | Pilotta bildirim | Otomatik bildirim yok. Elle arama + takip listesi (kim arandı), öğrenci ekranında rozet; saati değişen dersi kaçıran öğrenci iş listesine düşer. Küçük pilot içindir; ölçek netleşince yeniden bakılır. |
| 21 | Süre dışı ve "Katılmadı" istisnası | Tek kişi: Süper/Yönetici + gerekçe + yeniden doğrulama + denetim; kendi kaydı veya velisi olduğu öğrenci olamaz. Hak istisna nedeniyle işaretlenir; Faz 2 iade önizlemesi bunu ve kimin verdiğini gösterir, iki kişi onayı bunu görür. Karar 7'nin bu okuması kullanıcı onaylıdır. |
| 22 | "Dersi yapamadım" | Telafi hemen oluşur: gerekçe + denetim. Katılım girilmiş derste reddedilir. Öğretmen başına 30 günlük sayı iş listesinde. Yanlış bildirim Faz 2'de hak düzeltmeyle (iki kişi) düzelir. |
| 23 | Hak eşleşmesi | Branş + tür. Paket ve ders aynı branş ve türde olmalı. |
| 24 | Ders bağlantısı | Öğrenciye yalnız kendi dersinde, 30 dk önce ve ders bitene kadar. Personelden Süper, Yönetici, Planlama, Destek görür; Finans görmez. Görüntüleme denetime yazılır, değer yazılmaz. Cihazda saklanmaz, Zoom/Meet alan adı dışı reddedilir. Zoom/Meet'te bekleme odası açılmalı [DOĞRULA]. |
| 25 | Randevu onayı | Pilotta yalnız otomatik. |
| 26 | Öğretmen ve kurs düzenleme | Süper, Yönetici, Planlama. |
| 27 | Grubun kalan derslerine toplu kayıt | 1B, yalnız yönetim, her ders için ön izleme. |
| 28 | Veli iletişim | Destek açık, Finans maskeli görür; ikisi de doğum tarihini görmez. |
| 29 | Akademi iptalinde telafi | Para iadesi tabanına girmez (karar 4); hukuka sorulur [DOĞRULA]. |
| 30 | Kişisel veri okuma izi | Telefon ve ders bağlantısı görüntülemeleri denetime yazılır. |
| 31 | Ekranlar | Takvimde renk durumu anlatır; telefonda hafta dikeyde ajanda; öğretmende Ana ve Bugün tek "Bugün"; her rolde "siz"; uygun olmayan saate uyarı + "Yine de planla", çakışma her zaman engel; webde ders oluşturma tek ekran, mobilde 3 adım; takvim Pzt-Cmt, Pazar'da ders varsa sütun açılır; tablet için ayrı düzen yok. |
| 32 | K-2 hedef değişimi yetkisi (K-P6-1) | Veli kod hedefini değiştiren işlemler (birincil veli değişimi, bağ kapatma, veli telefonu düzeltme) yalnız Süper/Yönetici; Destek davet üretebilir, hedef değiştiremez. Ayrıntı `ekip/faz1/04_p6_ogrenci_veli_kaydi.md` bölüm 6, 8. |

| 33 | B-25 [KARAR] kuralının veritabanında korunması | 2026-11-21, kullanıcı AI önerisini onayladı: karar 08'deki bilinçli sınır yazılı kabul (uygulama yolu korumalı; veritabanı düzeyinde ek tetikleyici/0020 yapılmaz). Yeniden değerlendirme: pilot öncesi, VPS'te veritabanı erişimi kısıtlanınca. `11_ayarlar` B-25 testi `todo` kalır (bilinçli sınırı belgeler, kapıda kabul edilmiş istisna). |

## Yayın ve sunucu kararları (2026-11-23)

Kaynak: kullanıcı sohbeti; sunucu incelemesi salt okunur yapıldı, sunucuda değişiklik yok.

| # | Konu | Onaylanan karar |
|---|---|---|
| 42 | Alan adı | `online.yapozelders.com` (alan adında Türkçe karakter olmaz). Squarespace DNS'ine A kaydı `online` → `193.35.154.84` eklendi (2026-11-23). API ayrı alt alan adı açmaz, aynı adres altında `/api`. |
| 43 | Sunucu | Hosting Dünyam Cloud Server #2 (Datacasa İstanbul), Yapı Özel Ders / Yayın Akademi ile ortak. Büyütme gerekmez: RAM 4,3 GB boş, disk 13 GB boş, 100 GB diskin ~60 GB'ı bölümlenmemiş. Sunucuda Nginx değil Docker + Caddy var; bizim `deploy/` Caddy ve Docker compose'a göre yeniden yazılır. Ayrı PostgreSQL 18 kapsayıcısı açılır, canlı `yap-db` kullanılmaz. |
| 44 | Ortamlar | Sunucuda bu sistem için yalnız production; test veya staging kapsayıcısı yok. Geliştirme ve testler yerelde (`akademi_dev`, `akademi_test`). |
| 45 | Yedek | Kullanıcı kararı (2026-11-23): bu sistem için yedek alınmaz, sunucuda da dışarıda da. Karar 17'nin sunucu tarafı (WAL arşivi, ikinci sağlayıcıda şifreli kopya, aylık geri yükleme denemesi, RPO/RTO) bu sistem için uygulanmaz. Riski kullanıcı bilerek üstlendi: sunucu diski bozulursa veya veri yanlışlıkla silinirse öğrenci, veli ve ders verisi geri getirilemez. Yerel geliştirme yedeği (`scripts/yedek.mjs`) etkilenmez. İstenirse sonradan eklenir. PLAN.md'deki B-52 buna göre lider onayıyla güncellenir. |
| 46 | Pilot giriş kodu kanalı | Kullanıcı kararı (2026-11-23): giriş kodu pilotta **e-posta** ile gider, SMS sağlayıcısı beklenmez. Kod, hesabın giriş e-postasına (SMTP ile, `SMTP_URL` + `EPOSTA_GONDEREN`) düz metin olarak gider; bağlantı yok. Karar 04/14'teki SMS kanalının yerine pilotta geçer; SMS adaptörü arayüzü yerinde kalır, sonra eklenebilir. **Bilinen zayıflık [DOĞRULA: güvenlik/KVKK]:** parola ve kod aynı e-posta adresine bağlı olduğundan e-posta hesabını ele geçiren, parolayı da biliyorsa ikinci faktörü de aşar. SMS'te bu iki kanal ayrıdır. Pilotta kabul edildi; ölçek büyürken SMS ya da uygulama tabanlı ikinci faktör yeniden değerlendirilir. Veritabanı kuralı `kullanici_aktif_telefon` aktif hesapta telefonu hâlâ zorunlu kılar (değişmedi). Karar 19'un 13-17 yaş için "kod birincil veliye gider" kuralı e-posta kanalında **tanımsızdır** (velinin e-postası ayrı bir giriş kanalı olarak tasarlanmadı); bu kural kodda henüz uygulanmamıştı, pilotta 13-17 yaş öğrenci girişi açılmaz ya da kendi e-postasına bağlanır: açık karar. |

## Yayın durumu (2026-11-23)
`https://online.yapozelders.com` yayında; ilk Süper yönetici açıldı (QA B-53 kapandı: `apps/api/scripts/ilk-yonetici.ts`), e-posta kodlu giriş kullanıcı tarafından denendi ve çalışıyor. Ayrıntı: `deploy/README.md` "Sunucu durumu".

## Faz 2 kararları (2026-11-21)

Gerekçe, etki analizi ve seçenekler: `ekip/faz2/01_gereksinim_tasarim.md`. Kullanıcı "hepsi uygun" dedi (K-1..K-7 önerileri olduğu gibi). Önerinin G1-G12 gereksinimleri, etki analizi ve dilim sırası da bununla onaylıdır.

| # | Konu | Onaylanan karar |
|---|---|---|
| 34 | Yer tutma (K-1) | 24 saat; dekont yüklenince finans incelemesi bitene kadar donar; öğrenci başına en çok 2 açık yer tutma. Süre dolunca randevu iptal, kontenjan serbest, hak iadesi yazılmaz. |
| 35 | Ödeme yöntemi (K-2) | Havale/EFT ve elden alınan ödeme (kayıtlı, makbuz notu zorunlu). Kısmi ödeme yok. Banka bilgisi Ayarlar'da. |
| 36 | Dekont yükleme (K-3) | Yönetim ve girişi olan öğrenci. PDF/JPG/PNG, en çok 5 MB, içerik imzası denetimi, web kökü dışı dizin, görüntüleme denetime yazılır. |
| 37 | Ödemede dört göz (K-4) | Satışı kaydeden aynı ödemeyi onaylayamaz; ayardan kapatılabilir, kapatma denetime yazılır. |
| 38 | İndirim (K-5) | Yalnız Süper yönetici ve Yönetici; gerekçe zorunlu; tavan ayarı, varsayılan %20; Finans indirim veremez. |
| 39 | İçe aktarım kapsamı (K-6) | Öğrenci + paket + kalan hak (`acilis`, iade tabanına girmez). Geçmiş dersler aktarılmaz. Tek transaction, dosya özetiyle tekrar engeli, toplu iptal ters satırla. |
| 40 | Süre sonu (K-7) | Süresi dolan hak kullanılamaz; günlük işle `sure_sonu` satırı yazılır; bildirim Faz 3. |
| 41 | Hak defteri değişikliği | Dört dar SECURITY DEFINER işlev (hak verme, düzeltme, açılış aktarımı, para iadesi yazma) ve yeni tür `para_iade`; 0015'teki "paket şemasında DEFINER yok" kuralının bilinçli, dar istisnası. Doğrudan yazma kilidi aynen kalır. |

## Hâlâ açık
Pilot tarihi ve ölçek (öğrenci/öğretmen sayısı), cayma/iade hukuki görüşü, muhasebe konuları. Karar 46: 13-17 yaş öğrencinin kodu nereye gider. SMTP hesabı: kullanıcı oluşturur, bilgileri yalnız sunucuda girer. Sunucu: SSH anahtarı (mevcut `yap_vps` anahtarı çalışıyor), `/opt/yap-ozel-ders` kod tabanıyla ilişki, build cache temizliği (silme, onaya bağlı).

## Yapılacak
PLAN.md ve MOBIL_PLAN.md'nin bu üç karara göre güncellenmesi (lider işi; kullanıcı onayı yukarıda).
