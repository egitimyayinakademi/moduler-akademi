/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export type { YasalDeposu } from "./tipler";
export { PgYasalDeposu } from "./yasal-depo";
export { yasalMetinRotalariKaydet } from "./yasal-metin-rota";
