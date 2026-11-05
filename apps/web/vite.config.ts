import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // API varsayılan portu: apps/api/src/server.ts. Vekil sayesinde çerez aynı kökenden gelir.
    proxy: { "/oturum": "http://127.0.0.1:3001" },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
