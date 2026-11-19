# Faz 1 P7: randevu (al, iptal, istisna, listeler, kancalar)

Sahip: backend-developer. Tarih: 2026-11-19. Dal `faz-1-ders-randevu`. Dayanak: `faz1/01` G-10, G-12..G-15, G-23, G-07; `faz1/02` 4-6, 9; `raporlar/11_data_0014`; L-8, L-9, L-13, L-15, L-18, L-22, L-29, L-30; karar 04/18-31. Sözleşme tipleri `packages/shared/src/randevu.ts`. Web, RLS (0015), ödeme yok; migrasyon ve `yetki.ts` değişmedi.

## Uçlar
Yazma uçları `Idempotency-Key` ister (aynı anahtar ilk yanıtı tekrarlar, çift gönderim tek randevu/tek hak satırı). Gövde/sorgu `strict`: bilinmeyen alan 400. Yanıtlarda başka öğrencinin verisi, bağlantı değeri, kısıt adı yok.
| Uç | İzin | Gövde / sorgu | Yanıt |
|---|---|---|---|
| `GET /ders-bul` | `randevu.kendi.goruntule` | `baslangic?`, `bitis?` (ISO, varsayılan şimdi+14 gün, en çok 42), `kursId?` | `{dersler[{oturumId, kursAd, ogretmenAd, baslangicAt, bitisAt, tur, min, max, kalanYer, benimRandevum, cakisiyor, hak{bitisAt,telafi}\|null, iptalSonuAt}], kesildi, sunucuSaati}` |
| `GET /randevularim` | `randevu.kendi.goruntule` | `kapsam=yaklasan\|gecmis` | `{randevular[], sunucuSaati}`: `durum, katilim, iptalSonuAt, iptalEdilebilir, telafi{durum,bitisAt}\|null` |
| `POST /randevularim` | `randevu.kendi.olustur` | `{oturumId}` (öğrenci/paket kimliği yok) | 201 `{randevu}` |
| `POST /randevularim/:id/iptal` | `randevu.kendi.iptal` | `{}` | `{randevu}` (G-14, "Hakkımı geri ver") |
| `GET /randevular` | `randevu.goruntule` | `oturumId` ve/veya `ogrenciId`; `kapsam?` | `{randevular[], sunucuSaati}` + `ogrenciId, ogrenciAd, yasSinifi` |
| `POST /randevular` | `randevu.duzenle` | `{oturumId, ogrenciId}` (G-13, 13 yaş altı dahil) | 201 `{randevu}` |
| `POST /randevular/:id/iptal` | `randevu.duzenle` | `{gerekce?}` | `{randevu}` (süre içi, personel adına) |
| `POST /randevular/:id/istisna` | `randevu.istisna` + yeniden doğrulama | `{gerekce}` zorunlu | `{randevu}` (G-15, karar 04/21) |
| `POST /ders-oturumlari/:id/yayindan-al` | `takvim.duzenle` | `{surum}` | `{oturum}` (G-07; randevu 0, başlamamış; tekrar çağrı değişmez) |
| `POST /ders-oturumlari/:id/iptal` (değişti) | `takvim.duzenle` | `{gerekce}` | `{oturum, telafiSayisi}`; her randevu telafiye alınır. Anahtar zorunlu değil: durum korumalı, ikinci çağrı telafi yazmaz |
`oturum.randevuSayisi` (yer tutan: onaylandı, tamamlandı, katılmadı, onay bekliyor) tüm oturum yanıtlarında; `DersOturumuDeposu.randevuSayisi` gerçek sayım. Kurallar: ders yayında ve kapanış geçmedi, yer var, hak var, çakışma yok, hesap aktif; öğrenci yalnız kendi adına, **13 yaş altı kendi adına her uçta 403 YETKISIZ** (veli hesabı Faz 3, yönetim adına işlem); taslak ders öğrenciye 404.

## Hata kodları (L-22; yeni kod yok, web metin tablosu etkilenmez)
`KONTENJAN_DOLU {}`, `HAK_YOK {}`, `OGRENCI_CAKISMA {dersAd, baslangicAt, bitisAt}` (yalnız öğrencinin kendi dersi), `IPTAL_SURESI_GECTI {saat}`, `CAKISMA {kural: ZATEN_RANDEVU}` (409), `DOGRULAMA_HATASI {kural}`: `RANDEVU_KAPALI`, `OGRENCI_PASIF`, `RANDEVU_DURUMU_UYGUN_DEGIL`, `RANDEVU_VAR` (yayından al, +`mevcut`), `MAX_RANDEVUDAN_AZ`, `RANDEVULU_DEGISIKLIK`, `OTURUM_BASLAMIS`; `YETKISIZ {kural: KENDI_KAYDI}` (istisna kendi/veli kaydına); yabancı ya da olmayan randevu bayt bayt aynı 404. `RANDEVU_VAR_IPTAL` artık üretilmez (ders iptali telafiye alır). `pg-hata.ts`: `randevu_oturum_kapali`, `oturum_max_alti`, `oturum_yoklama_eksik` eşlendi; 23P01 `DETAIL` yanıta/günlüğe geçmez.

