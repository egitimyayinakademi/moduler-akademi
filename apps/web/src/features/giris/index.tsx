import { defineScreen } from "../../app/defineScreen";
import { GirisMobil } from "./mobile/GirisMobil";
import { GirisWeb } from "./web/GirisWeb";

/** Kabuğun dışında çizilir: oturum yokken hangi adreste olunursa olsun bu ekran görünür. */
export const girisEkrani = defineScreen({
  id: "giris",
  baslik: "Giriş",
  yol: "/giris",
  izin: null,
  kabuksuz: true,
  web: GirisWeb,
  mobile: GirisMobil,
});
