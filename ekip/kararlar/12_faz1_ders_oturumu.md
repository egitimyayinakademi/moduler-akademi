# Faz 1 P4: ders oturumu, seri, takvim (randevusuz kısım)

Sahip: backend-developer. Tarih: 2026-11-07. Dal `faz-1-ders-randevu`. Dayanak: `faz1/01` G-04..G-08, G-16, G-02; `faz1/02` 2, 3, 7, 10; `raporlar/09_data_0013`; sözleşme kalıbı `11` bölüm 1. Randevu, hak defteri, öğrenci çakışması, RLS, web yok. Para ve hak defterine dokunulmadı (finans etkisi yok). Hata biçimi `{kod, parametreler}`; kimlik biçimsizse 404; bilinmeyen alan 400; uçlar idempotent değil ve yeniden doğrulama istemez.

## Uçlar
| Uç | İzin | Gövde / sorgu | Yanıt |
|---|---|---|---|
| `GET /ders-oturumlari` | `takvim.goruntule` | Tam biri: `gun` \| `hafta` (YYYY-MM-DD yerel gün) \| `baslangic`+`bitis` (ISO, en çok 42 gün). Süzgeç: `ogretmenId`, `kursId`, `durum` | `{oturumlar[], baslangicAt, bitisAt, kesildi}` (en çok 1000) |
| `GET /ders-oturumlari/:id` | `takvim.goruntule` | | `{oturum}` + `baglanti, iptalKaynak, iptalGerekce, yayinlanmaAt` |
| `POST /ders-oturumlari` | `takvim.duzenle` | `{kursId, ogretmenId, baslangicAt (ofsetli ISO), sureDk?, tur?, min?, max?, rezervasyonKapanisAt?, linkModu?, ozelLink?, durum?: taslak\|yayinda}` | 201 `{oturum}` |
| `PUT /ders-oturumlari/:id` | `takvim.duzenle` | `{surum, baslangicAt?, ogretmenId?, min?, max?, rezervasyonKapanisAt?, linkModu?, ozelLink?, gerekce?}`, en az bir alan | `{oturum}` |
| `POST /ders-oturumlari/:id/yayinla` | `takvim.duzenle` | `{surum}` | `{oturum}` |
| `POST /ders-oturumlari/:id/iptal` | `takvim.duzenle` | `{gerekce}` | `{oturum}` |
| `POST /ders-serileri/onizleme` | `takvim.duzenle` | `{kursId, ogretmenId, ilkGun, yerelSaat "HH:MM", haftaSayisi 2-16, sureDk?, tur?, min?, max?, linkModu?, ozelLink?, durum?, kapanisOnceDk?}`. Yazmaz, denetim yok | `{sureDk, tarihler: [{sira, baslangicAt, bitisAt, cakisma: {dersAd, baslangicAt, bitisAt}\|null}]}` |
| `POST /ders-serileri` | `takvim.duzenle` | Aynı gövde + `siralar?: number[]` | 201 `{seriId, oturumlar[], atlananlar: [{sira, baslangicAt, neden: "CAKISMA"}]}` |

`oturum` liste biçimi: `id, kursId, kursAd, bransId, ogretmenId (profil kimliği), ogretmenAd, seriId, seriSira, seridenAyrildi, baslangicAt, bitisAt, sureDk, tur, min, max, rezervasyonKapanisAt, durum, planDegistiAt, linkModu, baglantiVar, surum`. Bağlantı değeri liste ve yazma yanıtlarında yok.

## Hata kodları
- Yeni: **`OGRETMEN_YETKIN_DEGIL`** (409, parametresiz; `oturum_yetkinlik`: önce serviste, yayında/öğretmen değişiminde tetikleyici de verir). Web metni UI/UX'in (altı bekleyen koda yedinci).
- `OGRETMEN_CAKISMA` 409 `{dersAd, baslangicAt, bitisAt}` (ön denetim); EXCLUDE son kapı `{}` verir. `oturum_seri_sira_uq` iç hata (`SUNUCU_HATASI`). Diğer `oturum_*`/`seri_*` CHECK'ler `DOGRULAMA_HATASI`.
- `CAKISMA {guncelSurum}` iyimser kilit. `DOGRULAMA_HATASI {kural}`: `GECMIS_ZAMAN, KONTENJAN_TUTARSIZ, BAGLANTI_YOK, OGRETMEN_PASIF, KURS_PASIF, OTURUM_DURUMU_UYGUN_DEGIL, GEREKCE_GEREKLI, OTURUM_BASLAMIS, RANDEVULU_DEGISIKLIK, MAX_RANDEVUDAN_AZ (+mevcut), RANDEVU_VAR_IPTAL, ARALIK_GECERSIZ, OGRETMEN_GELECEK_DERS_VAR (+dersSayisi, dersler[20])`.

