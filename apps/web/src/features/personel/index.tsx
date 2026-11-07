import { defineScreen, tembel } from "../../app/defineScreen";

/** Yalnız Süper yönetici (karar 12). "Personel" ve "Ayarlar" ayrı menü kalemidir. */
export const personelEkrani = defineScreen({
  id: "personel",
  baslik: "Personel",
  yol: "/personel",
  izin: "personel.goruntule",
  saglayici: tembel(() => import("./hooks"), "PersonelSaglayici"),
  web: tembel(() => import("./web/PersonelWeb"), "PersonelWeb"),
  mobile: tembel(() => import("./mobile/PersonelMobil"), "PersonelMobil"),
});
