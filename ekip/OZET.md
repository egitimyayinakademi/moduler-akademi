# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-24 (Faz 2 birleştirildi: dal `yayin-faz2`). Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

## Nerede ne var
| Konu | Dosya |
|---|---|
| Güncel plan (v5) | `PLAN.md` · mobil: `MOBIL_PLAN.md` |
| Kullanıcı onayları (madde 1-33 ve 42-46) | `ekip/kararlar/04_kullanici_onaylari.md` (42-46: alan adı, sunucu, ortam, yedek, e-posta kodu; 34-41 `faz-2-paket-odeme` dalında) |
| **Yayın ve sunucu (Docker + Caddy)** | `deploy/README.md` (durum, kurulum, geri alma, denetim), `deploy/docker/` |
| Faz 1 tasarım (gereksinim, veri modeli, ekranlar) | `ekip/faz1/01..03` · P6: `04_p6_ogrenci_veli_kaydi.md` |
| Faz 1 lider kararları, çekirdek uç listesi | `ekip/kararlar/10_*`, `11_*` (ders oturumu 12, düzeltme/iş listesi 15) |
| Faz 1 "bitti" kapısı ve KANITI | `ekip/tartisma/faz1_qa-security-engineer.md` (13 madde) · durum: `ekip/raporlar/09_p11_kapi_durumu.md` |
| Kapı kanıt raporları | `ekip/raporlar/10_p11_performans.md`, `11_p11_uc_kosum.md`, `12_bagimsiz_gozden_gecirme_kapi.md` |
| Yetki anahtarları, oturum, davet, ayar kararları | `ekip/kararlar/05..09` |
| Güncel arayüz prototipi | `tasarim/prototip-v3/` |
| Eski raporlar ve eski protokol | `arsiv/ekip/` |

