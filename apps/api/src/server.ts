import { resolve } from "node:path";
import { havuzOlustur } from "./cekirdek/db";
import { guvenilirVekilCoz, kokenListesi } from "./cekirdek/guvenlik";
import { PgIdempotencyDeposu } from "./cekirdek/idempotency-depo";
import { gelistirmeOrtamiMi } from "./cekirdek/ortam";
import { buildApp } from "./app";
import { pgDepolari } from "./depolar";
import { yerTutmaSupurucusuBaslat } from "./moduller/ders";
import { epostaKodGondericiOlustur, kodGondericiOlustur } from "./moduller/kimlik";
import { iyzicoOlustur } from "./moduller/paket";

// Karar .env.local okunmadan verilir: dosya NODE_ENV'i belirleyemez (ortamda zaten varsa ezmez, yoksa bakılmaz).
// Yalnız açık development/test: kök .env.local okunur. Diğer her değer (tanımsız dahil) üretim sayılır.
const uretim = !gelistirmeOrtamiMi();
if (!uretim) {
  try { process.loadEnvFile(resolve(import.meta.dirname, "../../../.env.local")); } catch { /* dosya yok */ }
}

// Pilot kanalı e-posta (karar 46): SMTP_URL + EPOSTA_GONDEREN verilmişse kod e-postayla gider (geliştirmede de).
// İkisi de yoksa: gerçek sağlayıcı yok, development/test dışında gönderici hata fırlatır ve sunucu AÇILMAZ.
const gonderici = epostaKodGondericiOlustur() ?? kodGondericiOlustur();
// Oturumlar veritabanında: DATABASE_URL yoksa adres içermeyen hatayla durur (adres hiçbir zaman loglanmaz).
const sql = havuzOlustur();

const app = await buildApp({
  log: true,
  depolar: pgDepolari(sql, { dekontDizin: process.env.DEKONT_DIZIN }),
  // GEÇİCİ ACİL DURUM (2026-12-14): GIRIS_KODU_KAPALI=1 ise giriş kodu istenmez, yalnız parola. E-posta düzelince kaldırılır.
  oturum: { gonderici, sql, ayarlar: { kodAdimiKapali: process.env.GIRIS_KODU_KAPALI === "1" } },
  idempotencyDeposu: new PgIdempotencyDeposu(sql),
  uretim,
  hsts: uretim,
  // Geliştirmede web iki porttan biriyle açılır: vite varsayılanı (5173) ve .claude/launch.json (5175).
  webKokenleri: kokenListesi(process.env.WEB_ORIGIN?.trim() || (uretim ? "" : "http://localhost:5173,http://localhost:5175")),
  mobilKokenleri: kokenListesi(process.env.MOBIL_ORIGIN ?? ""),
  guvenilirVekil: guvenilirVekilCoz(process.env.TRUST_PROXY, uretim),
  // iyzico anahtarları yoksa kartla ödeme kapalı (ekranda düğme çıkmaz). GENEL_ADRES: iyzico geri dönüşünün herkese açık kökeni.
  kartOdeme: { saglayici: iyzicoOlustur(), genelAdres: process.env.GENEL_ADRES?.trim() || undefined },
});
// Ödemeden önce yer tutma süre sonu (karar 04/34): pg-boss kurulana kadar API sürecinde dakikada bir; iş DB işlevinde.
if (process.env.GIRIS_KODU_KAPALI === "1") app.log.warn("GIRIS_KODU_KAPALI=1: giriş kodu adımı KAPALI, yalnız parola ile oturum açılıyor (geçici)");
const supurucu = yerTutmaSupurucusuBaslat(sql, app.log);
app.addHook("onClose", async () => { supurucu.durdur(); await sql.end({ timeout: 5 }); });
for (const sinyal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinyal, () => { void app.close().then(() => process.exit(0)); });
}
await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? "127.0.0.1" });
