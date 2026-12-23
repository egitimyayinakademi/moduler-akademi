import { defineScreen, tembel } from "../../app/defineScreen";

/** Finans > Ödemeler (kararlar/18): karara bağlanmış ve bekleyen bütün satışlar, öğrenci seçilince öğrenci hesabı. Salt okunur. */
export const odemelerEkrani = defineScreen({
  id: "odemeler", baslik: "Ödemeler", yol: "/finans/odemeler", izin: "finans.goruntule",
  saglayici: tembel(() => import("./hooks"), "OdemelerSaglayici"),
  web: tembel(() => import("./web/OdemelerWeb"), "OdemelerWeb"),
  mobile: tembel(() => import("./mobile/OdemelerMobil"), "OdemelerMobil"),
});
