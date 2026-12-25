# Akademi platformu

Özel ders akademisi için web + mobil (PWA/Capacitor) yönetim platformu. Ürün ve teknik plan: [PLAN.md](PLAN.md), mobil: [MOBIL_PLAN.md](MOBIL_PLAN.md). Ekip çalışma kuralları: [CLAUDE.md](CLAUDE.md).

> Durum: Faz 0 (temel) kodlaması. Üretim ortamı (VPS) yok; yalnızca yerel geliştirme.

## Gereksinimler
| Araç | Sürüm | Not |
|---|---|---|
| Node.js | 24 veya üstü | `node -v` |
| pnpm | 12.30.1 | `package.json` içindeki `packageManager` ile sabit; `corepack enable` veya `npm i -g pnpm@12.30.1` |
| git | güncel | |
| PostgreSQL | **ileride** (17 veya 18, tek ana sürüm) | Henüz kurulu değil. Kurulum: [ekip/raporlar/03_windows_postgres_kurulum.md](ekip/raporlar/03_windows_postgres_kurulum.md). Docker kullanılmıyor. |

PostgreSQL olmadan da çalışır: şema testleri gömülü PostgreSQL (PGlite) ile koşar.

## Kurulum
```
pnpm install
cp .env.example .env.local     # Windows PowerShell: Copy-Item .env.example .env.local
```
`.env.local` git'e girmez. Sır değerlerini (parola, anahtar) yalnızca kendi makinenizde doldurun; depoya, sohbete, rapora yazmayın.

## Komutlar
| Komut | Ne yapar |
|---|---|
| `pnpm dev:web` | Web arayüzünü başlatır (Vite) |
| `pnpm dev:api` | API'yi başlatır |
| `pnpm typecheck` | Tüm paketlerde tip denetimi |
| `pnpm test` | apps/ ve packages/ testleri |
| `pnpm db:test` | Migrasyonları PGlite üzerinde sınar (up, down, hak defteri kuralları) |
| `pnpm db:migrate status` | Uygulanan ve bekleyen migrasyonlar (`DATABASE_URL` gerekir, gerçek PostgreSQL) |
| `pnpm db:migrate up [--to 0003]` | Bekleyen migrasyonları sırayla uygular |
| `pnpm db:migrate down --steps 1 --yes` | Son migrasyonu geri alır. **Yıkıcıdır**; yerel olmayan veritabanı için ek `--izin-uzak` ister |

Migrasyon çalıştırırken migrasyon rolünün bağlantısını kullanın (PowerShell): `$env:DATABASE_URL = "<DATABASE_MIGRATE_URL değeri>"; pnpm db:migrate up`.

## Klasör haritası
```
apps/web          Vite + React + TypeScript arayüz (web, PWA, Capacitor ile aynı kod)
apps/api          Node API (Fastify) ve worker; `src/cekirdek` + `src/moduller/<ad>` (kurallar: ekip/kararlar/23)
packages/shared   Ortak Zod şemaları ve tipler
db/migrations     Düz SQL migrasyonlar: NNNN_ad.up.sql / NNNN_ad.down.sql (başta veri etkisi notu)
db/test           Migrasyon testleri (PGlite, node --test)
scripts           migrate.mjs ve yardımcı betikler
tasarim           Prototipler (güncel: prototip-v3)
ekip              Raporlar, tartışmalar, kararlar (bkz. aşağısı)
arsiv             Yedek; silme/yeniden adlandırma yok
.github/workflows CI (PR: tip, birim, API, güvenlik, sır taraması; birleşince ayrıca uçtan uca). Dağıtım adımı yok.
```

## Veritabanı kuralları (özet)
- Şemanın tek kaynağı `db/migrations/*.sql`. Uygulanmış bir migrasyon dosyası **değiştirilmez**; yeni numara eklenir (çalıştırıcı sha256 farkını yakalar).
- Her migrasyonun `up` ve `down` dosyası olur; ikisinin başında **veri etkisi notu** bulunur.
- Hak defteri ve denetim kaydı yalnız-ekleme: UPDATE/DELETE/TRUNCATE tetikleyici ile engellenir; düzeltme ters satırla yapılır. Bakiye `paket.hak_bakiye` görünümünden hesaplanır.
- Tutarlar `bigint` kuruş. TCKN/VKN saklanmaz. Öğrenci doğum tarihi (`date`) zorunludur; yaş sınıfı `kisi.yas_sinifi()` ile hesaplanır.
- Kimlikler şimdilik `gen_random_uuid()` (uuid v7 PostgreSQL 18 `uuidv7()` ile; sürüm sabitlenince geçilir).
- PGlite testi rol/yetki (GRANT/REVOKE), gerçek eşzamanlılık ve RLS'yi sınayamaz; bunlar gerçek PostgreSQL kurulunca ayrıca doğrulanır.

## Ekip çalışma düzeni
Bu proje bir AI yazılım ekibiyle yürütülür; kurallar [CLAUDE.md](CLAUDE.md) ve [ekip/PROTOKOL.md](ekip/PROTOKOL.md) içindedir.
- Akış: Gereksinim, tasarım, teknik değerlendirme, kodlama, test, onay, teslim. "Bitti" onayı QA'dadır.
- Kayıt yerleri: `ekip/raporlar/`, `ekip/tartisma/`, `ekip/kararlar/`.
- Dosya sahipliği: her görevin tek sorumlusu vardır; aynı dosyada eşzamanlı yazma yok. `db/`, `scripts/`, `.github/` sahibi data-architect + devops-engineer; `apps/` ve `packages/` backend/frontend.
- PLAN.md ve MOBIL_PLAN.md lider onayı olmadan değişmez; `[KARAR]` maddeleri kullanıcıya aittir.
- Küçük, test edilebilir değişiklikler; başarısız test gizlenmez; git commit lider onayıyla.
- Tasarım tercihi: mavi/turkuaz yok; web ve mobil ayrı tasarlanır.
