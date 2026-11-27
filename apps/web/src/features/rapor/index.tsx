import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Temel raporlar (Faz 3 dilim 3, ekip/faz3/03). Menüde Para grubunda "Raporlar" (/raporlar). Ders raporu `rapor.ders.goruntule`,
 * tahsilat raporu `rapor.finans.goruntule` ister; ekran ikisinden biriyle açılır, hangisi yoksa o sekme görünmez (API de 403 verir).
 */
export const raporlarEkrani = defineScreen({
  id: "raporlar",
  baslik: "Raporlar",
  yol: "/raporlar",
  izin: ["rapor.ders.goruntule", "rapor.finans.goruntule"],
  saglayici: tembel(() => import("./hooks"), "RaporSaglayici"),
  web: tembel(() => import("./web/RaporWeb"), "RaporWeb"),
  mobile: tembel(() => import("./mobile/RaporMobil"), "RaporMobil"),
});
