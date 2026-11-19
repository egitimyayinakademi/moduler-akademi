# QA Faz 1 P9a + P9b kapısı (yoklama, tamamlama, yapamadım, düzeltme, iş listesi, plan itirazı)
Tarih: 2026-11-19. QA/güvenlik. Kapsam: `servis/{ogretmen-ders,is-listesi,telafi,randevu,ders-oturumu}`, ilgili depo/rota, `shared/{ogretmen-ders,duzeltme}`, karar 14 ve 15. Üretim koduna dokunulmadı.

## Sonuç
- **Finans etkisi: ONAYLANDI (koşullu).** Defter SQL'i, tetikleyiciler, formül değişmedi; yeni hak üretimi yalnız `randevulariTelafiyeAl` yolunda. Koşul: aşağıdaki Y1 (öğretmenin ders sonrası "yapamadım" ile hak üretimi, karar 22'nin kapatıcı önlemi eksik) Faz 1 kapısına kadar kapanır ya da kullanıcı riski yazılı kabul eder.
- **Kapı P9a + P9b: GEÇTİ** (Kritik 0, Yüksek 2 [Faz 1 kapısı, P9'u durdurmaz], Normal 5).

## Finans/hak kanıtları (gerçek PG, `apps/api/test/qa-p9-pg.test.ts` A1-A3, C1-C5)
- **Ders iptali (refactor sonrası):** 3 öğrenci, 4 paralel iptal: yanıtlar `[3,0,0,0]`, her öğrenciye tam bir `telafi`, `iade` satırı yok, paketler 0 TL/1 ders/`kaynak_randevu_id` dolu, bitiş = şimdi + `telafi.gecerlilik_gun`; öğrenci toplam hakkı +3 (para iadesi yok); sonradan çağrı değişiklik yazmıyor. Davranış önceki sürümle aynı.
- **Yapamadım / plan itirazı:** her biri `telafi` +1, iade yok, toplam hak +N; iade tabanına girmeyen 0 TL telafi paketi. Plan çakışması telafisi `ders-oturumu` testlerinde ve C1'de tutarlı.
- **Yoklama/düzeltme:** tamamlama + dört ardışık düzeltme (katılmadı/geç/katıldı/katılmadı): öğrenci başına defter satır sayısı ve toplamı birebir aynı. Hak satırı yazılmıyor. Yoklama sürümleri 1..n kesintisiz.
- **`akademi_app` kilitleri (0015):** `duzeltme/fark/acilis/aktarim_giris`, randevusuz `telafi`, rastgele `verildi` INSERT reddedildi; hak defteri UPDATE/DELETE 42501; `ders.yoklama` UPDATE/DELETE reddedildi. Delinmedi.
- **Yarışlar (3-6 tur, 40P01 ve 5xx yok):** saat değişimi x 4 yeni randevu x öğrenci iptali (randevu `zaman_araligi` ders ile her zaman tutarlı, randevu başına en çok bir pozitif satır); yapamadım x yönetim iptali x 4 öğrenci iptali (iade XOR telafi, toplam 4, hak +4); yapamadım x saat değişimi x önizleme; itiraz x iptal x yapamadım; tamamla x yoklama-duzelt x yönetim tamamla (tek sürüm zinciri, defter aynı).

## Yetki/sızıntı (B1-B6)
- 12 yeni uç x 8 rol (+ anonim): izni olmayan her zaman 403, izni olan hiç 403/5xx değil, anonim 401. Beklenen kümeler `shared` matrisinden (bağımsız).
- Öğretmen yanıtları (başarı ve hata gövdeleri dahil): bağlantı, telefon, e-posta, doğum, veli, paket, ödeme, öğrenci/kullanıcı kimliği, kısıt adı/DETAIL yok. Yabancı ders, olmayan ders ile bayt bayt aynı 404 (okuma, tamamla, yapamadım, önizleme).
- Etkilenenler: Finans/öğretmen/veli/öğrenci telefon görmez (anahtar yok), Destek görür (+90...), denetim kaydında telefon değeri yok, `etkilenenler_goruntulendi` var. İş listesi kalemlerinde öğrenci verisi yok.
- Idempotency-Key: 5 yeni yazma ucunda anahtarsız 400; A öğretmeninin anahtarı B'nin isteğinde A'nın yanıtını sızdırmıyor, çalıntı anahtarla yabancı derse 200 dönmüyor.
- Girdi bozma (kötü tarih/hafta/kimlik, 5000 elemanlı dizi, `__proto__`, ek alan, kötü durum): 5xx yok, yanıtlarda `violates/DETAIL` yok.

## Bulgular
**Kritik: yok.**
**Yüksek (Faz 1 kapısı, P9'u durdurmaz)**
- **Y1 (finans, sahip: lider + backend).** Öğretmen dersi BİTİRDİKTEN sonra, yoklama girmeden, yoklama penceresi (24 sa) içinde "yapamadım" diyebiliyor: 3 öğrencilik, 2 saat önce biten derste 200, `telafiSayisi 3`, hak toplamı 9 -> 12 (E2). Geri alma yok, onay yok. Karar 22'nin "öğretmen başına 30 günlük sayı iş listesinde" önlemi kodda YOK (iş listesinde yalnız ders başına `yapamadi` kalemi, 14 gün). Öneri: (a) ders başladıktan sonra "yapamadım" yönetim onayı ister ya da yalnız başlamadan önce serbest; (b) öğretmen başına 30 gün sayacı iş listesine; (c) Faz 2 hak düzeltmesi gelmeden bu iki kontrolden en az biri. Test: `qa-p9-pg` E2 (şimdilik kanıt, kabul edilince `expect(...).toBe(400)` yapılır).
- **Y2 (yetki, sahip: backend).** PASİF öğretmen profili hâlâ okuyor ve "yapamadım" ile hak üretebiliyor (200, randevu telafiye, E1). Öğretmen ayrıldığında/askıya alındığında yazma uçları kapanmalı. Öneri: `ogretmenKimligi` yazma yollarında `durum = 'aktif'` ister (okuma kararı ayrı). Test: E1.
**Normal**
- N1 İş listesi "yoklaması eksik": öğrencisiz, bitmiş, `yayinda` her ders sınırsız süre kalemde kalıyor (`sayi=0`, 40 gün önceki ders listede). Sıralama en eski önce + tür başına 100 sınır: gerçek veride yeni (eylem gerektiren) kalemler `kesildi` ile gizlenebilir. Öneri: yalnız `sayi > 0` ya da öğrencisiz dersi bitişte otomatik kapat; son N gün sınırı ya da yeni-önce sıra (D1, D3).
- N2 Yönetim yoklaması/düzeltmesinde "kendi kaydı/velisi" kontrolü yok: personel kendi öğrenci kaydının bulunduğu dersi tamamlayabildi (HTTP 200, B5). Finans etkisi yok (hak satırı yazılmaz); ama karar 21 ile tutarsız ve denetim zayıf. Öneri: `ogrenciyleIliskili` kontrolü (403, `kendiKaydi`) ya da denetimde işaret. Risk düşük, kapıyı bloke etmez.
- N3 Telafi `neden` her zaman `ders_iptali` (plan itirazı/yapamadım dahil); ayrım yalnız `iptal_olayi.kaynak`. Faz 2 iade önizlemesi kaynak olarak olayı okumalı (not, backend notuyla aynı).
- N4 Yapamadım önizlemesi ve etkilenenler, yönetim iptali dışı plan itirazı telafisini (`plan_itirazi`) listelemiyor (yalnız `akademi`, `ogretmen_yapamadi`): itiraz eden öğrenci arama listesinde görünmez. Bilinçli ise belgelensin.
- N5 Karar 14/15 açık maddeleri doğrulandı, kapı için sorun değil: süresi geçen ders yönetim girişine kadar `yayinda` kalır ve iş listesinde `sureGecti=true` ile durur (tutarlı; öğretmen yazamaz, "Tamamlandı" sayılmaz, D2); `OGRENCI_CAKISMA` 409 (5xx değil); web hata metinleri eksik (UI/UX).

## İş kuralları (D)
Yoklama penceresi sınırları (başlamadan önce reddedilir, bitiş + 24 sa içinde açık, sonrası `YOKLAMA_SURESI_GECTI`, yapamadım da kapanır), eksik yoklama `KATILIM_EKSIK` ve yazı yok, `PLAN_ONIZLEME_ESKI`, saat değişimi `iptal_sonu` kayması, 24 saat gerekçe kuralı, ders başlayınca itiraz `OTURUM_BASLAMIS`, min altı eşiği (23 sa var / 25 sa yok), yoklama eksik `sureGecti` sınırı (24 sa 1 dk true / 23 sa false): doğrulandı. Mevcut `yoklama-pg` (15) ve `duzeltme-is-listesi-pg` (17) testleri de geçiyor.

## Test sonuçları (tek tek, ardışık; iki paket aynı anda koşmadı)
- `pnpm typecheck` geçti.
- `shared` 201/201. `apps/api` (`--maxWorkers=1`) 502/502 (yeni 20 dahil). `apps/web` 339/339. (İlk web koşusu 4 dk sürdü; çalışırken ikinci kopya yanlışlıkla başlatıldı ve sonlandırıldı, sonuç ilk koşudan.)
- `pnpm db:test` 52/52.
- `tests/pg` 122 test: 120 geçti, 0 kaldı, 2 todo (e-posta NFC/NFD, bilinen).
- `tests/guvenlik`: 365 test: 353 geçti, 0 kaldı, 12 todo (bilinen), 22 dk (ilk koşu 590 sn sınırıma takıldı, sınırsız yeniden koşuldu). Yeni `qa-p9-pg` sonrası `pnpm typecheck` yeniden geçti.
- Dalgalı testler (personel-pg, randevu-qa-pg performans) bu koşuda tek işçide yeşil.

## Değişen dosyalar (yalnız test)
`apps/api/test/qa-p9-pg.test.ts` (yeni, 20 test: A1-A3, B1-B6, C1-C5, D1-D4, E1-E2). Testler kanıt değerlerini `QA_CIKTI` ortam değişkeniyle verilen dosyaya yazar (yoksa sistem geçici klasöründe `qa9-cikti.txt`).

## Sahiplere
backend: Y1, Y2, N1, N2 (testler hazır; düzeltmeden sonra E1/E2 beklentisi 4xx'e çevrilip yeniden koşulur). Lider: Y1 için karar (önlem a/b ya da yazılı risk kabulü). UI/UX: yeni hata metinleri.
