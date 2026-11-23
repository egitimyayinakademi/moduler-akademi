# Ekip özeti (tek sayfa, her büyük işten sonra güncellenir)

Son güncelleme: 2026-11-23 (devir notu, yayın). Çalışma düzeni: `ekip/PROTOKOL.md`. Proje kuralları: `CLAUDE.md`.

## Nerede ne var
| Konu | Dosya |
|---|---|
| Güncel plan (v5) | `PLAN.md` · mobil: `MOBIL_PLAN.md` |
| Kullanıcı onayları (madde 1-36) | `ekip/kararlar/04_kullanici_onaylari.md` (32-36: alan adı, sunucu, ortam, yedek, e-posta kodu) |
| **Yayın ve sunucu (Docker + Caddy)** | `deploy/README.md` (durum, kurulum, geri alma, denetim), `deploy/docker/` |
| Faz 1 tasarım (gereksinim, veri modeli, ekranlar) | `ekip/faz1/01..03` |
| Faz 1 lider kararları (L-1..L-24) | `ekip/kararlar/10_faz1_lider_kararlari.md` |
| Faz 1 çekirdek uç listesi | `ekip/kararlar/11_faz1_cekirdek.md` |
| Faz 1 "bitti" kapısı | `ekip/tartisma/faz1_qa-security-engineer.md` |
| Faz 0 QA sonucu | `ekip/raporlar/07_qa_faz0_son.md` (öncekiler 05, 06) |
| Yetki anahtarları, oturum, davet, ayar kararları | `ekip/kararlar/05..09` |
| Güncel arayüz prototipi | `tasarim/prototip-v3/` |
| Eski raporlar ve eski protokol | `arsiv/ekip/` |