## Hak ve finans etkisi (data-architect ve QA gözden geçirmesi gerekir)
Para satırı, tutar, iade formülü, hak defteri SQL'i ve bakiye tetikleyicisi **değişmedi**; yalnız mevcut `hakHarca` ve `satirEkle` çağrılır.
| Olay | Defter | Not |
|---|---|---|
| Randevu al | `kullanildi` -1 (`hakHarca`, aynı işlemde) | Hak: uyan paketler (branş+tür, ders başlangıcı < paket bitişi, bakiye ≥ 1) içinde bitişi en yakın, eşitlikte `id`; paketler `id` sırasıyla `FOR UPDATE`. `iptal_sonu_at = başlangıç - ayar` randevu anında yazılır |
| Süre içi iptal (öğrenci/personel) | `iade` +1, özgün paket, `neden=ogrenci_iptali`, olay kaynak `ogrenci` | Bitiş korunur, para iadesi yok; zaten iptalse ikinci iade yok |
| İstisna (Süper/Yönetici) | `iade` +1, `neden=istisna`, olay kaynak `istisna` + gerekçe | Onaylandı ya da Katılmadı randevusu; denetimde gerekçe |
| Ders iptali (yönetim) | `telafi` +1, **yeni 0 TL telafi paketi** (`kaynak_randevu_id`, bitiş = şimdi + `telafi.gecerlilik_gun`), olay kaynak `akademi` | Randevu `telafi_bekliyor` (son durum, L-7); telafi durumu paketten türer: bekliyor/kullanıldı/süresi doldu; iade tabanına girmez, para iadesi yok (karar 04/29 [DOĞRULA]) |
Kilit sırası: öğrenci profili → oturum (yeni randevu) / randevu (iptal) → paket → defter; ders iptali oturum → randevular (`id`) → yeni paketler, profil almaz (L-8). `aktorIslemi`: 3 deneme, `lock_timeout` 3 sn. Zamanlar `clock_timestamp()`, gün sınırları `Europe/Istanbul`.

## Testler
`apps/api/test/randevu-pg.test.ts` (23, gerçek PG): 100 paralel son yer tek kazanan, aynı öğrenci çift randevu, çift/paralel iptal, iptal+yeniden randevu zinciri, `iptal_sonu` sınırı, İstanbul saati, 13 yaş altı, istisna, telafi, ders iptali ile eşzamanlı randevu, kancalar. `13_matris` rota listesi 9 uç eklendi.

## Açık işler
- Plan itirazı (G-07 saat/öğretmen değişimi sonrası telafi, `iptal_sonu` yeniden hesabı, `telafiyeAlinacak`, L-14), randevulu dersin saat/öğretmen değişimi hâlâ kapalı (`RANDEVULU_DEGISIKLIK`).
- G-11 iptal önizlemesi (etkilenen/telafi sayısı) ayrı uç yok; `randevuSayisi` ve yanıttaki `telafiSayisi` var.
- Yoklama, tamamlama (G-19), "yapamadım" (G-20), öğrenciye bağlantı (G-16, `baglantiAcilisAt`, L-32 okuma izi), "Arandı" izi (L-31), iş listesi (G-22), aylık istisna sayısı (L-35) yok.
- Hata metinleri web `hata.ts`'e `ZATEN_RANDEVU`, `RANDEVU_KAPALI`, `OGRENCI_PASIF`, `RANDEVU_DURUMU_UYGUN_DEGIL`, `RANDEVU_VAR`, `KENDI_KAYDI` kuralları için eklenmeli (UI/UX).
- `tests/guvenlik/13_matris` "sahiplik ekseni" todo'su QA'da; `hakHarca` içindeki `Date.now()` ve "kullanildi var" kontrolü (rapor 11 uyarısı) bu akışta zararsız (her randevu yeni satır), yeniden harcama Faz 2'de açılırken düzeltilmeli.
- RR altında kontenjan 40001 ve QA kilit listesi: uygulama READ COMMITTED; QA koşturmalı.
