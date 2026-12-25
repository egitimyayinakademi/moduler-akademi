/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgCocukDeposu } from "./cocuk-depo";
export { PgIceAktarimDeposu } from "./ice-aktarim-depo";
export { iceAktarimRotalariKaydet } from "./ice-aktarim-rota";
export { PgOgrenciDeposu } from "./ogrenci-depo";
export { ogrenciRotalariKaydet } from "./ogrenci-rota";
export type { CocukDeposu, IceAktarimDeposu, OgrenciDeposu } from "./tipler";
