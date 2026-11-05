import { defineConfig } from "vitest/config";

// Sunucu ve gönderici yalnız açık development/test değerinde geliştirme davranışına izin verir: testler değeri açıkça sabitler.
export default defineConfig({
  test: { env: { NODE_ENV: "test" } },
});
