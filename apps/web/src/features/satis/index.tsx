import { defineScreen, tembel } from "../../app/defineScreen";

/** Satış sihirbazı (Faz 2 dilim 5, ekip/faz2/01 G10). Yazma izni `paket.duzenle`; API ayrıca denetler. Satış hak vermez. */
export const satisEkrani = defineScreen({
  id: "satis",
  baslik: "Yeni satış",
  yol: "/satis/yeni",
  izin: "paket.duzenle",
  saglayici: tembel(() => import("./hooks"), "SatisSaglayici"),
  web: tembel(() => import("./web/SatisWeb"), "SatisWeb"),
  mobile: tembel(() => import("./mobile/SatisMobil"), "SatisMobil"),
});