## Kararların yorumu (itiraz edilebilir)
1. **Kilit:** Yazmalar önce öğretmen profilini `FOR NO KEY UPDATE` kilitler (02/6): eşzamanlı çakışan eklemeler sıraya girer, `40P01` yerine biri `OGRETMEN_CAKISMA` alır; aynı kilit `pasiflestir` ile yarışı kapatır (G-02 testli). Kurs `FOR SHARE`.
2. **Bağlantı görme izni:** karar 04/24 (Finans görmez) için `ogretmen.goruntule` (Süper, Yönetici, Planlama, Destek) kullanıldı; `takvim.goruntule` Finans'ı da içerir. Görüntüleme denetime yazılır (`ders_oturumu.baglanti_goruntulendi`), değer hiçbir yere yazılmaz. Derse özel bağlantı sabit odadan önce gelir; sabit oda okumada çözülür. Öğretmen/öğrenci erişimi sonraki paket.
3. **24 saat:** Eski saate göre; yalnız `yayinda`. Taslak serbest. Başlamış ders: `OTURUM_BASLAMIS`. Saat/öğretmen değişince `plan_degisti_at` (yalnız yayında) ve seriden ayrılma; kapanış aynı farkla kayar.
4. **Kapanış:** verilmezse başlangıçta (seride `kapanisOnceDk`, varsayılan 0).
5. **Seri:** Çakışan sıra atlanır ve bildirilir; hepsi çakışırsa 409. Tarihler veritabanında `Europe/Istanbul` ile üretilir. Önizleme–yazma yarışında kilit altında yeniden hesaplanır.
6. **Gün/hafta:** `[00:00 TR, ertesi 00:00 TR)`, pazartesi başlangıçlı hafta; `baslangic_at` aralıkta olan dersler (örtüşen değil).
7. **İptal:** `iptal_kaynak='yonetim'`; tekrar çağrı değişiklik ve ikinci denetim yazmaz. G-02: gelecekte taslak/yayında dersi olan öğretmen pasifleşmez.

## QA P4 düzeltmeleri (2026-11-07, lider kararı)
- **P4-B1 kapandı:** `PUT /ogretmenler/:id` ile `sabitLink: null` yapılırken öğretmenin YAYINDA, gelecekte, `link_modu='ogretmen_sabit'` dersi varsa 400 `DOGRULAMA_HATASI {kural: BAGLANTI_YOK, dersSayisi, dersler[20]: {id, baslangicAt, kursAd}}` (kişisel veri yok). Sayım aynı işlemde profil kilidi altında (`kilitleVeOku`), ders yazımıyla yarış kapalı. Derse özel bağlantılı dersler etkilenmez; taslak dersler engellemez (yayında bağlantı yayınla/güncelle'de denetlenir). Depo: `ogretmenSabitOdayaBagliDersler`.
- **P4-B2 kapandı:** `yerelGunSemasi` (gun, hafta, seri `ilkGun`) yıl 2000-2100 ile sınırlı; dışı 400 `DOGRULAMA_HATASI`. `anSemasi` (baslangic, bitis, baslangicAt) değişmedi, QA taramasında 5xx yok.
- **P4-B3 kapandı:** `apps/web/vite.config.ts` `testTimeout: 15000`. Yine de zaman aşımı olursa paketi `--maxWorkers=1` ile tek başına koş.
- **P4-B4 AÇIK İŞ (kod yok):** branş kaldırılırken (`PUT /ogretmenler/:id/branslar`) yayındaki gelecek dersi olan öğretmen yetkinlik dışı kalabilir; şimdilik reddedilmez ve uyarı yok. Çakışma/yayın yolunda tetikleyici ve servis (`OGRETMEN_YETKIN_DEGIL`) yine korur. Öneri: Faz 1 sonuna dek yanıta `uyarilar: [{kural, dersSayisi}]` eklenmesi ya da B-1 gibi reddetme; kullanıcı arayüzü kararına bağlı.

## Açık işler
- **Kancalar (P5):** `DersOturumuDeposu.randevuSayisi` şimdilik 0. Bağlı korumalar (max indirimi, randevulu dersin saat/öğretmen değişimi, randevulu dersin iptali) sahte sayıyla testli; gerçek randevuyla `it.todo` tekrar edilecek. Randevulu saat değişimi ve iptal P5'e kadar bilerek kapalı (L-14 önizleme/`telafiyeAlinacak`, telafi satırı).
- Yok: "Yayından al" (yayinda→taslak), tamamlama, "yapamadım", seri toplu işlemleri, öğretmenin kendi kaydı [ÖNERİ], liste sayfalama.
- Oturum listesi randevu sayısını taşımaz (tablo yok). `akademi_dev`'e 0013 uygulanmadı (lider).
- `tests/guvenlik/13_matris` listesine 8 satır eklendi (QA sahip, bilsin). Web `hata.ts` yedinci kod metni bekliyor; `hata.test.ts` ve `11_sozlesme_urun` o zamana dek kırmızı.
