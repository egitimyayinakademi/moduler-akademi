# Faz 1 P9b: yoklama düzeltme, iş listesi, iptal önizleme, plan değişikliği + plan itirazı

Sahip: backend-developer. Tarih: 2026-11-19. Dayanak: `faz1/01` G-07, G-11, G-21, G-22, bölüm 5; `faz1/02` 8; karar 13, 14; L-14, L-31, L-32; rapor 13 (defter kilitleri). Sözleşme tipleri `packages/shared/src/duzeltme.ts`. Migrasyon, `yetki.ts` (yeni izin yok), hak defteri SQL'i değişmedi; web, RLS, bildirim yok.

## Uçlar
Yazma uçları `Idempotency-Key` ister, gövde `strict`. Yabancı ve olmayan kimlik aynı 404. Yanıtlarda kısıt adı, başka öğrencinin verisi, bağlantı yok.
| Uç | İzin | Gövde / yanıt |
|---|---|---|
| `POST /ders-oturumlari/:id/yoklama-duzelt` | `yoklama.duzenle` | `{gerekce, yoklama[{randevuId,durum}]}` -> `{ders, kayitlar, degisenSayisi}` |
| `GET /is-listesi` | `takvim.goruntule` + tür kapısı | `{kalemler[{tur,oturumId,kursAd,ogretmenAd,baslangicAt,bitisAt,durum,sayi,min,sureGecti,olayAt}], kesildi, sunucuSaati}` |
| `GET /ders-oturumlari/:id/iptal-onizleme` | `takvim.duzenle` | `{durum, etkilenenOgrenciSayisi, telafiSayisi}` |
| `GET /ders-oturumlari/:id/etkilenenler` | `takvim.goruntule` + `randevu.goruntule` | `{oturumId,kursAd,baslangicAt,durum,iptalKaynak,planDegistiAt, ogrenciler[{randevuId,ogrenciAd,yasSinifi,durum,kaynak, telefon?,telefonKaynagi?}]}` |
| `POST /ders-oturumlari/:id/degisiklik-onizleme` | `takvim.duzenle` + `randevu.goruntule` | `{baslangicAt?, ogretmenId?}` -> `{once, sonra, gerekceGerekli, etkilenenOgrenciSayisi, cakisanOgrenciSayisi, ogrenciler[{randevuId,ogrenciAd,yasSinifi,cakisiyor}], telafiyeAlinacak[]}` (yazmaz, kilitlemez) |
| `PUT /ders-oturumlari/:id` (değişti) | `takvim.duzenle` | `+ telafiyeAlinacak[]` (L-14) -> `{oturum, telafiSayisi}`; randevulu derste saat/öğretmen açıldı |
| `POST /randevularim/:id/plan-itirazi` | `randevu.kendi.iptal` | `{}` -> `{randevu}`; `RandevuGorunumu.planItirazEdilebilir` eklendi |

