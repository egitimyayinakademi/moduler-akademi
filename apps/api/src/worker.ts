import { resolve } from "node:path";
import { PgBoss } from "pg-boss";
import { havuzOlustur } from "./cekirdek/db";
import { gelistirmeOrtamiMi } from "./cekirdek/ortam";
import { pgDepolari } from "./depolar";
import { epostaKanali, IletimServisi, pushKimligi } from "./moduller/bildirim";
import { iyzicoOlustur, KartOdemeServisi } from "./moduller/paket";
import { isleriKur, OtomatikIsServisi } from "./moduller/zamanli";

/**
 * Worker süreci (CLAUDE.md: ayrı Node API + worker + pg-boss). API ile aynı kod tabanı, ayrı süreç: `pnpm worker`.
 * Kuyruk şeması (`pgboss`) ve kuyruklar migrasyon rolüyle bir kez kurulur (`pnpm kuyruk:kur`); worker uygulama rolüyle bağlanır ve DDL yapmaz.
 * Günlüğe yalnız süzülmüş hata yazılır (kişi verisi yok). Üretimde DATABASE_URL zorunlu.
 */
if (gelistirmeOrtamiMi()) {
  try { process.loadEnvFile(resolve(import.meta.dirname, "../../../.env.local")); } catch { /* dosya yok */ }
}
const gunluk = { error: (o: object, m: string) => console.error(m, o), info: (o: object, m: string) => console.info(m, o), warn: (o: object, m: string) => console.warn(m, o) };

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Veritabanı adresi yok (DATABASE_URL tanımlı değil)");
const sql = havuzOlustur({ enFazla: 5 });
const boss = new PgBoss({ connectionString: url, schema: "pgboss", migrate: false, createSchema: false, max: 3 });
boss.on("error", (e) => gunluk.error({ ad: e.name }, "pg-boss hatasi"));

const servis = new OtomatikIsServisi(sql, pgDepolari(sql), gunluk);
await boss.start();
// Pilot kararı (kullanıcı, 2026-11-27): otomatik iptal baştan AÇIK. Yalnız açıkça "0" ise kapanır.
const otomatikMinIptal = process.env.OTOMATIK_MIN_IPTAL !== "0";
const kart = new KartOdemeServisi(sql, pgDepolari(sql), iyzicoOlustur(), gunluk);
const iletim = new IletimServisi(sql, pushKimligi(), epostaKanali(), gunluk);
const bagli = await isleriKur(boss, servis, gunluk, { otomatikMinIptal, kart, iletim });
gunluk.info({ kuyruklar: bagli, otomatikMinIptal, disBildirim: iletim.acik }, "worker basladi");

let kapaniyor = false;
async function kapat() {
  if (kapaniyor) return;
  kapaniyor = true;
  await boss.stop({ graceful: true, timeout: 20_000 });
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void kapat());
process.on("SIGINT", () => void kapat());
