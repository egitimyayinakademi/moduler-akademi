import { defineScreen, tembel } from "../../app/defineScreen";

/** Randevular, yönetim (ekip/faz1/03_ekranlar 6): öğrenciye göre liste ve iptal. Görme `randevu.goruntule`, yazma `randevu.duzenle`. */
export const randevularEkrani = defineScreen({
  id: "randevular",
  baslik: "Randevular",
  yol: "/randevular",
  izin: "randevu.goruntule",
  saglayici: tembel(() => import("./hooks"), "RandevularSaglayici"),
  web: tembel(() => import("./web/RandevularWeb"), "RandevularWeb"),
  mobile: tembel(() => import("./mobile/RandevularMobil"), "RandevularMobil"),
});
