# QA Faz 1 P4: ders oturumu, seri, takvim, 0013
Tarih: 2026-11-07. Dal `faz-1-ders-randevu` (HEAD d2b6dd5, çalışma ağacı temiz; tek yeni dosya QA testi). Denetçi: qa-security-engineer.

## Karar: KAPI GEÇMEDİ (koşullu)
Kritik 0, Yüksek 1, Normal 3. Yüksek madde (P4-B1) karara bağlanıp kapanmadan P4 "bitti" yazılmaz. Güvenlik, yetki ve eşzamanlılık alanlarında açık bulgu yok.

## Test sonuçları (paketler tek tek, ardışık)
| Paket | Sonuç |
|---|---|
| `pnpm typecheck` | geçti (3 paket) |
| `packages/shared` vitest | 201 geçti |
| `apps/api` vitest (`--maxWorkers=1`) | 422 geçti, 1 todo (gerçek randevu, P5) |
| `apps/web` vitest | varsayılan paralel: **2 zaman aşımı** (`personel.test.tsx` ekleme testleri, 5 sn); `--maxWorkers=1`: 338/338 geçti |
| `pnpm db:test` (PGlite) | 48/48 |
| `tests/pg` (gerçek PG, 0013 dahil) | 84 test: 80 geçti, 0 kalan, 4 todo (önceden var) |
| `tests/guvenlik` mevcut dosyalar | 341 test: 329 geçti, 0 kalan, 12 todo. `11_sozlesme_urun` ve `hata.test` artık yeşil (yedinci kod metni eklenmiş) |
| **Yeni** `tests/guvenlik/13_ders_oturumu.test.mjs` | 24 test: 21 geçti, **2 kalan** (D5c, D7: aynı kök neden P4-B2), 1 todo (P4-B1, kırmızı: bulgu doğrulandı) |
`pnpm e2e` P4'te web ekranı olmadığından koşulmadı. Not: `pnpm test` ilk koşumda web zaman aşımıyla düştü, `apps/api` testleri bu yüzden hiç koşmadı (`-r` ilk hatada durur); API ayrı koşuldu.

## Bulgular
**Yüksek**
- **P4-B1 (sahip: backend/lider kararı). Sabit oda silinince yayındaki gelecek dersler bağlantısız kalır.** `PUT /ogretmenler/:id {sabitLink:null}` 200 döner; o öğretmenin YAYINDAKİ gelecek dersleri `baglantiVar=false` olur (kanıt: todo testi `P4-B1`). Oysa G-04/G-07: yayında bağlantı çözülmüş olmalı; `yayinla` ve `guncelle` bunu denetliyor, öğretmen servisi atlıyor. Öğrenci randevu almaya başlayınca "Derse gir" boş olur. Öneri: (a) gelecekte yayında dersi varsa `BAGLANTI_YOK` ile reddet (G-02 pasifleştirme kalıbı, dersler listelenir) ya da (b) yanıta etkilenen ders sayısı uyarısı. Aynı sınıf: branş kaldırınca (`PUT .../branslar`) yayındaki derslerin öğretmeni yetkin dışı kalır; 0013 raporunda "servis uyarısı" diye kabul edilmiş, uyarı henüz yok (Normal, P4-B4).

**Normal**
- **P4-B2 (backend). Uç tarihlerde 500 `SUNUCU_HATASI`.** `GET /ders-oturumlari?gun=0000-01-01`, `?gun=9999-12-31`, `?hafta=9999-12-31`, `POST /ders-serileri[/onizleme]` ile `ilkGun=9999-12-31` 500 verir (şema `0000` yılını kabul eder, PG reddeder; 9999'da ertesi gün `10000` JS biçimi PG'ye gider). Veri sızmaz, ancak 400 olmalı. Öneri: `yerelGunSemasi`/`ilkGun` için yıl aralığı (örn. 2000-2100). Testler: D5c, D7 (kırmızı).
- **P4-B3 (frontend/lider). `pnpm test` bu makinede tek koşuda kırmızı:** `personel.test.tsx` iki ekleme testi varsayılan paralellikte 5 sn zaman aşımı, tek işçiyle geçiyor. Öneri: `testTimeout` yükselt ya da `--maxWorkers=1` kapı komutuna yaz. "Bitti" kapısı 1. madde (tek commit, tek seferde yeşil) bunsuz sağlanamaz.
- **P4-B4 (backend, tasarım). Branş kaldırma bildirimi yok** (yukarıda). Düşük riskli: çakışma/yayın yolunda tetikleyici ve servis yine korur.

**Bilgi (bulgu değil)**
- Ayrıntı okuması her çağrıda bir `baglanti_goruntulendi` denetim satırı yazar (izinli rollerde). Tasarım gereği (karar 12/2); okuma sıklığı artarsa denetim tablosu şişer, Faz 1 sonunda ölçülmeli.
- 3000 karakterlik kimlik 404 yerine 414 döner (veri sızmaz; kabul).

