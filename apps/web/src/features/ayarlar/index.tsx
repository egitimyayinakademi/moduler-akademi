import { defineScreen } from "../../app/defineScreen";
import { AyarlarMobil } from "./mobile/AyarlarMobil";
import { AyarlarWeb } from "./web/AyarlarWeb";

export const ayarlarEkrani = defineScreen({
  id: "ayarlar",
  baslik: "Ayarlar",
  yol: "/ayarlar",
  izin: "ayar.goruntule",
  web: AyarlarWeb,
  mobile: AyarlarMobil,
});
