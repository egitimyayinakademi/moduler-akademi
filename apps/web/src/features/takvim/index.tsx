import { defineScreen, tembel } from "../../app/defineScreen";

/** Takvim ve Planlama (ekip/faz1/03_ekranlar 1, 1A): Hafta/Gün, süzgeç, ders ayrıntısı. Görme `takvim.goruntule`. Planlama sihirbazı ve Ay (1B) sonraki dilim. */
export const takvimEkrani = defineScreen({
  id: "takvim",
  baslik: "Takvim ve Planlama",
  yol: "/takvim",
  izin: "takvim.goruntule",
  saglayici: tembel(() => import("./hooks"), "TakvimSaglayici"),
  web: tembel(() => import("./web/TakvimWeb"), "TakvimWeb"),
  mobile: tembel(() => import("./mobile/TakvimMobil"), "TakvimMobil"),
});