## Durum
- **Faz 2 birleştirildi (24 Kas 2026, dal `yayin-faz2` = `yayin-faz1` + `faz-2-paket-odeme`, commit 4350c31, 9046f11); CANLIYA UYGULANMADI.** Çakışma 4 dosya (.env.example, server.ts, OZET, kararlar/04), hepsi mekanik. Faz 2 yalnız **API + migrasyon 0021-0024 + testler**; web/mobil ekranı YOK (yalnız çizim `tasarim/faz2/`). Canlıya alınırsa randevu hak yolu açılır ama paket satma/ödeme onayı ekrandan yapılamaz. Yeni API yolları (`/paketler`, `/satislar`, `/odemeler`, `/odemelerim`, `/iadeler`, `/iade-taleplerim`, `/hak-duzeltmeleri`, `/finans-ayarlari`, `/paketlerim`) ters vekile eklendi. Yeni ortam değişkeni `DEKONT_DIZIN` (web kökü dışı, yazılabilir, yedeğe dahil; sunucuda ve compose'da henüz yok). Test: tsc temiz, db:test 60/60, API paket/dekont/yer-tutma/iade pg 116/116, tests/pg 139 geçti 0 kırık, pwa 64/64; tests/guvenlik koşuyor.
- **GÜNCELLEME (24 Kas 2026): canlıya `yayin-faz1` (517acb2) uygulandı; migrasyon 0016-0020 canlıda.** Önce yedek alınmıştı (aşağıda). Sonra: API sağlıklı, kimliksiz istek 401, yanlış giriş 401, tek HSTS, hata günlüğü yok, `yap-*` kapsayıcıları etkilenmedi. Gerçek e-posta kodlu giriş ve ekranlar kullanıcı tarafından denenmeli. DİKKAT: `apps packages db` dizinleri silinip yeniden açıldığı için `akademi-db`teki `/grants` bağlama noktası eski klasöre bakıyor; sonraki yetki verme için `docker exec -i akademi-db psql -U akademi_migrate -d akademi < db/grants/akademi_app.sql` kullan ya da db kapsayıcısını yeniden oluştur. Betik gönderirken: `docker compose run` stdin'i tüketir (`< /dev/null`), PowerShell borusu `\r` ekler (base64 ile gönder), Git Bash ssh `known_hosts` bulamaz (PowerShell ssh kullan).
- **Canlı düzeltme (24 Kas 2026, c621cfd):** `Caddyfile.web` API yolu listesi Faz 1 yollarını içermiyordu (`/is-listesi` 404, Genel Bakış hata veriyordu). Liste `vekil.ts API_YOLLARI` ile eşitlendi, eşitlik testi eklendi (`apps/web/pwa/pwa.test.ts`), web imajı yeniden derlenip `akademi-web` yeniden başlatıldı. Chrome'da Genel Bakış, Öğrenciler, Veliler, Takvim, Randevular, Dersler açıldı: hepsi 200 ve boş durum metniyle görünüyor (henüz veri yok). Veri girerek uçtan uca deneme (öğrenci kaydı, ders, randevu) yapılmadı. Ders: yeni API yolu eklenince hem `vekil.ts` hem `Caddyfile.web` birlikte güncellenmeli.
- **Canlı uçtan uca deneme (24 Kas 2026, Chrome, sahte "PROVA ... (test)" kayıtları):** öğrenci (18+, KVKK kutusu kullanıcı onayıyla), branş, bireysel kurs, öğretmen (yeniden doğrulama: şifreyi kullanıcı girdi) ve ders yayını çalıştı. Bulgular: (1) **Randevu `409 HAK_YOK`**: öğrencide paket/hak yok ve hak defteri yazma yolu Faz 2'de açılacak (kararlar, 0015 kilitleri); yani canlıda randevu Faz 2 (0021+) olmadan alınamaz. (2) Yayın için bağlantı şart (`BAGLANTI_YOK`, öğretmenin sabit odası yoksa "Derse özel bağlantı" gerekir) ama ekran yalnız genel "Girdiğiniz bilgiler geçerli görünmüyor" der: UX düzeltmesi gerekli (bağlantı alanını işaret et). (3) "Çakışma yok" önizlemesi, davet bekleyen öğretmenle de çalışıyor. Canlıda kalan sahte kayıtlar: 1 öğrenci, 1 branş, 1 kurs, 1 öğretmen (davet bekliyor), 1 ders (26 Kas 14:00, sahte Meet bağlantısı). Temizlik kullanıcı kararı.
- **YAYINDA (23 Kas 2026): `https://online.yapozelders.com`.** Ortak sunucuda üç kapsayıcı (`akademi-web`, `akademi-api`, `akademi-db` PostgreSQL 18). İlk Süper yönetici açıldı, e-posta kodlu giriş çalışıyor. Ayrıntı `deploy/README.md`. **Sunucudaki sürüm migrasyon 0015'e kadar**; bu daldaki kod 0020'ye kadar.
- **Faz 0 bitti. Faz 1 (ders ve randevu) BİTTİ** (kapı 13 madde kapalı/hazır; kabul edilmiş istisna B-25 `todo`, kararlar/04 madde 33). Bağımsız gözden geçirme: Kritik/Yüksek/Orta 0.
- **Dal birleşimi:** `yayin-faz1` = `faz-1-ders-randevu` (8b7b18f) + yayın dalı (`claude/affectionate-hawking-4a7897`, cfa89dd). Karar numaraları: yayın kararları 32-36 → **42-46** oldu (Faz 1 32-33 ve Faz 2 34-41 sabit). `faz-2-paket-odeme` (migrasyon 0021-0024) ayrı kaldı, bu dala alınmadı.
- Birleşimde tek kod çakışması `oturum/servis.ts`: kod hedefi Faz 1'in `kodHedefi` çözümünden gelir, gönderici kanalı seçer. E-posta göndericisi **veli kanalına göndermez** (karar 46: 13-17 yaş kodu e-postada tanımsız; aynı 401, neden `eposta_yok`). Test: `apps/api/test/eposta-kod.test.ts`.
- Kapsam dışı Faz 1 ürün işleri: Takvim "Ay" ve planlama, boş hücre tıklama + dolu sihirbaz, taslak "Yarım kalan dersiniz var", 1B uygunluk uyarısı, Etkilenenler "Arandı" işareti, öğrencinin kendi ekranında kalan hak toplamı, "Derse gir" ucu, veli arama tam telefon, Kurslar sayfalama.

## Açık (kullanıcıya ait)
- **Sunucuya 0016-0020 öncesi:** üretim veritabanı YEDEKSİZ (karar 45). Yedek konusunu yeniden sor, canlı veriye benzer yerel provada dene, `migrate.mjs down` canlıda kullanılmaz.
- **13-17 yaş öğrencinin kodu nereye gider** (karar 46 açık sorusu; şimdilik e-posta kanalında girişi reddedilir). KVKK ve cayma/iade hukuki görüşü. Alastyr hosting faturası (28 Kas; askıya alınırsa giriş kodları durur). QA güvenlik incelemesi (yetki, istemci adresi, başlıklar).
- Pilot tarihi ve ölçek, SMS sağlayıcısı (pilot için gerekmiyor), marka adı ve logo, B-25'in pilot öncesi yeniden değerlendirilmesi, dalın `main`/uzak depoya gönderilmesi. PLAN.md B-52 (yedek) ve SMS ibaresi lider onayıyla güncellenmeli (karar 45, 46).

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma. Sunucu sırları yalnız sunucuda `/opt/akademi/.env.production` (chmod 600); kullanıcı kendi terminalinde girer (`deploy/docker/eposta-ayarla.sh`, `ilk-yonetici.ts`).
- Sunucuda SSH yalnız anahtarla. Sunucuda `yap-*` kapsayıcılarına ve `/opt/yap-ozel-ders` dosyalarına dokunma; ana Caddy'ye yalnız `ops/sites/akademi.caddy` eklendi. Konsol `| { *` karakterlerini bozar; Ctrl+Alt+Del sunucuyu yeniden başlatır, basma. Sunucu güncellemesi `git archive` + scp + betik; imaj yeniden derlenmeden kod yansımaz.
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz. Faz 2 para akışıdır. Makine 6 GB: test paketlerini aynı anda koşma; vitest `--maxWorkers=1`; `tests/pg` ve `tests/guvenlik` `--test-concurrency=1` (pg önce `node tests/pg/sifirla.mjs`).
- **e2e öncesi `node scripts/test-db-sifirla.mjs akademi_test`** (branş birikimi). Dalgalı: oturum-pg/personel-pg 5 sn zaman aşımı, yonetim-pg idempotency; SPA gezinmede `ERR_ABORTED` (`ortak/dikey.ts` `git`).
- Bash heredoc'ta Türkçe ve ters eğik çizgi bozulabilir: dosyayı Write/Edit ile yaz. Salt okunur alt ajan yalnız çok okuma gerektiren işte; para/güvenlik/yetki/migrasyon koduna ajan yazmaz.

## Devir notu (23 Kas 2026, birleşim)
- **Yapıldı:** yayın dalındaki bekleyen ilk-yönetici işi commit edildi (cfa89dd); `yayin-faz1` açıldı, yayın dalı birleştirildi, `servis.ts` çakışması çözüldü, karar numaraları 42-46 yapıldı. Eski sunucu notu: 24 eski API testi `kullanici_aktif_telefon` kuralıyla kırıktı; Faz 1'deki 0016 tetikleyicisi bunu değiştirdi, birleşik dalda yeniden koşulup doğrulanmalı.
- **Canlı yedek alındı (23 Kas 2026 21:06 UTC):** sunucuda `/opt/akademi/yedek-once-0016/akademi-0015-20261123-210616.dump` (pg_dump -Fc, 141 KB, chmod 600, sha256 dosyası yanında; 29 tablo verisi, kullanıcı satırı canlı ile aynı 1=1). Sunucu dışına kopyalanmadı (kişisel veri); 0016-0020 başarıyla uygulanıp doğrulanınca silinmesi kullanıcı kararı. Geri yükleme: `docker exec -i akademi-db pg_restore -U akademi_migrate -d akademi --clean --if-exists < dosya` (boş/ayrı veritabanında önce dene).
- Prova yapıldı: `ekip/raporlar/17_migrasyon_0016_0020_prova.md` (0016-0020 sentetik 0015 verisinde sorunsuz, down+up denendi). **Sırada (eski):** birleşik dalda typecheck ve testler (oturum-pg, eposta-kod, ilk-yonetici-pg, tests/guvenlik, db:test); sonra sunucu için 0016-0020 provası ve yedek kararı; en son Faz 2 (0021-0024) ayrı kapıdan.
- Faz 2 hazırlığı (`faz-2-paket-odeme`) ayrı dalda ilerliyor, bu dala dokunulmadı.
