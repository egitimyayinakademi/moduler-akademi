# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-20 (P6-3 bitti). Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

## Nerede ne var
| Konu | Dosya |
|---|---|
| Güncel plan (v5) | `PLAN.md` · mobil: `MOBIL_PLAN.md` |
| Kullanıcı onayları (madde 1-32) | `ekip/kararlar/04_kullanici_onaylari.md` |
| Faz 1 tasarım (gereksinim, veri modeli, ekranlar) | `ekip/faz1/01..03` |
| P6 öğrenci/veli kaydı tasarımı + uygulama notları (bölüm 11) | `ekip/faz1/04_p6_ogrenci_veli_kaydi.md` |
| Faz 1 lider kararları (L-1..L-24) | `ekip/kararlar/10_faz1_lider_kararlari.md` |
| Faz 1 çekirdek uç listesi | `ekip/kararlar/11_faz1_cekirdek.md` |
| Faz 1 "bitti" kapısı | `ekip/tartisma/faz1_qa-security-engineer.md` |
| Faz 0 QA sonucu | `ekip/raporlar/07_qa_faz0_son.md` (öncekiler 05, 06) |
| Yetki anahtarları, oturum, davet, ayar kararları | `ekip/kararlar/05..09` |
| Güncel arayüz prototipi | `tasarim/prototip-v3/` |
| Eski raporlar ve eski protokol | `arsiv/ekip/` |

