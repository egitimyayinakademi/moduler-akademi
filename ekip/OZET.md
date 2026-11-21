# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-21 (Faz 1 "bitti" kapısı kapandı, bağımsız gözden geçirme tamam, dal `faz-1-ders-randevu` ile birleşik). Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

## Nerede ne var
| Konu | Dosya |
|---|---|
| Güncel plan (v5) | `PLAN.md` · mobil: `MOBIL_PLAN.md` |
| Kullanıcı onayları (madde 1-33) | `ekip/kararlar/04_kullanici_onaylari.md` |
| Faz 1 tasarım (gereksinim, veri modeli, ekranlar) | `ekip/faz1/01..03` · P6: `04_p6_ogrenci_veli_kaydi.md` |
| Faz 1 lider kararları, çekirdek uç listesi | `ekip/kararlar/10_*`, `11_*` (ders oturumu 12, düzeltme/iş listesi 15) |
| Faz 1 "bitti" kapısı ve KANITI | `ekip/tartisma/faz1_qa-security-engineer.md` (13 madde) · durum: `ekip/raporlar/09_p11_kapi_durumu.md` |
| Kapı kanıt raporları | `ekip/raporlar/10_p11_performans.md`, `11_p11_uc_kosum.md` (kapı 3,4,5,6,8,11,12, dalgalı e2e, son tam koşum), `12_bagimsiz_gozden_gecirme_kapi.md` |
| Yetki anahtarları, oturum, davet, ayar kararları | `ekip/kararlar/05..09` |
| Güncel arayüz prototipi | `tasarim/prototip-v3/` |
| Eski raporlar ve eski protokol | `arsiv/ekip/` |

## Durum
- **Faz 0 bitti. Faz 1 (ders ve randevu) BİTTİ:** kapı 13 maddenin tamamı kapalı ya da hazır (kabul edilmiş istisna: B-25 `todo`, kararlar/04 madde 33). Bağımsız gözden geçirme: Kritik/Yüksek/Orta 0, düşük bulguların hepsi kapandı.
- Dal `faz-1-ders-randevu` = `15f8645` (yerel, push yok, `main` dalı bu depoda yok). Migrasyonlar 0020'ye kadar (0020: veli numara açma sayacı), üç veritabanında uygulanmış (`akademi_dev`, `akademi_test`, `akademi_test_qa`).
- Son tam koşum (ardışık): typecheck temiz; shared 203, api 570 (5 atlandı), web 430, db:test 60, tests/pg 139/141 (2 todo: B-9, B-10), güvenlik 381/382 (1 todo: B-25), e2e 63 geçti, 5 atlandı. 0020 sonrası etkilenen paketler ayrıca koşuldu; tam e2e 0020'den sonra yeniden koşulmadı (değişiklik Veliler düğmesi).
- Faz 1 kapsamı dışı bırakılan ürün işleri: Takvim "Ay" ve planlama, boş hücre tıklama + dolu sihirbaz, taslak "Yarım kalan dersiniz var", 1B uygunluk uyarısı, Etkilenenler "Arandı" işareti, öğrencinin kendi ekranında kalan hak toplamı (uç yok), "Derse gir" bağlantı ucu, veli arama tam telefon (spec 20.2), Kurslar ekranı sayfalama.

