# Akademi platformu — AI yazılım ekibi

Tek güncel plan: `PLAN.md` (v5). Kullanıcı onayları: `ekip/kararlar/04_kullanici_onaylari.md`. Mobil: `MOBIL_PLAN.md`. Güncel prototip: `tasarim/prototip-v3/`. `arsiv/` yedektir; kaynak planı ve eski sürümleri silme/yeniden adlandırma. PLAN.md ve MOBIL_PLAN.md lider onayı olmadan değiştirilmez; [KARAR] etiketli maddeler kullanıcıya aittir.

## Rol
Tek ana oturum çalışır: analiz eder, tasarlar, kodlar, test eder, çalıştırır. Uzman ekip (ajan) sistemi kaldırıldı; eski ajan tanımları `arsiv/ekip/ajanlar_eski/` içinde. Alt ajan yalnız çok okuma gerektiren işte (çok dosyalı arama, envanter, test koşup özetleme) kullanılır; küçük iş için başlatılmaz. Para, güvenlik, yetki ve migrasyon koduna ajan yazmaz, yalnız okur.

## Durum
Faz 0 bitti (QA onaylı). Faz 1 (ders ve randevu) kodlanıyor, dal `faz-1-ders-randevu`. **Güncel durum, bitenler, sırada ne var ve dosya haritası `ekip/OZET.md` içinde; önce onu oku.** Kurulu yapı: `apps/web` (Vite + React), `apps/api` (`src/cekirdek` + `src/moduller/<ad>`; modül içinde rota → servis → depo; sınırlar `test/modul-sinirlari.test.ts`, bkz. `ekip/kararlar/23`), `packages/shared`, `db/migrations` (sıralı, güncel numara `ekip/OZET.md`), `scripts/yedek.mjs`, `deploy/` (örnek, sınanmadı). Tasarım `ekip/faz1/`, lider kararları `ekip/kararlar/10_*`, "bitti" kapısı `ekip/tartisma/faz1_qa-security-engineer.md`.

Yeni bir özellikte önce gereksinim ve tasarımı netleştir; plan metnini veya [KARAR] maddesini değiştiren konularda tartışıp kullanıcı onayı al (bkz. `ekip/PROTOKOL.md`), sonra kodla.

Faz 0 sonu kararları `ekip/kararlar/04_kullanici_onaylari.md` madde 10-16 içinde. Açık: pilot tarihi ve ölçek, SMS sağlayıcısı (gerçek adaptör yok, API canlıda açılmaz), veli alanları görünürlüğü (ekip/kararlar/09), hukuk ve muhasebe görüşü. QA raporları: `ekip/raporlar/05_qa_giris_oturum.md`, `06_qa_faz0_kalan.md`.

