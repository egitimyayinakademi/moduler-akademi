/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgDuyuruDeposu } from "./duyuru-depo";
export { duyuruRotalariKaydet } from "./duyuru-rota";
export type { DuyuruDeposu } from "./tipler";
