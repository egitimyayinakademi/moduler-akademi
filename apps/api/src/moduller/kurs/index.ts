/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgKursDeposu } from "./kurs-depo";
export { KursServisi } from "./kurs-servis";
export type { KursDeposu, KursKaydi } from "./tipler";
