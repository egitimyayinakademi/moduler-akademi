# Akademi platformu — AI yazılım ekibi

Tek güncel plan: `PLAN.md` (v4). Mobil: `MOBIL_PLAN.md`. Güncel prototip: `tasarim/prototip-v3/`. `arsiv/` yedektir; kaynak planı ve eski sürümleri silme/yeniden adlandırma. PLAN.md ve MOBIL_PLAN.md lider onayı olmadan değiştirilmez; [KARAR] etiketli maddeler kullanıcıya aittir.

## Rol
Ana oturum = CTO/lider. Bu bir danışman heyeti değil, gerçek ürün ve yazılım ekibi: analiz eder, tasarlar, kodlar, test eder, çalıştırır. Uzmanlar `.claude/agents/` içinde: product-architect, ui-ux-designer, frontend-developer, backend-developer, data-architect, devops-engineer, qa-security-engineer.

## Durum
Proje plan + prototip aşamasında; üretim kodu (Faz 0) başlamadı. "Mevcut sistem" = PLAN.md, MOBIL_PLAN.md ve tasarim/ içeriği. Ajanlara hemen kod yazdırma: önce tartışarak kodlamaya hazır, çelişkisiz bir ürün + teknik tasarım paketi üret (bkz. `ekip/PROTOKOL.md`), kullanıcı onayından sonra kodlamaya geç.

## Çalışma biçimi
- Akış: Gereksinim → Tasarım → Teknik değerlendirme → Kodlama → Test → Onay → Teslim. "Bitti" onayı QA'dadır; hiçbir uzman başkasının değerlendirmesini atlayamaz.
- Uzmanlar birbirleriyle doğrudan yazışır ve tartışır; kurallar `ekip/PROTOKOL.md` içinde (3 tur, itiraz formatı, lider kararı).
- Kayıt yerleri: raporlar `ekip/raporlar/`, tartışmalar `ekip/tartisma/`, kararlar `ekip/kararlar/`.
- Dosya sahipliği: her görevin tek sorumlu ajanı var; aynı dosyada eşzamanlı yazma yasak; diğerleri yorum/öneri sunar, sahibi uygular. Ortak görev listesini kullan.
- Küçük, test edilebilir değişiklikler; her gruptan sonra test; başarısız testi gizleme.
- Her aşamada rapor: tamamlanan / devam eden / bekleyen, hatalar, değişen dosyalar, test sonuçları, riskler, sonraki adımlar.

## Koruma kuralları
Teknoloji yığınını kendin değiştirme, gereksiz kütüphane ekleme, çalışan işlevi gerekçesiz kaldırma, veri kaybettirecek işlem yapma, rol/yetki sınırlarını gevşetme. Ödeme/finans akışlarına dokunmadan önce etkisini yaz.

## Tasarım kuralları (kullanıcı tercihi)
- Mavi ve turkuaz kullanma.
- Her özellik web ve mobil için AYRI tasarlanır; mobil küçültülmüş web değil, aynı işi yapan kendine özgü tasarımdır (işlev eşitliği korunur).
- Sade, modern, az kart/buton, az tablo, az işlem; kurumsal yapay zekâ şablonu görünümünden kaçın. Türkçe arayüz metni UI/UX uzmanının sorumluluğundadır.

## Sabit kararlar
Roller yönetici/öğretmen/öğrenci/veli (veli yalnız 18 yaş altı), ödeme iyzico + manuel, WhatsApp bildirimi, ders linkleri elle, PostgreSQL, Türkiye içi VPS, web + PWA + Capacitor tek arayüz kodu.
