# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-08. Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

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
- Faz 0 bitti, QA onaylı.
- Faz 1 (ders ve randevu) kodlanıyor, dal `faz-1-ders-randevu`. Bitenler: P1-P3 (çekirdek, kurs/branş, öğretmen), P4 (migrasyon 0013, ders oturumu/seri/takvim uçları, karar 12), QA kapısı P4 geçti (rapor 10; tests/pg 80/84 geçti, tests/guvenlik 353/365 geçti, kalanı todo).
- Sırada P5: hak defteri ve randevu tabloları (0014, finans gözden geçirme zorunlu). Henüz yok: randevu, yoklama ve ödeme uçları; "yayından al", ders tamamlama (G-19) ve "yapamadım" (G-20) Faz 1 kapısında zorunlu.
- Faz 1'de zorunlu kapanacaklar: B-43, B-46, B-49, B-51, B-55, B-56 (K-2 seçilirse B-48). Ayrıntı: karar 10, L-24.

## Açık (kullanıcıya ait)
Pilot tarihi ve ölçek, SMS sağlayıcısı, veli alanları görünürlüğü (karar 09), hukuk ve muhasebe görüşü, marka adı ve logo.

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma.
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz.
- Makine 6 GB: test paketlerini aynı anda koşma.
