import { defineScreen } from "../../app/defineScreen";
import { RandevularimMobil } from "./mobile/RandevularimMobil";
import { RandevularimWeb } from "./web/RandevularimWeb";

export const randevularimEkrani = defineScreen({
  id: "randevularim",
  baslik: "Randevularım",
  yol: "/randevularim",
  izin: "randevu.kendi.goruntule",
  web: RandevularimWeb,
  mobile: RandevularimMobil,
});
