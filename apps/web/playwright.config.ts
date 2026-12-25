import { randomInt } from "node:crypto";
import { defineConfig } from "@playwright/test";
import { API_KOKU, API_PORT, testVeritabaniAdresi, WEB_KOKU, WEB_PORT } from "./e2e/ortam";

/**
 * Uçtan uca testler. Tarayıcı indirilmez: makinede kurulu olan kullanılır (varsayılan Edge, E2E_KANAL=chrome ile Chrome).
 * Sunucular kendi portlarında açılır, geliştirme sunucularına bağlanmaz; veritabanı YALNIZ akademi_test (ortam.ts denetler).
 * Tek işçi: 6 GB bellekli makine ve hız sınırı sayaçları paylaşılıyor.
 */
const KANAL = process.env.E2E_KANAL ?? "msedge";
// E2E_DERLEME=1: önceden derlenmiş dist, üretimdeki CSP ile sunulur (`pnpm build` sonrası). Yoksa geliştirme sunucusu.
testVeritabaniAdresi(); // adres yoksa ya da test veritabanı değilse sunucular açılmadan durur

/**
 * akademi_test başka test takımlarıyla paylaşılıyor ve giriş hız sınırı sayaçları (giris_ip) 127.0.0.1 üzerinde birikiyor.
 * Her çalıştırma kendi sahte istemci adresini kullanır: API yalnız bu koşumda vekile güvenir (TRUST_PROXY=loopback, api-baslat.mjs),
 * Vite X-Forwarded-For'u taşır. Sınır kuralı gevşemez, yalnız sayaç bu koşuma ayrılır. Adres RFC 2544 test aralığındandır.
 */
process.env.E2E_ISTEMCI_IP ??= `198.18.${randomInt(256)}.${randomInt(1, 255)}`;

export default defineConfig({
  outputDir: "./test-results",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/kurulum.ts",
  globalTeardown: "./e2e/sokum.ts",
  use: {
    baseURL: WEB_KOKU,
    channel: KANAL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    extraHTTPHeaders: { "X-Forwarded-For": process.env.E2E_ISTEMCI_IP! },
    // Şifre ve kod izlere geçmesin.
    trace: "off",
    video: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    // e2e/ortak: tek senaryo + sürücü, her yerleşimde koşar. Yerleşime özgü olanlar kendi dizininde.
    { name: "web", testDir: "./e2e", testMatch: /[\\/]e2e[\\/](web|ortak)[\\/].*\.spec\.ts$/, use: { viewport: { width: 1280, height: 800 } } },
    {
      name: "mobil",
      testDir: "./e2e",
      testMatch: /[\\/]e2e[\\/](mobil|ortak)[\\/].*\.spec\.ts$/,
      use: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
    {
      name: "mobil-yatay",
      testDir: "./e2e",
      testMatch: /[\\/]e2e[\\/](yatay|ortak)[\\/].*\.spec\.ts$/,
      use: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      name: "api",
      command: "node e2e/api-baslat.mjs",
      url: `${API_KOKU}/oturum/ben`,
      reuseExistingServer: false,
      timeout: 60_000,
      // Çıktı yalnız geçici günlüğe yazılır: doğrulama kodu test çıktısına düşmez.
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      name: "web",
      command: `node node_modules/vite/bin/vite.js ${process.env.E2E_DERLEME === "1" ? "preview " : ""}--host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_KOKU,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "ignore",
      stderr: "pipe",
      env: { AKADEMI_API_HEDEF: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
