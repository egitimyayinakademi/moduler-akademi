import { defineScreen, tembel } from "../../app/defineScreen";

/** Finans > İade ve düzeltme (Faz 2 dilim 5, ekip/faz2/03). Görme `finans.goruntule`; talep/onay/tamamlama düğmeleri izne göre, asıl denetim API ve DB'de. */
export const iadeEkrani = defineScreen({
  id: "iade",
  baslik: "İade ve düzeltme",
  yol: "/finans/iade",
  izin: "finans.goruntule",
  saglayici: tembel(() => import("./hooks"), "IadeSaglayici"),
  web: tembel(() => import("./web/IadeWeb"), "IadeWeb"),
  mobile: tembel(() => import("./mobile/IadeMobil"), "IadeMobil"),
});