## Doğrulananlar (kanıtlı)
1. **Yetki:** 6 yazma ucu x (Destek, Finans, öğretmen, öğrenci, veli) hep 403 `{YETKISIZ,{}}`, anonim 401; yan etki yok (satır, seri, sürüm, denetim aynı). Liste/ayrıntı öğretmen, öğrenci, veli 403. Rolü bitirilen Planlama açık oturumla yazamaz/okuyamaz. Rota matrisi (13_matris) yeşil.
2. **Bağlantı gizliliği:** değer yalnız ayrıntıda ve Süper/Yönetici/Planlama/Destek'te; Finans `baglanti:null`; liste, PUT/yayınla/iptal/seri yanıtları, hata gövdeleri (409 çakışma, 400 geçersiz bağlantı) değer taşımaz ve geçersiz değeri yankılamaz. Üretilen benzersiz değerler sunucu günlüğünde, `denetim_kaydi`nde ve `idempotency_kaydi`nde 0 kez bulundu (D7). Finans okuması denetim yazmaz, Destek okuması her seferinde tek satır yazar, değersiz.
3. **Eşzamanlılık (gerçek PG):** 10 dersin aynı saate paralel taşınması tam 1 başarı; 12 kesişen paralel oluşturma kesişme 0; 6 paralel aynı seri tam 1 başarı (6 ders); A<->B karşılıklı öğretmen takası 4 tur (ayrı ve aynı saat); seri/ders açma x pasifleştirme 8 tur, taşıma x hedefi pasifleştirme 6 tur: ikisi birden başaramadı, pasif öğretmende gelecek ders 0; 6 paralel yayınla/iptal tek denetim. 40P01/deadlock sunucu günlüğünde 0, çakışma kodu hep `OGRETMEN_CAKISMA`.
4. **İş kuralları:** 24 saat sınırı (23 sa 48 dk gerekçe ister, 25 sa 30 dk istemez, taslakta yok, öğretmen değişimi de kurala bağlı, boşluk-gerekçe 400); gün/hafta sınırı 00:00 TR, 1 ms hassasiyet, 42 gün (+1 ms 400); gün uzunluğu 2013-03-31 = 23 sa, 2013-10-27 = 25 sa (sınır donanımda değil veritabanında hesaplanıyor); seri 2 ve 16 hafta, 16 hafta boyunca 10:00 TR = 07:00Z, kapanış öncesi dakikası; 1/17/0/-1/2.5/"4" hafta 400; geçmiş seri hiçbir satır yazmaz; hepsi çakışırsa 409; iptal gerekçesi zorunlu, tekrar iptal ikinci denetim yazmaz, geri dönüş yok, iptal saati yeniden kullanılır; yetkinlik her yolda 409.
5. **Girdi:** 15 gövdede bilinmeyen/yasak alan 400; bozuk kimlik her `:id` ucunda bilinmeyen kimlikle bayt bayt aynı 404; SQL/HTML metin aynen saklanır, tablo bozulmaz, `application/json` + `nosniff`; 100 kB gerekçe, 600 karakter bağlantı, sahte konuk adresleri (`zoom.us.evil`, `evilzoom.us`, `@`, port, `\`, http) 400; bozuk/boş/dizi/null/1 MiB/`text/plain` gövde 4xx; yanıtlarda kısıt adı, DETAIL, iz yok.
6. **Performans (gerçek PG):** 1001 satırlık 42 günlük pencere 52-55 ms, `kesildi=true`, 1000 satır (574 kB); 500 derste hafta takvimi p95 18-21 ms (eşik 300). `EXPLAIN` (seqscan kapalı) başlangıç indeksini seçiyor. Not: 574 kB'lık tek yanıt mobil için ağır; sayfalama Faz 1.1.

## Bilinen ödünler: kapanış koşulları ve kapı kararı
- **`randevuSayisi` = 0 (P5):** P5 kapısında şunlar kanıt ister: kanca gerçek `randevu` sayımına bağlı; `MAX_RANDEVUDAN_AZ`, `RANDEVULU_DEGISIKLIK`, `RANDEVU_VAR_IPTAL` gerçek randevuyla (`it.todo` kalkar); iptal telafi satırı üretir (Y6, Y7); saat/öğretmen değişimi etkilenen öğrenci önizlemesi ve öğrenci çakışması (Y10); iptal x yeni randevu yarışı (Y6); RLS ve öğretmenin kendi dersi (sahiplik matrisi todo'su). P7: yoklama/tamamlama sonrası `tamamlandi` durumu. P4 uçları bu kancaya bağlıyken P5 öncesi canlıda randevu açılmamalı.
- **"Yayından al", tamamlama, "yapamadım", sayfalama:** Faz 1 kapısında **zorunlu**: "Yayından al" (01/4 durum makinesi satırı, randevu 0 koşulu: P5 ile), tamamlama (G-19) ve "yapamadım" (G-20) kendi paketlerinde. Sayfalama zorunlu değil (1000 satır sınırı + 42 gün ve `kesildi` işareti yeterli); web takvimi hafta/gün sorgusu kullandığı sürece.

## Değişen dosyalar
- Yeni: `tests/guvenlik/13_ders_oturumu.test.mjs` (24 test, D1-D7 + P4-B1 todo). Üretim koduna dokunulmadı.
- Yeni: bu rapor.

## Düzeltme sonrası doğrulama (sahibe iletildi)
P4-B1 kararı sonrası `P4-B1` todo'su `todo` olmaktan çıkarılıp yeşil; P4-B2 sonrası D5c ve D7 yeşil; P4-B3 sonrası `pnpm test` tek koşuda yeşil. Bunlar QA tarafından yeniden koşulup rapora işlenecek.