## Durum
- Faz 0 bitti, QA onaylı. Ekip/ajan düzeni kaldırıldı (19 Kas 2026); tek oturum, kurallar CLAUDE.md "Çalışma biçimi".
- Faz 1 (ders ve randevu) kodlanıyor, dal `faz-1-ders-randevu`. Bitenler ve QA kapısı geçenler: P1-P4, P5 (0014+0015), P7, P9a+P9b (yoklama, tamamlama, yapamadım, plan itirazı, düzeltme, iş listesi; rapor 14). Karar 12-15.
- P9 QA bulguları kapatıldı (commit bekliyor): Y1 karar = ders başladıktan sonra "yapamadım" yalnız yönetim (kural `DERS_BASLADI_YONETIM_GEREKLI`), Y2 pasif öğretmen yazamaz, N1-N5 kapandı. Öğretmen başına 30 günlük yapamadım sayacı yapılmadı (gerekirse ayrı iş).
- **P6 (öğrenci/veli kaydı) durumu (dal `claude/p6-student-parent-registration-8786df`):** P6-1 ön koşullar (0016 B-46/B-49/kod_kanali/kod_telefon, 0017 KVKK), P6-2 (G-24..G-26 uçları), P6-3 (K-2 kod hedefi, K-P6-1 hedef değişimi, G-27 iletişim/davet, L-12 doğum tarihi, iş kalemleri, veli arama sınırı 0018, B-48) BİTTİ ve commit edildi (88c473a, ab44a81, cace685). Sırada: P6-4 web ekranları (Öğrenciler, Veliler, kayıt formu, İş listesi öğrenci kalemleri), P6-5 mobil (ayrı tasarım), P6-6 bağımsız gözden geçirme + rapor. Sonra P10 (RLS migrasyonu artık 0019), P11. Yoklama düzeltmesi hak satırı yazacaksa kontrollü DEFINER yol (Faz 2). Bilinen dalgalı testler: oturum-pg/personel-pg 5 sn zaman aşımı, randevu-qa-pg performans eşiği, yonetim-pg idempotency HTTP yarışı (yükte; tek tek yeşil). `tests/guvenlik/11_*` (tarayıcı tabanlı) tam paketle koşunca takılabiliyor; dosya dosya koş (her dosya 1-6 dk; 03_sinirlar ~7 dk, süreyi 400 sn ver). 12_sms ve 12_davet P6-3 sonrası temiz (B-55 ve B-48 gerçek teste çevrildi); 03 `TRUST_PROXY=true` reddi testi Faz 0'dan beri kırmızı (Faz 1/P6 ile ilgisiz).
- Faz 1'de zorunlu kapanacaklar: B-43 (öğrenci kısmı P6-3'te kapandı; `/personel` iletişim düzeltme kaldı, `12_personel` todo), B-46 ve B-49 ve B-55 ve B-48 (P6-1..3'te kapandı), B-51 (CSP), B-56. Ayrıntı: karar 10, L-24.

## Açık (kullanıcıya ait)
Pilot tarihi ve ölçek, SMS sağlayıcısı, veli alanları görünürlüğü (karar 09), hukuk ve muhasebe görüşü, marka adı ve logo.

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma.
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz.
- Makine 6 GB: test paketlerini aynı anda koşma.

## Devir notu (20 Kas 2026, P6 sonu)
- Yapıldı (kanıt: dal `claude/p6-student-parent-registration-8786df`, commitler 467b923, 88c473a, ab44a81, cace685, f5b9d96, d7c85be, 135d36b): P6 tamam. 0016 (B-46, B-49, kod_kanali, kod_telefon), 0017 (KVKK), 0018 (veli_ara sınırı); öğrenci/veli uçları, K-2 kod hedefi, K-P6-1 (hedef değişimi yalnız Süper/Yönetici), iletişim/davet/doğum tarihi düzeltme, iş kalemleri, B-48, web+mobil Öğrenciler ve Veliler, personel rolü olan hesap koruması. Rapor: `ekip/raporlar/08_p6_ogrenci_veli_gozden_gecirme.md`; tasarım ve sapmalar: `ekip/faz1/04_p6_ogrenci_veli_kaydi.md` bölüm 11.
- Test (son koşum): db:test 60/60, tests/pg 126, shared 202, web 357, API 559 (+ ogrenci testleri 45/45 son turda), güvenlik 355 (iki dosya düzeltildi, yalnız 11_web_pwa, 12_randevu_veli_kaynak, 12_davet, 13_matris yeniden koşuldu).
- Yarım/yapılmadı: `pnpm e2e` hiç koşulmadı; mobil ayrıntı ekranı görüntüsü alınmadı; güvenlik tam paketi son değişiklikten sonra koşulmadı; dal main'e birleştirilmedi, push yok.
- B-43 `/personel` iletişim düzeltme, B-47 ve B-50 kapandı (`POST /personel/:id/iletisim`). Açık: Faz 1 diğer API yolları (/ders-oturumlari, /randevular...) vekil listesinde (apps/web/pwa/vekil.ts, nginx örneği) yok, web ekranları gelince eklenecek; B-51 CSP, B-56 doğrulaması; kod dışı işlerin durumu bilinmiyor (SMS sağlayıcısı, iyzico, Meta, VPS, hukuk).
- Kararlar: K-P6-1 (c) onaylandı (madde 32). Bu turda kullanıcıdan bekleyen soru yok.
- P10 BİTTİ (commit 9718226): 0019 RLS (ders.randevu, yoklama, iptal_olayi), `ekip/faz1/02_veri_modeli.md` 11.1. Test: db:test 60, tests/pg 135 (9 yeni RLS testi), API 563/563, güvenlik 357/0 kırmızı. Test bağlantıları sabit planlama aktörüyle açılır (test-aktor.ts, tests/pg/yardimci.mjs).
- Faz 1 ekranları (P11 ön koşulu) dilim 1 BİTTİ (commit 0191756): öğrenci Ders Bul + Randevularım web+mobil, gerçek API, sahte depo kalktı; tarayıcıda gerçek randevu alındı. Dilim 2 BİTTİ: yönetim Dersler (liste, panel, yayınla/yayından al, ders iptali, öğrenci ekle) ve Randevular (öğrenciye göre, iptal) web+mobil. e2e (kapı 6) YAZILDI (commit 21d6f42 + sonrası): apps/web/e2e/{web,mobil}/dikey-gercek.spec.ts, tohum e2e/veri.ts; tam pnpm e2e 55 geçti, ders-gercek web dalgalı (1,6 dk). Dilim 4 BİTTİ: Takvim ve Planlama (Hafta/Gün, süzgeç, çakışma, ayrıntı) ve Genel Bakış iş listesi (/genel, G-22 + öğrenci hesap kalemleri) web+mobil; planlama sihirbazı, Ay, "Dersi aç" derin bağlantı yok. Dilim 3 BİTTİ: öğretmen Bugün/Program/Geçmiş + Yoklama (tamamla, yapamadım) web+mobil, gerçek yoklama alındı. Kalan: "Derse gir" (bağlantı ucu yok), Dersler düzenle/yeni ders sihirbazı/etkilenenler, Randevular istisna, Takvim, öğretmen Bugün/Yoklama, iş listesi, Derse katıl (API yok), kalan hak toplamı (API yok). Vekil yolları Faz 1 köklerine genişletildi.
- Sıradaki tek adım: P11 (dikey dilim + QA onayı) ve Faz 1 web ekranları (Takvim, Dersler, Randevular...; vekil yolları da eklenecek). İstenirse önce e2e ve mobil görüntü.
- Dikkat: test paketlerini aynı anda koşma (6 GB); vitest `--maxWorkers=1`, tests/pg ve guvenlik `--test-concurrency=1`; yonetim-pg idempotency yarışı ve oturum-pg zaman aşımları yükte dalgalı. Bash heredoc'ta Türkçe/tırnaklı metin takılabiliyor: dosyayı Write ile yaz. 3001 portunu başka oturum tutuyor olabilir; görsel doğrulamada farklı port kullan. Parola, belirteç, bağlantı adresi yazma. Kullanıcı istemeden main/push yok.
- Yan panelde ilerleme sayfası (özel): https://claude.ai/artifact/B1ymNz2LqCLcZYqrDC7rQK
- Başlangıç mesajı: "ekip/OZET.md dosyasını oku ve P11'i (Faz 1 dikey dilim ve QA) planla."
- **Dilim 5 (Yeni ders sihirbazı, G-04..G-06) BİTTİ:** `features/dersplan` (ortak çekirdek `useSihirbaz`, web `Pencere` 860 px sol form + sağ Kontrol, mobil `AdimKabugu` 3 adım). Dersler ve Takvim'den açılır (web "Yeni ders", mobil Fab), `takvim.duzenle` ister. Canlı kontrol `POST /ders-serileri/onizleme` (tek ders için 2 hafta istenip ilk tarih okunur, 400 ms, eski yanıt atılır); ana düğme pasif olmaz; tek ders `POST /ders-oturumlari`, 2-16 hafta `POST /ders-serileri` (yalnız çakışmayan `siralar`). Web birim 413 geçti (yeni 13). Görsel doğrulama ve e2e YAPILMADI (kapıda). Kalan: Ders düzenleme (G-07 önce/sonra + telafi + `PLAN_ONIZLEME_ESKI` + 24 saat gerekçesi), Etkilenenler (G-11), "Yarım kalan dersiniz var" taslağı, boş saate tıklayınca dolu açılış, 1B uygunluk uyarısı.
- **Dilim 6 (Ders düzenleme G-07 + Etkilenenler görünümü) BİTTİ:** `features/dersplan/duzenle.tsx` (çekirdek `useDuzenle`), web `Pencere`, mobil `AltSayfa` (ikinci adım aynı sayfada). Dersler panelinde "Düzenle" (taslak/yayında ve başlamamış): tarih, saat, öğretmen (dersin branşında yetkin aktifler), en çok. Yalnız max değişirse önizleme yok, doğrudan `PUT`; saat/öğretmen değişirse `degisiklik-onizleme` → önce/sonra + "derse gelemeyecek, telafi tanımlanır" listesi → `PUT` `telafiyeAlinacak` aynen geri gider; 24 saatten az kala gerekçe zorunlu; `PLAN_ONIZLEME_ESKI` listeyi yeniler. Telafi yazıldıysa Etkilenenler penceresi açılır; iptal/planı değişen derste "Etkilenenler" düğmesi (salt okunur: ad, yetkiliyse aranacak kişi ve numara). "Arandı" işareti ve `NumaraGoster` için API yok (sonraki dilim, API işi). Web birim paketi tam yeşil. Görsel/e2e kapıda.
- **Sihirbaz + düzenleme e2e YAZILDI:** `apps/web/e2e/ortak/plan-gercek.spec.ts` (web ve mobil, gerçek API): tek ders (canlı kontrol temiz) → aynı öğretmen çakışması (kart, düğme açık, sunucu reddi) → 3 haftalık seri → saat düzenleme (önce/sonra, kaydet); görüntü alındı (E2E_GORSEL), taşma yok. Tohum `planTohumu` (veri.ts) başlarken akademi_test'te gelecekteki randevusuz dersleri iptal eder (liste 1000 satır sınırı). Mobil bulgular düzeltildi: düzenleme açılırken ayrıntı sayfası gizlenir, durum rozetleri tek hücrede (`durum-sarma`), web sihirbaz eylem satırı yapışkan. dikey-gercek (web+mobil) yeniden yeşil.
