#!/usr/bin/env node
// Geliştirme başlatıcısı: API'yi NODE_ENV=development ile açar (Windows dahil; ek bağımlılık yok).
// Sunucu NODE_ENV'siz açılmaz ve .env.local bu değeri belirleyemez: geliştirme kararı bu betikte açıkça verilir.
// Ortamda başka bir NODE_ENV varsa EZİLMEZ: sunucu o değere göre davranır (örn. production ise açılmayı reddeder).
//   node apps/api/scripts/gelistir.mjs          tek süreç (.claude/launch.json)
//   node apps/api/scripts/gelistir.mjs --izle   dosya değişince yeniden başlatır (pnpm dev)
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(API, "src", "server.ts");

if (!process.env.NODE_ENV?.trim()) process.env.NODE_ENV = "development";

if (process.argv.includes("--izle")) {
  const cli = path.join(API, "node_modules", "tsx", "dist", "cli.mjs");
  const c = spawn(process.execPath, [cli, "watch", SERVER], { cwd: API, stdio: "inherit", env: process.env });
  for (const sinyal of ["SIGINT", "SIGTERM"]) process.on(sinyal, () => c.kill(sinyal));
  c.on("exit", (kod) => process.exit(kod ?? 1));
} else {
  // Ara süreç yok: bu süreci kapatmak API'yi de kapatır.
  await import(pathToFileURL(path.join(API, "node_modules", "tsx", "dist", "loader.mjs")).href);
  await import(pathToFileURL(SERVER).href);
}