## Durum
- **YAYINDA (23 Kas 2026): `https://online.yapozelders.com`.** Ortak sunucuda (Hosting Dünyam Cloud Server #2, Yapı Özel Ders ve Yayın Akademi ile) üç kapsayıcı: `akademi-web`, `akademi-api`, `akademi-db` (PostgreSQL 18). İlk Süper yönetici açıldı, e-posta kodlu giriş kullanıcı tarafından denendi ve çalışıyor. Ayrıntı `deploy/README.md` "Sunucu durumu".
- **DAL AYRIŞMASI (önce bunu çöz):** bu çalışma ağacının dalı (`claude/affectionate-hawking-4a7897`) 19 Kas tabanından (a361ab3) çıktı ve yalnız yayın işini taşıyor. `faz-1-ders-randevu` 47 commit ileride (Faz 1 kapısı kapandı, migrasyon 0020'ye kadar), `faz-2-paket-odeme` 55 commit ileride (0024'e kadar), `claude/p6-student-parent-registration-8786df` ayrı. **Sunucudaki sürüm migrasyon 0015'e kadar.** Aşağıdaki Faz 0/1 satırları 19 Kas tabanını yansıtır; güncel Faz 1 durumu için `faz-1-ders-randevu` dalındaki OZET.md'ye bak.
- Faz 0 bitti, QA onaylı. Ekip/ajan düzeni kaldırıldı (19 Kas 2026); tek oturum, kurallar CLAUDE.md "Çalışma biçimi".
- (19 Kas tabanı) Faz 1 kodlanıyordu: P1-P4, P5, P7, P9a+P9b bitti, P9 QA bulguları kapandı. P6/P10/P11 sırada görünüyordu; sonrası ilgili dalda ilerledi (migrasyon 0016-0020, karar 32-33).
- Bilinen dalgalı testler: oturum-pg/personel-pg 5 sn zaman aşımı, randevu-qa-pg performans eşiği. `tests/guvenlik/*` dosya dosya koşulur (400 sn sınır). 03 `TRUST_PROXY=true` reddi ve 12_sms S2 zamanlama kırmızı (Faz 1 ile ilgisiz).

## Açık (kullanıcıya ait)
- **Yayın öncesi:** Alastyr hosting faturası ödenmemiş görünüyordu (yaklaşan ödeme 28 Kas; hosting askıya alınırsa posta kutusu ve giriş kodları durur). Yedek yok (karar 35, risk kullanıcıda). 13-17 yaş öğrencinin kodu nereye gidecek (karar 19 e-posta kanalında tanımsız). KVKK ve cayma/iade hukuki görüşü. QA güvenlik incelemesi (yetki, istemci adresi, başlıklar).
- Pilot tarihi ve ölçek, veli alanları görünürlüğü (karar 09), muhasebe görüşü, marka adı ve logo. SMS sağlayıcısı artık pilot için gerekmiyor (karar 36), sonra düşünülür.

## Dikkat
- Parola, kod, belirteç ve bağlantı adreslerini sohbete, rapora, günlüğe yazma. Sunucu sırları yalnız sunucuda `/opt/akademi/.env.production` (chmod 600); kullanıcı kendi terminalinde girer (`deploy/docker/eposta-ayarla.sh`, `ilk-yonetici.ts`).
- Sunucuda SSH yalnız anahtarla; mevcut kullanıcı anahtarı çalışıyor. SSH anahtarı ekleme, parola girişi ve güvenlik ayarı kullanıcının işi. Sunucuda `yap-*` kapsayıcılarına ve `/opt/yap-ozel-ders` dosyalarına dokunma (canlı siteler); ana Caddy'ye yalnız `ops/sites/akademi.caddy` eklendi.
- Konsol (Hosting Dünyam web konsolu) `| { * ` gibi karakterleri bozar; Ctrl+Alt+Del düğmesi sunucuyu yeniden başlatır, basma.
- Ödeme ve finans akışlarına dokunmadan önce etkisini yaz. Makine 6 GB: test paketlerini aynı anda koşma.

## Devir notu (23 Kas 2026)
- Yapıldı (kanıt: commit 24bd295, c1381e8, 3694fe0): DNS `online` A kaydı (Squarespace); sunucu salt okunur incelendi (Docker 29, Caddy 2.11, disk/bellek yeterli, büyütme gerekmedi); `deploy/` Docker + Caddy olarak yazıldı; Caddy 2.11.9 ile `validate` ve 30 yönlendirme denemesi geçti; sunucuya kuruldu (imajlar, PostgreSQL 18.6, migrasyon 0001-0015, yetkiler); giriş kodu e-postayla (nodemailer, SMTP `bildirim@yapozelders.com` Alastyr, SPF/DKIM uygun); yayına alındı (HTTPS, tek HSTS, JSON yolu 401, `/saglik` 404, diğer siteler etkilenmedi). Kararlar 32-36 işlendi.
- Commit BEKLİYOR (ilk yönetici): `apps/api/src/oturum/ilk-yonetici.ts`, `apps/api/scripts/ilk-yonetici.ts` (QA B-53 kapandı; 11 PG testi geçti), `apps/api/test/ilk-yonetici-pg.test.ts`, `oturum/index.ts`, `deploy/docker/eposta-ayarla.sh` (alanları ayrı soran sürüm), `deploy/README.md`, karar belgesi. Sunucudaki kod bu hâliyle çalışıyor.
- Yarım/bilinmeyen: tam API paketinde 24 eski test kırık (DB kuralı `kullanici_aktif_telefon` eski test verileriyle çelişiyor; oturum-pg 2, pg.test.ts, aktor-pg, personel-pg, randevu-pg). Değişiklikten önceki commit'te de aynı (oturum-pg için kanıtlandı, kalanı kök neden aynı). Etkileşimli betik parola sorma kısmı yerelde TTY olmadığı için sınanmadı, sunucuda gerçek kullanıcı denedi, çalıştı.
- Bekleyen kararlar: bkz. "Açık". PLAN.md B-52 (yedek) ve SMS ibaresi lider onayıyla güncellenmeli (karar 35, 36), PLAN.md'ye dokunulmadı.
- Sıradaki tek adım: **önce bekleyen değişiklikleri commit et, sonra dalları birleştirme planını kullanıcıyla netleştir** (yayın dalı + `faz-1-ders-randevu`, gerekirse `faz-2-paket-odeme`). Çakışma beklentisi: (a) karar numaraları: bu dalın 32-36'sı ile `faz-1`in 32 (K-2 hedef değişimi) ve 33 (B-25) çakışır, birleştirirken 34'ten sonrasına yeniden numarala; (b) `deploy/README.md` (burada Docker+Caddy, orada eski Nginx), `.env.example`, `apps/api/src/oturum/*` (burada e-posta kanalı). (c) Karar 36'nın açık sorusu (13-17 yaş kodu) `faz-1`deki P6/K-2 çalışmasıyla birlikte ele alınmalı (karar 32 orada "Veli kod hedefini değiştiren işlemler").
- **Sunucuya yeni migrasyon uygulamadan önce:** üretim veritabanı YEDEKSİZ (karar 35). 0016-0020 ve sonrası migrasyonlar tek yönlü veri değiştirebilir; uygulamadan önce kullanıcıya yedek konusunu yeniden sor, geri alma planı yaz.
- Dikkat: sunucu güncellemesi `git archive` (ya da çalışma ağacından tar) + scp + betik deseniyle yapıldı (`/opt/akademi`, `docker compose -f deploy/docker/compose.prod.yaml --env-file /opt/akademi/.env.production`); web ve API imajı yeniden derlenmeden kod sunucuya yansımaz. Disk %74 (9,9 GB boş), derleme önbelleği temizliği onaya bağlı.
- Başlangıç mesajı: "ekip/OZET.md dosyasını oku, bekleyen değişiklikleri commit et ve yayın dalını `faz-1-ders-randevu` ile nasıl birleştireceğimizi (karar numaraları, migrasyon 0016-0020, yedeksiz üretim riski) planla."
