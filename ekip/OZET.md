# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-19 (devir notu). Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

## Nerede ne var
| Konu | Dosya |
|---|---|
| Güncel plan (v5) | `PLAN.md` · mobil: `MOBIL_PLAN.md` |
| Kullanıcı onayları (madde 1-31) | `ekip/kararlar/04_kullanici_onaylari.md` |
| Faz 1 tasarım (gereksinim, veri modeli, ekranlar) | `ekip/faz1/01..03` |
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
- Sırada: P6 (öğrenci/veli kaydı, B-46/B-49/B-55, SMS), P10 (RLS migrasyonu 0016), P11 dikey dilim + QA onayı, web ekranları. Yoklama düzeltmesi hak satırı yazacaksa kontrollü DEFINER yol (Faz 2). Bilinen dalgalı testler: oturum-pg/personel-pg 5 sn zaman aşımı, randevu-qa-pg performans eşiği (tek tek yeşil). `tests/guvenlik/11_*` (tarayıcı tabanlı) tam paketle koşunca takılabiliyor; dosya dosya koş (her dosya bu makinede 1-6 dk; 03_sinirlar ~7 dk, süreyi 400 sn ver). 19 Kas dosya dosya sonuç: 01,02,04,05,08,10,12_davet/izin/onceki/personel temiz; 12_sms S2 zamanlama farkı eşiği yükte dalgalı; 03 `TRUST_PROXY=true` reddi testi başarısız (guvenlik.ts Faz 0'dan beri değişmedi, açılış hata metni /invalid/ eşleşmiyor; Fastify/bağımlılık sürümü şüphesi, Faz 1 değişikliğiyle ilgisiz, düzeltme bekliyor). 11_*, 12_tarayici/yaris, 13_* bu turda koşulmadı.
- Faz 1'de zorunlu kapanacaklar: B-43, B-46, B-49, B-51, B-55, B-56 (K-2 seçilirse B-48). Ayrıntı: karar 10, L-24.

## Açık (kullanıcıya ait)
Pilot tarihi ve ölçek, SMS sağlayıcısı, veli alanları görünürlüğü (karar 09), hukuk ve muhasebe görüşü, marka adı ve logo.

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma.
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz.
- Makine 6 GB: test paketlerini aynı anda koşma.

## Devir notu (19 Kas 2026)
- Yapıldı (kanıt: commit 377e4db, 03634c5): P9 QA bulguları kapandı (Y1 yalnız yönetim, Y2, N1-N5); ekip/ajan düzeni arşive alındı, CLAUDE.md "Çalışma biçimi" tek oturum; devir-notu skill'i eklendi. Test: API 502/503 (oturum-pg dalgalı), tests/pg 120 geçti, web hata testi 9/9, güvenlik dosyaları temiz (istisna aşağıda).
- Yarım: tests/guvenlik 03 (TRUST_PROXY=true reddi mesajı) ve 12_sms S2 (zamanlama) kırmızı, Faz 1 ile ilgisiz; 11_*, 12_tarayici_davet, 12_yaris, 13_* son turda koşulmadı.
- Bekleyen kararlar (kullanıcı): pilot tarihi/ölçek, SMS sağlayıcısı, veli alanları görünürlüğü, hukuk/muhasebe, marka. Öğretmen başına 30 günlük "yapamadım" sayacı istenirse ayrı iş.
- Sıradaki tek adım: P6 (öğrenci/veli kaydı, B-46/B-49/B-55, SMS). Önce gereksinim + tasarım, plan/[KARAR] değişirse kullanıcı onayı; sonra kod. Sonra P10 (RLS 0016), P11.
- Dikkat: tek oturum düzeni, ajanı yalnız çok okuma gerektiren işte kullan; test paketlerini aynı anda koşma (6 GB); güvenlik testi dosyaları dosya dosya, 400 sn sınırla; parola/bağlantı adresi yazma; kullanıcı istemeden push/main yok.
- Başlangıç mesajı: "ekip/OZET.md dosyasını oku ve P6'yı (öğrenci/veli kaydı) gereksinim ve tasarımdan başlat."
