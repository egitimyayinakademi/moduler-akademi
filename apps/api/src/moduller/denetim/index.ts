/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgDenetimDeposu } from "./denetim-depo";
export { denetimRotalariKaydet } from "./denetim-rota";
export type { DenetimDeposu } from "./tipler";
