/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgAranacaklarDeposu } from "./aranacaklar-depo";
export { aranacaklarRotalariKaydet } from "./aranacaklar-rota";
export type { AranacaklarDeposu } from "./tipler";
