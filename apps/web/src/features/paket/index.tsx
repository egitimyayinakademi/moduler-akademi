import { defineScreen, tembel } from "../../app/defineScreen";

/** Paketler ve Ücretler (Faz 2, ekip/faz2/01 G1). Görme `paket.goruntule`; yazma düğmeleri `paket.duzenle` ile açılır (API de ayrıca denetler). */
export const paketlerEkrani = defineScreen({
  id: "paketler",
  baslik: "Paketler ve Ücretler",
  yol: "/paketler",
  izin: "paket.goruntule",
  saglayici: tembel(() => import("./hooks"), "PaketSaglayici"),
  web: tembel(() => import("./web/PaketlerWeb"), "PaketlerWeb"),
  mobile: tembel(() => import("./mobile/PaketlerMobil"), "PaketlerMobil"),
});