## Çalıştırma ve test
- Kurulum ve komutlar: `README.md`. PostgreSQL 18 yerelde Windows hizmeti; bağlantılar git dışı `.env.local` içinde. Parola, kod, belirteç ve bağlantı adresini sohbete, rapora, günlüğe yazma.
- API yalnız açık `NODE_ENV=development` veya `test` ile geliştirme davranışına izin verir: `pnpm dev:api` ya da `.claude/launch.json` içindeki `akademi-api`. Web: `akademi-web`.
- Test veritabanları: `akademi_test` (API testleri), `akademi_test_qa` (`tests/pg`, `tests/guvenlik`; `node tests/pg/sifirla.mjs` sıfırlar). Yeni migrasyon `akademi_dev` dahil hepsine, `db/grants/akademi_app.sql` ile birlikte uygulanır; uygulanmış migrasyon değiştirilmez.
- Testler: `pnpm test`, `pnpm db:test`, `pnpm e2e` (kurulu Edge ile), `node --test --test-concurrency=1 "tests/pg/*.test.mjs"` (paralel koşarsa ortak `akademi_test_qa` üzerinde deadlock ve toplu sahte hata verir; önce `node tests/pg/sifirla.mjs`), `node --test --test-concurrency=1 "tests/guvenlik/*.test.mjs"` (paralel koşarsa `11_` dosyaları yarışır, zaman aşımı verir). e2e öncesi `node scripts/test-db-sifirla.mjs akademi_test` (api testleri akademi_test'te binlerce branş/kurs biriktirir, Kurslar ekranı yavaşlar ve `ders-gercek` dalgalanır; kurulum eşik (1500 branş) aşılınca açık yönergeyle durur). Makine 6 GB bellekli: test paketlerini aynı anda koşma; "Failed to terminate worker" veya beklenmedik zaman aşımında paketi `vitest run --maxWorkers=1` ile tek başına yeniden çalıştır.

## Çalışma biçimi
- Büyük işten önce: anla → analiz → seçenek → plan → onay → uygula → test → rapor. Onaysız büyük değişiklik yok; daha iyi çözüm varsa karşı öner, gereksiz özelliği kaldırmayı öner. [KARAR] maddeleri kullanıcıya aittir.
- Önce `ekip/OZET.md` oku, sonra yalnız ilgili dosya ve bölümleri. PLAN.md ve eski raporları baştan sona okuma; `grep -n` ile bölümü bul, aralığı oku. Komut çıktısını sınırla (head/tail). Ekran görüntüsü yerine metin/sorgu tercih et.
- Dal + küçük commit: her iş kendi dalında; kullanıcı istemeden main'e, push'a veya canlıya bir şey gitmez. "Sıradaki N işi yapalım" denirse sırayla yapılır, gerçekten kullanıcıya ait kararlar biriktirilip sona sorulur. Tarihlere göre bekleme, bağımlılığa göre sırala.
- Test katmanları (kullanıcı onayı 2026-11-21): (1) her adımda `tsc` + yalnız ilgili dosyanın testi; (2) dilim sonunda, commit öncesi, o alanın paketleri; (3) kapıda (faz sonu, birleştirme, canlıya çıkış) tam paketler, e2e, üç koşum, performans, arka planda ve ardışık. Para, yetki, RLS, migrasyon, kişisel veri ve denetim testleri her dilimde, tam derinlikte, erken koşar. Tam paketi aralarda tekrar koşma; çıktıyı özetle (grep/tail). Dalgalı test aranmaz: tek başına yeniden koş, geçerse "dalgalı" diye işaretle, kalıcıysa düzelt ya da gerekçeyle karantinaya al. Başarısız testi gizleme. "Bitti" iddiası çalıştırılıp görülmüş kanıta dayanır. Kodlayan iş bitince bağımsız bir gözle (ayrı tur, güvenlik/yetki/finans odaklı) gözden geçirilir; rapor `ekip/raporlar/`, kararlar `ekip/kararlar/`.
- Ekran değişikliğinde (web ve mobil ayrı) rutin işte DOM/metin ve birim testi yeter; önce/sonra görüntü yalnız yeni ekran, görsel yeniden düzen ve kapıda alınır. Bozukluğu kullanıcıya söylemeden düzelt.
- Plan veya karar değişince ilgili belge aynı anda güncellenir; tek yerde yaz, başka yerde bağlantı ver. Büyük işten sonra `/devir-notu` ile `ekip/OZET.md` güncellenir ve yeni oturum önerilir.
- Yanıtlar Türkçe, kısa, somut; önce sonuç. Emin olmadığını açıkça söyle.

## Koruma kuralları
Teknoloji yığınını kendin değiştirme, gereksiz kütüphane ekleme, çalışan işlevi gerekçesiz kaldırma, veri kaybettirecek işlem yapma, rol/yetki sınırlarını gevşetme. Ödeme/finans akışlarına dokunmadan önce etkisini yaz.

## Tasarım kuralları (kullanıcı tercihi)
- Mavi ve turkuaz kullanma.
- Her özellik web ve mobil için AYRI tasarlanır; mobil küçültülmüş web değil, aynı işi yapan kendine özgü tasarımdır (işlev eşitliği korunur).
- Sade, modern, az kart/buton, az tablo, az işlem; kurumsal yapay zekâ şablonu görünümünden kaçın. Türkçe arayüz metni UI/UX uzmanının sorumluluğundadır.

## Sabit kararlar
Hesap türleri yönetici/öğretmen/öğrenci/veli (veli yalnız 18 yaş altı), yönetici altında personel rolleri; ödeme iyzico + manuel, WhatsApp bildirimi, ders linkleri elle, PostgreSQL, Türkiye içi VPS, web + PWA + Capacitor tek arayüz kodu. Yığın: pnpm monorepo, Vite + React + TypeScript SPA, ayrı Node API (Fastify), worker + pg-boss (Next.js ve Redis yok).
