import { defineScreen, tembel } from "../../app/defineScreen";

/** Veri içe aktar (Faz 2 dilim 6, ekip/faz2/04). Görme/erişim `ogrenci.duzenle`; API ayrıca `finans.duzenle` ve yeniden doğrulama ister. */
export const iceAktarEkrani = defineScreen({
  id: "ice-aktar",
  baslik: "Veri içe aktar",
  yol: "/ice-aktar",
  izin: "ogrenci.duzenle",
  saglayici: tembel(() => import("./hooks"), "IceAktarSaglayici"),
  web: tembel(() => import("./web/IceAktarWeb"), "IceAktarWeb"),
  mobile: tembel(() => import("./mobile/IceAktarMobil"), "IceAktarMobil"),
});
