import { defineScreen, tembel } from "../../app/defineScreen";

/** Finans > Bekleyenler (Faz 2 dilim 5, ekip/faz2/01 G12). Görme `finans.goruntule`; onay/ret düğmeleri API'de `finans.duzenle` ister. */
export const finansEkrani = defineScreen({
  id: "finans",
  baslik: "Finans",
  yol: "/finans",
  izin: "finans.goruntule",
  saglayici: tembel(() => import("./hooks"), "FinansSaglayici"),
  web: tembel(() => import("./web/FinansWeb"), "FinansWeb"),
  mobile: tembel(() => import("./mobile/FinansMobil"), "FinansMobil"),
});