## Açık (kullanıcıya ait)
Pilot tarihi ve ölçek, SMS sağlayıcısı, hukuk ve muhasebe görüşü (18 yaş üstü veli numarası şu an açılmaz; gevşetme yok), marka adı ve logo, B-25'in pilot öncesi yeniden değerlendirilmesi, dalın `main`/uzak depoya gönderilmesi.

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma. PLAN.md ve [KARAR] maddeleri kullanıcıya aittir (PLAN.md'de yalnız durum satırı güncellendi).
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz. Faz 2 (paket, manuel ödeme, para iadesi) para akışıdır: önce gereksinim + tasarım + kullanıcı onayı.
- Makine 6 GB: test paketlerini aynı anda koşma. vitest `--maxWorkers=1`; `tests/pg` ve `tests/guvenlik` `--test-concurrency=1` (pg önce `node tests/pg/sifirla.mjs`).
- **e2e öncesi `node scripts/test-db-sifirla.mjs akademi_test`**: api testleri akademi_test'te binlerce branş biriktirir, Kurslar ekranı yavaşlar, e2e dalgalanır (kurulum 1500 branş eşiğinde açık yönergeyle durur).
- Bash heredoc'ta Türkçe, ters eğik çizgi ve tırnaklı metin bozulabilir (regex kaçışları kayboluyor): dosyayı Write/Edit ile yaz, regex'te `[/]`, `[+]` gibi karakter sınıfı kullan.
- Salt okunur alt ajan yalnız çok okuma gerektiren işte kullanıldı; bulguları kodla doğrula. Para/güvenlik/yetki/migrasyon koduna ajan yazmaz.
- Dalgalı: oturum-pg/personel-pg 5 sn zaman aşımı ve yonetim-pg idempotency (yükte; tek tek yeşil). e2e girişi her seferinde sayaç sıfırlar (hız sınırı). SPA gezinmede `page.goto` `ERR_ABORTED` olabilir: `ortak/dikey.ts` `git` yardımcısı.

## Devir notu (21 Kas 2026, Faz 1 sonu)
- **Yapıldı (kanıt: commitler 63fcf1d, 98b309e, d53e578, 6b1ce69, 9752fab, 5bab13c, 0edef5a, 155f215, 86dbcbb, 095a3a9, 6d7ee9b, 3af67c4, 1a72eea, 6a085bd, cde362e, 5baaf8f, 15f8645):** veli listesi spec 20.2 (maskeli, numara ayrı denetimli uç); kapı 1-12 kanıtları; performans ölçümü ve iki RLS sorgu düzeltmesi (takvim 933→40 ms, Ders Bul 1872→97 ms); Y4/Y11/Y13 testleri; tohum/derleme taraması; sahiplik ekseni; hak eşitliği e2e; Takvim/Genel e2e; mobil ve web dalgalı e2e kök nedenleri; B-25 yazılı kabul; PLAN.md durum satırı; bağımsız gözden geçirme ve 3 düşük bulgu (0020 sayaç, 18+ veli, e-posta açma).
- **Yarım kalan:** yok. Yapılmayanlar yukarıdaki "kapsam dışı ürün işleri" ve sunucu tarafı (WAL yedeği, RPO/RTO, Nginx/TLS, gerçek cihaz, SMS) pilot öncesi.
- **Kullanıcıdan bekleyen soru:** yok. Dalın uzağa gönderilmesi ve `main`'e alınması kullanıcı isteğine bağlı.
- **Sıradaki tek adım (P12, Faz 2 hazırlığı):** PLAN.md bölüm 15 "Paket ve manuel ödeme" için gereksinim + tasarım + seçenekler çıkar (paketler ve satış, dekont ve finans ekranları, ödemeden önce yer tutma, para iadesi ve hak düzeltme iki kişi onayı, öğrenci paneli, manuel kayıt + satış sihirbazı, içe aktarım); kullanıcı onayı al; sonra kodla. Hak defteri yazma yetkisi bugün yalnız test/sahip bağlantısında (0015 kilitleri): Faz 2 bunu kontrollü DEFINER yolla açacak (QA-B7 testleri güncellenecek). Etki analizini önce yaz.
- Komutlar: `pnpm typecheck`; `node scripts/test-db-sifirla.mjs akademi_test`; `node tests/pg/sifirla.mjs`; `pnpm e2e`; ölçüm: `PERF=1 npx vitest run test/performans-pg.test.ts --maxWorkers=1` (`apps/api`).
- **P12 tamamlandı (21 Kas 2026):** Faz 2 gereksinim + tasarım `ekip/faz2/01_gereksinim_tasarim.md`, kullanıcı onayı `kararlar/04` madde 34-41. **Sıradaki:** dilim 1 (çekirdek: paket tanımı, satış, ödeme tabloları, DEFINER hak yolu, yetkiler) öncesi: QA kapı taslağı YAZILDI (`ekip/tartisma/faz2_qa-kapi-taslagi.md`, P1-P18, Y14-Y19, kapı 13 madde); kalan: yeni ekranlar için kısa çizim onayı. Dal `faz-2-paket-odeme` açıldı. Worker/pg-boss kurulum durumu dilim 3'ten önce doğrulanacak. **Dilim 1 BİTTİ (22 Kas, rapor `raporlar/15_faz2_dilim1.md`, migrasyon 0021 üç veritabanında); sıradaki dilim 2: dekont yükleme + Finans Bekleyenler (önce ekran çizim onayı).**
- **Başlangıç mesajı (Faz 1 sonu, artık yerine getirildi):** "ekip/OZET.md dosyasını oku ve Faz 2 (paket ve manuel ödeme) için gereksinim ve tasarım önerisini hazırla; kod yazma, önce onay al."
