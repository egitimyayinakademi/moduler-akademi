#!/usr/bin/env node
// Uçtan uca testlerin API süreci: apps/api/scripts/gelistir.mjs + akademi_test.
// Çıktı (geliştirme doğrulama kodları dahil) yalnız geçici günlüğe yazılır, ekrana basılmaz.
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const KOK = resolve(import.meta.dirname, "..", "..", "..");
const API_PORT = process.env.E2E_API_PORT ?? "3101"; // ortam.ts ile aynı
const WEB_KOKU = `http://127.0.0.1:${process.env.E2E_WEB_PORT ?? 5275}`;

const ham = readFileSync(join(KOK, ".env.local"), "utf8");
const adres = process.env.DATABASE_TEST_URL ?? /^DATABASE_TEST_URL=(.+)$/m.exec(ham)?.[1]?.trim();
if (!adres || !/_test$/.test(decodeURIComponent(new URL(adres).pathname))) {
  console.error("DATABASE_TEST_URL yerel bir *_test veritabanını göstermiyor: API açılmadı.");
  process.exit(1);
}

const calisma = join(tmpdir(), "akademi-e2e");
mkdirSync(calisma, { recursive: true });
const dekontlar = join(calisma, "dekont");
mkdirSync(dekontlar, { recursive: true });
const gunluk = createWriteStream(join(calisma, "api.log"), { flags: "a", mode: 0o600 });

// DATABASE_URL açıkça verilir: API .env.local'i okur ama var olan değeri ezmez, akademi_dev'e bağlanmaz.
const c = spawn(process.execPath, [join(KOK, "apps", "api", "scripts", "gelistir.mjs")], {
  cwd: join(KOK, "apps", "api"),
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
  env: { ...process.env, NODE_ENV: "development", DATABASE_URL: adres, PORT: API_PORT, HOST: "127.0.0.1", WEB_ORIGIN: WEB_KOKU, MOBIL_ORIGIN: "", TRUST_PROXY: "loopback", DEKONT_DIZIN: dekontlar },
});
c.stdout.pipe(gunluk);
c.stderr.pipe(gunluk);
c.on("exit", (kod) => process.exit(kod ?? 1));
for (const sinyal of ["SIGINT", "SIGTERM"]) process.on(sinyal, () => c.kill(sinyal));
