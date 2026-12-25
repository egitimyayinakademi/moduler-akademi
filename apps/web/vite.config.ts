import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { KABUK_ILKESI } from "./pwa/ilke.ts";
import { swEklentisi } from "./pwa/swEklentisi.ts";
import { vekilAyarlari } from "./pwa/vekil.ts";

// API varsayılan portu: apps/api/src/server.ts. Vekil sayesinde çerez aynı kökenden gelir.
// Uçtan uca testler kendi API sürecine bağlanır (AKADEMI_API_HEDEF); geliştirme API'sine dokunmaz.
const API_HEDEF = process.env.AKADEMI_API_HEDEF ?? "http://127.0.0.1:3001";

export default defineConfig({
  plugins: [react(), swEklentisi()],
  server: {
    port: 5173,
    proxy: vekilAyarlari(API_HEDEF),
  },
  preview: {
    headers: { "Content-Security-Policy": KABUK_ILKESI },
    proxy: vekilAyarlari(API_HEDEF),
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    // P4-B3: 6 GB makinede paralel işçiyle personel.test.tsx 5 sn'yi aşıyordu. Hâlâ takılırsa: `pnpm --filter web exec vitest run --maxWorkers=1`.
    testTimeout: 15000,
    include: ["src/**/*.test.{ts,tsx}", "pwa/**/*.test.ts"],
  },
});
