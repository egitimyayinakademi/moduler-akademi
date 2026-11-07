import { defineScreen, tembel } from "../../app/defineScreen";

export const ayarlarEkrani = defineScreen({
  id: "ayarlar",
  baslik: "Ayarlar",
  yol: "/ayarlar",
  izin: "ayar.goruntule",
  web: tembel(() => import("./web/AyarlarWeb"), "AyarlarWeb"),
  mobile: tembel(() => import("./mobile/AyarlarMobil"), "AyarlarMobil"),
});