## Kurallar ve hata kodları (yeni kod yok; yeni kural `PLAN_DEGISMEDI`)
- **G-21:** ders `yayinda` ve başlamış: her aktif randevu için satır şart (`KATILIM_EKSIK`), yoklama yazılır (`duzeltme=true`, gerekçe), ders aynı işlemde `tamamlandi`. Ders `tamamlandi`: yalnız kayıtlı durumdan farklı satırlar yeni sürüm, `tamamlandi` <-> `katilmadi` (0015 geçişi); fark yoksa 200, `degisenSayisi 0`, denetim yok. Başlamamış `DERS_BASLAMADI`; iptal/taslak `OTURUM_DURUMU_UYGUN_DEGIL`/404; yabancı randevu `RANDEVU_LISTEDE_YOK`. Öğretmen yazamaz (süre sonrası `YOKLAMA_SURESI_GECTI`, 403 bu uçta); girilene kadar ders "Tamamlandı" sayılmaz [KARAR] ve iş listesinde kalır. Denetim `ders_oturumu.yoklama_duzeltildi` (gerekçe, randevu başına önce/sonra).
- **G-22:** tür izinleri: `yoklama_eksik`, `min_alti` = takvim; `yapamadi`, `plan_degisti` = takvim + randevu (yetkisiz tür hiç dönmez). Eşikler ayardan: `katilim.girme_sure_saat`, `min_katilimci.kontrol_saat`. Min altı yalnız grup. Yapamadı/planı değişti son 14 gün (arama izi L-31 gelince kapanır); yoklaması eksik düzelene kadar kalır. Tür başına 100. Kalemlerde öğrenci verisi yok.
- **Etkilenenler:** iptalle telafiye alınanlar (`akademi`, `ogretmen_yapamadi`), plan çakışmasıyla telafiye alınanlar ve planı değişen yayındaki dersin eski öğrencileri. Telefon: `ogretmen.goruntule` (Süper, Yönetici, Planlama, Destek; Finans görmez; 04/24 bağlantı kapısıyla aynı). 18 yaş altı: birincil veli, yoksa kendi; 18+: kendi. Yetkisiz yanıtta anahtar hiç yok. Telefon dönen istek denetimde (`etkilenenler_goruntulendi`, değer yok, 04/30).
- **G-07 randevulu:** ders başlamamış (`OTURUM_BASLAMIS`), 24 saat kuralı ve gerekçe aynen. Saat değişince öğrencinin başka yer tutan randevusuyla çakışanlar (DB EXCLUDE aksi halde işlemi geri alırdı) `telafiyeAlinacak` ile aynı işlemde telafiye alınır (olay `akademi`, sabit gerekçe); küme farklıysa `PLAN_ONIZLEME_ESKI` (hiçbir şey yazılmaz). Kalan randevuların `iptal_sonu_at` değeri ders kayması kadar ötelenir (öğrencinin gördüğü süre korunur, ayar yeniden okunmaz). `plan_degisti_at` ve seriden ayrılma önceki gibi. `RANDEVULU_DEGISIKLIK` artık üretilmez (sabit duruyor).
- **Plan itirazı:** `plan_degisti_at > randevu.olusma_at` (değişiklikten sonra alan itiraz edemez: `PLAN_DEGISMEDI`), ders yayında ve başlamamış (`OTURUM_BASLAMIS`), randevu onaylı; `iptal_sonu` geçmiş olsa da. 13 yaş altı kendi adına 403. Zaten `telafi_bekliyor` ise 200 ve değişiklik yok.
- Kilit sırası: yoklama düzeltme oturum -> randevular (id); plan değişikliği öğretmen -> oturum -> randevular -> yeni telafi paketleri; plan itirazı öğrenci profili -> randevu -> yeni paket (öğrenci iptaliyle aynı).

## Hak / finans etkisi (data-architect ve QA gözden geçirmesi gerekir)
Defter SQL'i, tetikleyiciler, bakiye, tutar, iade formülü DEĞİŞMEDİ; yalnız mevcut `satirEkle` ve `randevulariTelafiyeAl` çağrılır. `akademi_app` `duzeltme/fark/acilis` yazamaz; bu fazda gerekmedi.
| Olay | Defter | Not |
|---|---|---|
| Yoklama düzeltme / geç giriş | YOK | Hak randevuda düşmüştür; Katıldı <-> Katılmadı hak değiştirmez (test: defter satır sayısı, toplam ve türler aynı). Hak iadesi G-15 istisnası |
| Plan değişikliğinde çakışan öğrenci | `telafi` +1, yeni 0 TL telafi paketi, bitiş = şimdi + `telafi.gecerlilik_gun` | Karar 13 yolu; randevu `telafi_bekliyor`; para iadesi yok |
| Plan itirazı | `telafi` +1, aynı yol, olay `plan_itirazi` | İade değil (özgün paket bakiyesi değişmez); iade tabanına girmez; tekrar çağrı/yarış ikinci telafi yazmaz (durum, DB `iptal_olayi_randevu_uq`, `ogrenci_paketi_kaynak_randevu_uq`) |
| İptal önizleme, plan önizleme, iş listesi, etkilenenler | YOK | Salt okuma |
Not: telafi `neden` sütunu `ders_iptali` kalır (helper değişmedi); ayrım `iptal_olayi.kaynak` ile.

