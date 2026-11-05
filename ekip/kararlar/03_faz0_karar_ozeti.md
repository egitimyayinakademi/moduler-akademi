# Faz 0 — Tur 3: lider kararları ve kullanıcı onayı bekleyenler

Kaynak: `ekip/raporlar/01_*.md` (Tur 1) ve `ekip/tartisma/02_*.md` (Tur 2). Tartışma 3. turla kapandı.

## A. Lider kararı (ekip kapsamı, plan metnini değiştirmez)
| # | Karar | Gerekçe |
|---|---|---|
| 1 | Para tipi `bigint` kuruş | Backend + data + product aynı görüşte |
| 2 | Hak defteri yalnız-ekleme (append-only); türler: data-architect'in kümesi + `aktarim_cikis/giris` + `acilis`. "Ayırma/tüketim" ayrımı yok | Product geri çekti; randevuda düşüm zaten ayırmadır |
| 3 | İade tabanı = ödenen net tutar (liste fiyatı değil), paket bazlı, yuvarlama farkı son iadeye | Data + product + backend |
| 4 | Kuyruk/outbox: pg-boss (Redis yok) | Windows'ta Docker/Redis yok, tek bağımlılık, aynı transaction |
| 5 | Hesap türü 4 (yönetici/öğretmen/öğrenci/veli) + personel rolleri yönetici alt şablonu; `kullanici_rol` çoktan çoğa; menü/yetki izin anahtarına bağlı | PLAN'daki 8 rol ile 4 tür çelişkisi çözülür |
| 6 | Şema kaynağı düz SQL migrasyon (`db/migrations`, up/down + veri etkisi notu); RLS yalnız çocuk ve finans tablolarında ikinci kilit | Data + backend |
| 7 | Hassas işlemde tek `reauth()` sözleşmesi: web şifre/kod, mobil biyometri; `403 YENIDEN_DOGRULAMA_GEREKLI` | Frontend + QA + UI/UX |
| 8 | İade ve hak düzeltmede talep eden ≠ onaylayan (dört göz) | QA + product + backend |
| 9 | Para/hak/bildirim üreten işlemde "geri al" değil onay özeti + önizleme | UI/UX |
| 10 | Hata ve WhatsApp metni istemciden/şablondan; sunucu hata kodu + parametre döner | UI/UX + backend |
| 11 | Yönetim menüsü 14 → ~10; "Ürün kararları", "Durum örnekleri", "Rol değiştir (demo)" üründen çıkar | UI/UX + product |
| 12 | Kısmi ödeme MVP'de yok; TCKN/VKN MVP'de saklanmaz | Product + data |
| 13 | Pilotta bile WAL/PITR yedek, TLS, sır yönetimi, hafif izleme (Loki/Grafana/tam Sentry yok) | DevOps + QA + product |
| 14 | Web ve mobil kabul ölçütleri ayrı; QA kapısı MVP-A için ertelenemez; 3 kademeli CI (PR / gece / sürüm öncesi) | QA + DevOps |
| 15 | MOBIL_PLAN'daki bayat "açık karar" maddeleri (koyu tema, çevrimdışı kapsam, 13 yaş altı) PLAN'a göre güncellenecek | Product + QA |

## B. Kullanıcı onayı bekliyor (PLAN/MOBIL_PLAN metnini veya bütçeyi etkiler)
1. **Tam doğum tarihi** (PLAN "doğum yılı" diyor; 13/18 yaş sınırı için yetmiyor). 4 uzman aynı görüşte.
2. **Teknoloji yığını:** PLAN'daki Next.js [ÖNERİ] yerine Vite + React + TS SPA, ayrı Node API (Fastify veya Hono) ve worker, pnpm monorepo. Gerekçe: Capacitor statik paket ister. Web'de çerez, mobilde belirteç.
3. **K1 — öğrenci iptalinde "iade" anlamı:** önerilen yorum hak iadesidir (ana eylem "Hakkımı geri ver"); para iadesi ayrı talep.
4. **İade formülü ve cayma/iade hukuku** (çoklu paket, indirim; hukuk [DOĞRULA]).
5. **İptal kuralı çelişkisi:** "iptal yapılamaz" ile "hak düşer". Öneri: süre dışı iptal reddedilir, yoklamada gelmeyen için hak düşer.
6. **MVP kesimi:** MVP-A (Faz 0-2, pilot) / MVP-B (Faz 3-4) bölünmesi, pilot tarihi ve ölçek, ödemeden önce yer tutma MVP-A'da mı.
7. **Maliyet/altyapı:** RPO 15 dk / RTO 2 saat hedefi; ücretli kalemler (VPS, alan adı, Apple/Google D-U-N-S hesapları, iOS için macOS CI); WhatsApp/SMS kotası.
8. **İkili onay eşik tutarı** ve muhasebe/hukuk konuları.

## C. Sıradaki adım (onaydan sonra)
Faz 0 uygulaması: monorepo iskeleti, tasarım jetonları (mavisiz), PostgreSQL yerel kurulum (WinGet/resmî yükleyici), geçici test ortamı, "Randevularım" dikey dilimi (web + mobil ayrı) ve QA kabul testleri.
