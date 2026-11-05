# Ekip tartışma protokolü

Ajanlar birbirleriyle doğrudan mesajlaşarak tartışabilir. Sınırsız tartışma yok; 3 tur:

| Tur | İşlem |
|---|---|
| 1 | Her uzman bağımsız görüşünü/raporunu sunar (`ekip/raporlar/`). |
| 2 | Uzmanlar birbirinin önerilerine itiraz eder (aşağıdaki biçimle). |
| 3 | İtiraz sahipleri revizyon yapar; lider karar verir (`ekip/kararlar/`). |

3. turdan sonra, yeni bir KRİTİK bilgi çıkmadıkça konu kapanır.

## İtiraz biçimi (`ekip/tartisma/<konu>.md`)
- İtiraz edilen karar:
- Sorun ve gerekçe:
- Kullanıcıya etkisi:
- Alternatif öneri:
- Öncelik: Kritik / Yüksek / Normal
- Lider kararı: Kabul / Revizyon / Ret / Kullanıcı onayı bekliyor

## Kurallar
- Kullanıcıya ait [KARAR] maddeleri tartışmayla değişmez; değiştirmek gerekiyorsa "Kullanıcı onayı bekliyor" yaz.
- Her görevin tek sahibi vardır; aynı dosyada eşzamanlı yazma yok.
- Git deposu kurulursa her görev ayrı dal/kontrollü commit ile yürür.

## Faz 0 sırası
1. Kaynakları oku (PLAN.md, MOBIL_PLAN.md, tasarim/prototip-v3)
2. Ürün keşfi: MVP/1.1 sınırı
3. Rol-yetki matrisi
4. İş akışları: kayıt, paket, ödeme, ders, yoklama, iptal, telafi
5. Web UX tasarımı
6. Mobil UX tasarımı (ayrı)
7. Teknik mimari (PostgreSQL, uygulama yapısı, PWA + Capacitor)
8. Entegrasyon tasarımı (iyzico, manuel ödeme, WhatsApp)
9. DevOps ve güvenlik planı (VPS, yedekleme, erişim, izleme)
10. QA planı: kritik akış başına kabul/test ölçütleri
11. Lider birleştirir, Faz 0 çıktısını kullanıcıya sunar; onaydan sonra kodlama
