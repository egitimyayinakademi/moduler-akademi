/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgBildirimDeposu } from "./bildirim-depo";
export { bildirimRotalariKaydet } from "./bildirim-rota";
export { IletimServisi } from "./iletim-servis";
export { epostaKanali, pushKimligi } from "./kanal-ayari";
export type { BildirimDeposu } from "./tipler";
