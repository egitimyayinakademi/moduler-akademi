# Faz 2 dilim 4: para iadesi ve hak düzeltme (tasarım)

Durum: dilim 4 kodlanmadan önceki teknik tasarım. Onaylı kararlar: PLAN 3 ve 4 madde 9, `kararlar/04` madde 4, 7, 15, 21, 22, 29; `01_gereksinim_tasarim.md` G7, G8; kapı P3, P7-P11, P15, Y16-Y17. Formül: `packages/shared/src/iade.ts` (sürüm 1, kümülatif tabanlı, yuvarlama farkı son iadeye).
Bu belge para ve hak yazar: **iki kişi onayı DB'de de zorlanır**, uygulama rolü iade/düzeltme satırı yazamaz.

## 1. Akış
**Para iadesi (paket bazlı):** öğrenci (Paketlerim) ya da personel iade **talep eder** → sistem önizleme hesaplar (net ödenen ÷ ders sayısı × kullanılmayan; telafi ve açılış hakları tabana girmez; karar 21 istisna işaretli hakları ve veren kişiyi gösterir) → **ikinci kişi onaylar** (talep eden ≠ onaylayan; Süper, Yönetici, Finans) → Finans parayı bankadan elle gönderir ve **"iade yapıldı" + banka referansı** girer → tek işlemde `para_iade` defter satırı (kullanılmayan ders sayısı kadar hak düşer, `tutar_kurus` dolu) ve ödeme durumu Kısmi iade / Tam iade.
Önizleme talep anında dondurulur (`hesap_json`, formül sürümü); onay ve tamamlama anında bakiye/iade tabanı **yeniden hesaplanır**; sapma varsa onay reddedilir ("kayıt az önce değişti", `CAKISMA`).
**Hak düzeltme:** yalnız adet, para etkisi yok, gerekçe zorunlu, talep eden ≠ onaylayan (Süper, Yönetici). Onayda `duzeltme` satırı (+/−) yazılır; bakiye negatife düşemez (defter tetikleyicisi).
İptal: bekleyen talep, talep eden ya da yetkili tarafından iptal edilir (satır yazılmaz).
Öğrencinin kendi talebi (Paketlerim): talep açar, onaylayamaz. Veli talebi Faz 3.

## 2. Veri modeli (migrasyon 0024)
- `paket.iade_talebi` (id, ogrenci_paketi_id, odeme_id, ogrenci_id, talep_eden_id, talep_kaynak `ogrenci|personel`, istenen_ders, hesap_json, formul_surumu, durum `bekliyor|onaylandi|tamamlandi|reddedildi|iptal`, onaylayan_id, onay_at, banka_referansi, tamamlayan_id, tamamlanma_at, gerekce, olusma_at). CHECK: `onaylayan_id <> talep_eden_id`; durum ile alanlar tutarlı. Aynı pakette tek açık talep (kısmi UNIQUE).
- `paket.hak_duzeltme_talebi` (id, ogrenci_paketi_id, ogrenci_id, talep_eden_id, adet ≠ 0, gerekce, durum, onaylayan_id, onay_at). Aynı CHECK.
- `paket.hak_defteri.tur` kümesine **`para_iade`** (adet < 0, `tutar_kurus` zorunlu pozitif; CHECK + yön kuralı). `odeme.durum` geçişleri (basarili → iade_bekliyor → kismi_iade/tam_iade) 0021'de hazır.
- RLS: talepler okuma finans.goruntule + öğrenci kendisi; yazma yalnız DEFINER yol (uygulama rolü INSERT/UPDATE yok, talep açma dahil: talep ekleme de işlevle, yetki ve sahiplik içeride).
- DEFINER işlevler (hepsi sabit `search_path`, PUBLIC'e kapalı, aktör `app.aktor_id`): `paket.iade_talep_et`, `paket.iade_onayla`, `paket.iade_tamamla`, `paket.hak_duzeltme_talep_et`, `paket.hak_duzeltme_onayla`. **Beş yeni DEFINER** (kümenin toplamı artar; her biri tek işi yapar, yetkiyi içeride doğrular). Tür kilidi `para_iade` ve `duzeltme` için uygulama rolüne kapalı kalır.

## 3. Uçlar
`POST /paketlerim/:id/iade-talebi` (öğrenci, `iade.talep` yok → yeni izin `iade.kendi.talep`), `GET /paketlerim` (kalan hak + iade önizlemesi, dilim 5 ile genişler), `POST /iadeler` (personel talep, `iade.talep`), `POST /iadeler/:id/onayla`, `/reddet`, `/iptal`, `POST /iadeler/:id/tamamla` (banka referansı, `finans.duzenle`), `GET /iadeler`; `POST /hak-duzeltmeleri` (`hak.duzelt`), `/:id/onayla` (`hak.duzelt.onayla`), `/reddet`, `/iptal`, `GET`. Onay, ret, tamamlama yeniden doğrulama ister (PLAN 3).

## 4. Etki analizi
| Konu | Etki | Önlem |
|---|---|---|
| Defter | yeni tür `para_iade`, `duzeltme` yazılır | yalnız DEFINER; yön CHECK; bakiye tetikleyicisi |
| Ödeme durumu | basarili → iade_bekliyor → kismi/tam_iade | 0021 geçiş tetikleyicisi; uygulama rolü yalnız açık durumlar |
| Toplam iade | ödenen net tutarı aşamaz | `iadeHesapla` kümülatif + DB CHECK (paket başına `para_iade` toplamı ≤ net ödenen: tetikleyici) |
| Eşzamanlılık | aynı pakette iki iade, iade ile randevu | paket satırı kilidi (`FOR UPDATE`), kalan hak kilit altında yeniden hesaplanır (Y16, Y17) |
| Yer tutma / randevu | iade, harcanmış hakkı geri vermez | kullanılmayan = bakiye − telafi/açılış; açık yer tutma hak harcamadığı için etkilenmez |
| Denetim | tutar-kişi eşleşmesi | denetime tutar yazılmaz; talep/onay kimlikleri ve durum yazılır |

## 4b. Karar gerektirmeyen seçimler
Süre sonu (`sure_sonu`) paketlerine iade: **yok** (hak yandı; hukuk görüşü gelene kadar, [DOĞRULA]). Kısmi iade (istenen ders sayısı < kullanılmayan): **var** (formül destekliyor). Telafi paketleri (0 TL) iade edilemez.

## 5. Testler (kapı P3, P7-P11, P15, Y16, Y17)
P7 özellik tabanlı (1000 rastgele paket, toplam = ödenen); P8 iki kişi hem serviste hem DB'de (NFC/büyük harf/boşluk); P9 önizleme istisna işareti; P10 tamamlama → `para_iade` + ödeme durumu + bakiye; P11 telafi/açılış tabana girmez; P15 düzeltme ters satır, defter değişmez; Y16 iki talep paralel onay; Y17 iade ile eşzamanlı randevu; DEFINER özellikleri, RLS (öğrenci başkasının talebini görmez), tür kilidi (uygulama `para_iade`/`duzeltme` yazamaz), gizlilik taraması.
