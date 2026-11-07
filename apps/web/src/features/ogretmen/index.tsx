import { defineScreen, tembel } from "../../app/defineScreen";

/** G-02. Görme Süper, Yönetici, Planlama, Destek (karar 16); yazma Süper, Yönetici, Planlama (karar 26). Uygunluk 1B. */
export const ogretmenlerEkrani = defineScreen({
  id: "ogretmenler",
  baslik: "Öğretmenler",
  yol: "/ogretmenler",
  altYollar: ["/ogretmenler/:id"],
  izin: "ogretmen.goruntule",
  saglayici: tembel(() => import("./hooks"), "OgretmenSaglayici"),
  web: tembel(() => import("./web/OgretmenlerWeb"), "OgretmenlerWeb"),
  mobile: tembel(() => import("./mobile/OgretmenlerMobil"), "OgretmenlerMobil"),
});