## Testler
`apps/api/test/duzeltme-is-listesi-pg.test.ts` (17, gerçek PG, kendi verisi): düzeltme zinciri + defter değişmezliği, süre sonrası, yetki/girdi/404 eşitliği, paralel düzeltme, dört kalem türü, tür kapısı, önizleme yan etkisizliği, etkilenenler ve telefon kapısı + denetim, plan önizleme/`PLAN_ONIZLEME_ESKI`/çakışan telafi/`iptal_sonu` kayması, 24 saat, itiraz kuralları, yarışlar (çift itiraz, itiraz x iptal, itiraz x ders iptali). `13_matris` listesine 6 uç eklendi. Eski testler güncellendi: `randevu-pg` ve `ders-oturumu-pg` "randevulu değişiklik kapalı" beklentisi.

## Açık işler
- Telefon kapısı için `ogretmen.goruntule` kullanıldı (yeni izin yok); ayrı `ogrenci.iletisim` istenirse yeni izin + migrasyon, lider kararı.
- L-31 "Arandı" izi (P8) yok: yapamadı/planı değişti kalemleri 14 günde düşer. L-32 (bağlantı alındıktan sonra itiraz) `baglantiAcilisAt` ile P8/G-16'da.
- Plan değişikliği (PUT) ile aynı anda öğrenci başka derse yazılırsa DB EXCLUDE (23P01) işlemi geri alır, `OGRENCI_CAKISMA {}` 409 döner (5xx değil); web "önizlemeyi yenile" metni.
- Web hata metinleri: `PLAN_ONIZLEME_ESKI`, `PLAN_DEGISMEDI` yeni kural; `RANDEVULU_DEGISIKLIK` metni artık ölü.
- Yönetim yoklaması "kendi kaydı/velisi" kontrolü (karar 14) hâlâ yok; QA değerlendirsin.

## P9 QA sonrası
- Y1 (lider): öğretmen "yapamadım"ı yalnız ders başlamadan önce der; başladıysa 400 `DOGRULAMA_HATASI` `kural: DERS_BASLADI_YONETIM_GEREKLI` (önizleme dahil). Başlamış derste yol yönetim iptalidir (`/ders-oturumlari/:id/iptal`). `eylemler.yapamadim` yalnız başlamadan önce true. Sıra: pencere dışı `YOKLAMA_SURESI_GECTI` önce, sonra bu kural. Hak/finans SQL'i değişmedi.
- Y2: `ogretmenKimligi` yazma yollarında (tamamla, yapamadım, önizleme) `durum = 'aktif'` ister (pasif profil 404); program/ayrıntı okuması değişmedi.
- N1: iş listesi "yoklaması eksik": yalnız yoklaması girilmemiş yer tutan randevusu olan ders, son 30 gün (`IS_LISTESI_YOKLAMA_GERI_GUN`), yeni önce; `kesildi` korunur.
- N2: yönetim `tamamla` ve `yoklama-duzelt`, kendi öğrenci kaydı ya da velisi olduğu öğrencinin bulunduğu derste 403 `KENDI_KAYDI`.
- N3: telafi `hak_defteri.neden` kaynağa göre: `ders_iptali` (yönetim), `ogretmen_yapamadi`, `plan_itirazi` (neden serbest metin, kısıt yalnız dolu ister; migrasyon yok). Not: yukarıdaki "neden ders_iptali kalır" notu yönetim iptali için geçerlidir.
- N4: etkilenenler listesi `plan_itirazi` telafilerini de içerir.
