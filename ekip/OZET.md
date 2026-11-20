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

## Devir notu (19 Kas 2026)
- Yapıldı (kanıt: commit 377e4db, 03634c5): P9 QA bulguları kapandı (Y1 yalnız yönetim, Y2, N1-N5); ekip/ajan düzeni arşive alındı, CLAUDE.md "Çalışma biçimi" tek oturum; devir-notu skill'i eklendi. Test: API 502/503 (oturum-pg dalgalı), tests/pg 120 geçti, web hata testi 9/9, güvenlik dosyaları temiz (istisna aşağıda).
- Yarım: tests/guvenlik 03 (TRUST_PROXY=true reddi mesajı) ve 12_sms S2 (zamanlama) kırmızı, Faz 1 ile ilgisiz; 11_*, 12_tarayici_davet, 12_yaris, 13_* son turda koşulmadı.
- Bekleyen kararlar (kullanıcı): pilot tarihi/ölçek, SMS sağlayıcısı, veli alanları görünürlüğü, hukuk/muhasebe, marka. Öğretmen başına 30 günlük "yapamadım" sayacı istenirse ayrı iş.
- Sıradaki tek adım: P6 (öğrenci/veli kaydı, B-46/B-49/B-55, SMS). Önce gereksinim + tasarım, plan/[KARAR] değişirse kullanıcı onayı; sonra kod. Sonra P10 (RLS 0016), P11.
- Dikkat: tek oturum düzeni, ajanı yalnız çok okuma gerektiren işte kullan; test paketlerini aynı anda koşma (6 GB); güvenlik testi dosyaları dosya dosya, 400 sn sınırla; parola/bağlantı adresi yazma; kullanıcı istemeden push/main yok.
- Başlangıç mesajı: "ekip/OZET.md dosyasını oku ve P6'yı (öğrenci/veli kaydı) gereksinim ve tasarımdan başlat."
