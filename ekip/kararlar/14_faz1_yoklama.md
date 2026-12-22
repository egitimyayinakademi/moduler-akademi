# Faz 1 P9a: öğretmen okuma, yoklama + tamamlama, "yapamadım"

Sahip: backend-developer. Tarih: 2026-11-19. Dayanak: `faz1/01` G-17..G-20, `faz1/02` 8-9, L-13, L-22, L-28, K-8, karar 13. Sözleşme tipleri `packages/shared/src/ogretmen-ders.ts`. Migrasyon, `yetki.ts`, hak defteri SQL'i değişmedi; web, RLS, G-21/G-22/G-11 yok.

## Uçlar
Yazma uçları `Idempotency-Key` ister; gövde `strict`. Sahiplik serviste: olmayan, başkasının ve taslak ders aynı 404 (bayt bayt). Yanıtta bağlantı, telefon, e-posta, doğum tarihi, veli, paket, ödeme, öğrenci kimliği, kısıt adı yok.
| Uç | İzin | Gövde / sorgu | Yanıt |
|---|---|---|---|
| `GET /ogretmen/dersler` | `oturum.kendi.goruntule` | `gun` ya da `hafta` (İstanbul yerel günü); yoksa bugün | `{dersler[{id,kursAd,baslangicAt,bitisAt,sureDk,tur,durum,kayitSayisi,yoklamaEksik,yoklamaBitisAt,eylemler{yoklamaGirilebilir,yapamadim,derseGir},iptalKaynak}],baslangicAt,bitisAt,sunucuSaati}` (taslak yok) |
| `GET /ogretmen/dersler/:id` | aynı | | `{ders, kayitlar[{randevuId,ogrenciAd,yasSinifi,durum,yoklama{durum,surum}\|null}], sunucuSaati}` |
| `POST /ogretmen/dersler/:id/tamamla` | `yoklama.kendi.gir` | `{yoklama:[{randevuId,durum: katildi\|gec_katildi\|katilmadi}]}` | `{ders, kayitlar}` |
| `POST /ders-oturumlari/:id/tamamla` | `yoklama.duzenle` (Süper, Yönetici, Planlama) | aynı | aynı; her ders (taslak hariç), pencere aynı |
| `GET /ogretmen/dersler/:id/yapamadim-onizleme` | `oturum.kendi.yapamadi` | | `{etkilenenOgrenciSayisi}` (yan etkisiz, aynı kurallar) |
| `POST /ogretmen/dersler/:id/yapamadim` | `oturum.kendi.yapamadi` | `{gerekce}` zorunlu | `{ders, telafiSayisi}` |

G-18 ve G-19 tek istek (L-13, L-36: `01` G-18 eski): cihazda taslak, ayrı "yoklama kaydet" ucu YOK; `yoklama` sürüm 1 yalnız tamamlamada yazılır, sürüm > 1 yalnız düzeltmede (G-21). Bu yüzden yoklama sürümü iyimser kilit olarak kullanılmadı; yarışı oturum kilidi çözer. Eylemler ve pencere sunucudan (L-18).

## Kurallar ve hata kodları (yeni kod yok)
- Pencere: başlangıç <= şimdi <= bitiş + `katilim.girme_sure_saat` (anlık ayar, `clock_timestamp()`). Önce: `DOGRULAMA_HATASI {kural: DERS_BASLAMADI}`; sonra: `{kural: YOKLAMA_SURESI_GECTI, saat}`. Yapamadım: dersten önce ya da pencerede.
- Yalnız `yayinda` tamamlanır; iptal/taslak `OTURUM_DURUMU_UYGUN_DEGIL`. Tamamlanmış derse tekrar tamamla: 200, değişiklik yok (kayıtlı durum döner). Yapamadım tamamlanmış derste 400 (L-28); kendi iptal ettiyse 200 ve `telafiSayisi 0`; yönetim iptaliyse 400.
- Her aktif randevu için tam bir satır; eksikse `KATILIM_EKSIK {eksik: [ad]}`, hiçbir şey yazılmaz. İstekteki randevu bu dersin aktif randevusu değilse (yabancı, iptal, olmayan) aynı `DOGRULAMA_HATASI {kural: RANDEVU_LISTEDE_YOK}`. Tekrarlı randevu, ek alan, kötü durum 400. Öğrencisiz ders tamamlanır.
- Kilit sırası: oturum -> randevular (`id`) -> (yapamadım) yeni telafi paketleri; öğrenci profili alınmaz (L-8). Tamamla / yapamadım / yönetim iptali aynı oturum kilidinde sıralanır; ikincisi güncel durumu görür, 5xx ve çift telafi yok.
- K-8 iş listesi işareti: ders `iptal_kaynak = 'ogretmen'`, randevular `telafi_bekliyor`, olay `ogretmen_yapamadi` (katılım görünümü "ogretmen_yapamadi"); ayrı kolon yok. Gerekçe serbest metin: arayüz "kişi bilgisi yazmayın" demeli.

## Hak / finans etkisi (data-architect ve QA gözden geçirmesi gerekir)
Defter SQL'i, tetikleyiciler, bakiye, tutar, iade formülü DEĞİŞMEDİ; yalnız mevcut `satirEkle` çağrılır.
| Olay | Defter | Not |
|---|---|---|
| Yoklama / tamamlama | YOK | Hak randevuda düşmüştür. Randevu `tamamlandi` (katıldı, geç) ya da `katilmadi`; hak geri verilmez. `ders.yoklama` yalnız ekleme |
| Yapamadım | `telafi` +1 / randevu, yeni 0 TL telafi paketi, bitiş = şimdi + `telafi.gecerlilik_gun`, olay kaynak `ogretmen_yapamadi` | Randevu `telafi_bekliyor`; özgün paket bakiyesi değişmez; para iadesi yok; iade tabanına girmez |
Refactor: ders iptalindeki telafi döngüsü `servis/telafi.ts` `randevulariTelafiyeAl` içine taşındı (çağrı ve sıra aynı: olay, durum, paket, satır); yönetim iptali ile yapamadım tek yolu paylaşır. DB `iptal_olayi_randevu_uq` ve `ogrenci_paketi_kaynak_randevu_uq` çift telafiyi ikinci kapıda kapatır.

## Testler
`apps/api/test/yoklama-pg.test.ts` (15, gerçek PG, kendi branş/kurs/öğretmen verisi): program/ayrıntı ve sızıntı, 13 yaş altı ad + yaş sınıfı, 404 eşitliği, üç durum + defter değişmezliği + denetim, eksik yoklama, öğrencisiz, çift tamamlama, pencere sınırları, yönetim tamamlaması, yapamadım (telafi, katılım, tekrar, pencere), paralel yarışlar. `13_matris` rota listesine 6 uç eklendi.

## Açık işler
- G-21 (süresi geçen yönetim yoklaması, düzeltme zinciri, kontrollü DEFINER yol), G-22 iş listesi ucu, G-11 önizleme, plan itirazı: P9b.
- Yönetim tamamlamasında "kendi kaydı/velisi" kontrolü (karar 21 benzeri) yok; QA değerlendirsin.
- Öğretmen pasif/profil durumu okumada engel değil. Web hata metinleri `DERS_BASLAMADI`, `YOKLAMA_SURESI_GECTI`, `RANDEVU_LISTEDE_YOK` kuralları için eklenmeli (UI/UX).
- Randevu istisnası ile eşzamanlı tamamlama (profil -> randevu ile oturum -> randevu sırası) teorik kilit çevrimi: 40P01'de servis 3 kez dener; QA yarış listesine.
