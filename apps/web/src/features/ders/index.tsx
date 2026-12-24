import { defineScreen, tembel } from "../../app/defineScreen";

/** Dersler (ekip/faz1/03_ekranlar 3): oturum listesi ve ayrıntı. Görme `takvim.goruntule` (5 personel rolü), yazma `takvim.duzenle` (Süper, Yönetici, Planlama). */
export const derslerEkrani = defineScreen({
  id: "dersler",
  baslik: "Dersler",
  yol: "/dersler",
  izin: "takvim.goruntule",
  saglayici: tembel(() => import("./saglayici"), "DerslerSaglayici"),
  web: tembel(() => import("./web/DerslerWeb"), "DerslerWeb"),
  mobile: tembel(() => import("./mobile/DerslerMobil"), "DerslerMobil"),
});
