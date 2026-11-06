import { defineConfig } from "vitest/config";

// Sunucu ve gönderici yalnız açık development/test değerinde geliştirme davranışına izin verir: testler değeri açıkça sabitler.
export default defineConfig({
  // Dosyalar sırayla: akademi_test ortak; son Süper yönetici testi tüm Süper rollerini kapatır, paralel dosyayla yarışırdı. Makine 6 GB.
  test: { env: { NODE_ENV: "test" }, fileParallelism: false },
});
