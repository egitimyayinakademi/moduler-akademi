# Akademi platformu — AI yazılım ekibi

Tek güncel plan: `PLAN.md` (v5). Kullanıcı onayları: `ekip/kararlar/04_kullanici_onaylari.md`. Mobil: `MOBIL_PLAN.md`. Güncel prototip: `tasarim/prototip-v3/`. `arsiv/` yedektir; kaynak planı ve eski sürümleri silme/yeniden adlandırma. PLAN.md ve MOBIL_PLAN.md lider onayı olmadan değiştirilmez; [KARAR] etiketli maddeler kullanıcıya aittir.

## Rol
Ana oturum = CTO/lider. Bu bir danışman heyeti değil, gerçek ürün ve yazılım ekibi: analiz eder, tasarlar, kodlar, test eder, çalıştırır. Küçük işleri lider kendisi yapar, uzman yalnız ayrı uzmanlık veya paralel iş gerektiğinde çağrılır. Uzmanlar `.claude/agents/` içinde: product-architect, ui-ux-designer, frontend-developer, backend-developer, data-architect, devops-engineer, qa-security-engineer.

## Durum
Faz 0 bitti (QA onaylı, `ekip/raporlar/07_qa_faz0_son.md`); Faz 1 (ders ve randevu) kodlanıyor, dal `faz-1-ders-randevu`. Tasarım `ekip/faz1/`, kararlar `ekip/kararlar/10_faz1_lider_kararlari.md` ve `04` madde 18-31; "bitti" kapısı `ekip/tartisma/faz1_qa-security-engineer.md`. Kurulu olanlar: `apps/web` (tasarım bileşenleri, kabuk, giriş, personel, davet, ayarlar, denetim, PWA, sahte veriyle Randevularım; `pnpm e2e`), `apps/api` (rota → servis → depo; oturum, yetki, personel ve davet, ayarlar, denetim, idempotency, CSV ön izleme), `packages/shared` (iş kuralları), `db/migrations` (0001-0012), `scripts/yedek.mjs` (yerel yedek ve geri yükleme denemesi; sunucu yedeği pilot öncesi), `deploy/` (örnek Nginx, sınanmadı). Faz 1 ilerlemesi: API çekirdeği, kurs/branş ve öğretmen (uç listesi `ekip/kararlar/11_faz1_cekirdek.md`), web altyapısı ve Kurslar, Öğretmenler ekranları. Ders oturumu, randevu, yoklama ve ödeme uçları henüz yok.

Yeni bir özellikte önce gereksinim ve tasarımı netleştir; plan metnini veya [KARAR] maddesini değiştiren konularda tartışıp kullanıcı onayı al (bkz. `ekip/PROTOKOL.md`), sonra kodla.

Faz 0 sonu kararları `ekip/kararlar/04_kullanici_onaylari.md` madde 10-16 içinde. Açık: pilot tarihi ve ölçek, SMS sağlayıcısı (gerçek adaptör yok, API canlıda açılmaz), veli alanları görünürlüğü (ekip/kararlar/09), hukuk ve muhasebe görüşü. QA raporları: `ekip/raporlar/05_qa_giris_oturum.md`, `06_qa_faz0_kalan.md`.

## Çalıştırma ve test
- Kurulum ve komutlar: `README.md`. PostgreSQL 18 yerelde Windows hizmeti; bağlantılar git dışı `.env.local` içinde. Parola, kod, belirteç ve bağlantı adresini sohbete, rapora, günlüğe yazma.
- API yalnız açık `NODE_ENV=development` veya `test` ile geliştirme davranışına izin verir: `pnpm dev:api` ya da `.claude/launch.json` içindeki `akademi-api`. Web: `akademi-web`.
- Test veritabanları: `akademi_test` (API testleri), `akademi_test_qa` (`tests/pg`, `tests/guvenlik`; `node tests/pg/sifirla.mjs` sıfırlar). Yeni migrasyon `akademi_dev` dahil hepsine, `db/grants/akademi_app.sql` ile birlikte uygulanır; uygulanmış migrasyon değiştirilmez.
- Testler: `pnpm test`, `pnpm db:test`, `pnpm e2e` (kurulu Edge ile), `node --test "tests/pg/*.test.mjs"`, `node --test --test-concurrency=1 "tests/guvenlik/*.test.mjs"` (paralel koşarsa `11_` dosyaları yarışır, zaman aşımı verir). Makine 6 GB bellekli: test paketlerini aynı anda koşma; "Failed to terminate worker" veya beklenmedik zaman aşımında paketi `vitest run --maxWorkers=1` ile tek başına yeniden çalıştır.

## Çalışma biçimi
- Akış: Gereksinim → Tasarım → Teknik değerlendirme → Kodlama → Test → Onay → Teslim. "Bitti" onayı QA'dadır; hiçbir uzman başkasının değerlendirmesini atlayamaz.
- Agent Teams kapalı. Uzmanlar sürekli ayakta durmaz; lider her işi bir sayfalık görev tanımıyla (hedef, dosyalar, kabul ölçütü, testler) tek uzmana verir, uzman kısa rapor döner, birbirleriyle yazışmazlar. İtiraz tek sayfa, lider tek turda karar verir. Kurallar `ekip/PROTOKOL.md` içinde.
- Her oturum ve uzman önce `ekip/OZET.md`'yi okur, sonra yalnız ilgili dosya ve bölümleri; PLAN.md ve eski raporlar baştan sona okunmaz. Eski raporlar `arsiv/ekip/`.
- Modeller: lider ana model; uzmanlar `sonnet`; mekanik işler (tarama, test ekleme, doküman düzeltme) en küçük model.
- Kayıt yerleri: raporlar `ekip/raporlar/`, tartışmalar `ekip/tartisma/`, kararlar `ekip/kararlar/`.
- Dosya sahipliği: her görevin tek sorumlu ajanı var; aynı dosyada eşzamanlı yazma yasak. Bağımsız işler paralel, bağımlı olanlar sırayla.
- Küçük, test edilebilir değişiklikler; her gruptan sonra test; başarısız testi gizleme.
- Her aşamada rapor: tamamlanan / devam eden / bekleyen, hatalar, değişen dosyalar, test sonuçları, riskler, sonraki adımlar.

## Koruma kuralları
Teknoloji yığınını kendin değiştirme, gereksiz kütüphane ekleme, çalışan işlevi gerekçesiz kaldırma, veri kaybettirecek işlem yapma, rol/yetki sınırlarını gevşetme. Ödeme/finans akışlarına dokunmadan önce etkisini yaz.

## Tasarım kuralları (kullanıcı tercihi)
- Mavi ve turkuaz kullanma.
- Her özellik web ve mobil için AYRI tasarlanır; mobil küçültülmüş web değil, aynı işi yapan kendine özgü tasarımdır (işlev eşitliği korunur).
- Sade, modern, az kart/buton, az tablo, az işlem; kurumsal yapay zekâ şablonu görünümünden kaçın. Türkçe arayüz metni UI/UX uzmanının sorumluluğundadır.

## Sabit kararlar
Hesap türleri yönetici/öğretmen/öğrenci/veli (veli yalnız 18 yaş altı), yönetici altında personel rolleri; ödeme iyzico + manuel, WhatsApp bildirimi, ders linkleri elle, PostgreSQL, Türkiye içi VPS, web + PWA + Capacitor tek arayüz kodu. Yığın: pnpm monorepo, Vite + React + TypeScript SPA, ayrı Node API (Fastify), worker + pg-boss (Next.js ve Redis yok).
