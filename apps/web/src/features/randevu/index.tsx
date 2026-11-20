import { defineScreen, tembel } from "../../app/defineScreen";

/** Randevularım (ekip/faz1/03_ekranlar 8): sahte depo kalktı, gerçek API (G-12, G-13, plan itirazı G-07). Öğrenci oturumu. */
export const randevularimEkrani = defineScreen({
  id: "randevularim",
  baslik: "Randevularım",
  yol: "/randevularim",
  izin: "randevu.kendi.goruntule",
  saglayici: tembel(() => import("./hooks"), "RandevularimSaglayici"),
  web: tembel(() => import("./web/RandevularimWeb"), "RandevularimWeb"),
  mobile: tembel(() => import("./mobile/RandevularimMobil"), "RandevularimMobil"),
});
