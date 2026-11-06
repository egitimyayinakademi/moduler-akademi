import { defineScreen } from "../../app/defineScreen";
import { PersonelSaglayici } from "./hooks";
import { PersonelMobil } from "./mobile/PersonelMobil";
import { PersonelWeb } from "./web/PersonelWeb";

/** Yalnız Süper yönetici (karar 12). "Personel" ve "Ayarlar" ayrı menü kalemidir. */
export const personelEkrani = defineScreen({
  id: "personel",
  baslik: "Personel",
  yol: "/personel",
  izin: "personel.goruntule",
  saglayici: PersonelSaglayici,
  web: PersonelWeb,
  mobile: PersonelMobil,
});
