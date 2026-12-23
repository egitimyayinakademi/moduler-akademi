import { defineScreen, tembel } from "../../app/defineScreen";

/** Öğrencinin ödevleri (0034, kararlar/18). Veli aynı listeyi `/cocuk-odevler` ekranında görür; ders ayrıntısındaki bölüm `DersOdevi`. */
export const odevlerimEkrani = defineScreen({
  id: "odevlerim", baslik: "Ödevlerim", yol: "/odevlerim", izin: "randevu.kendi.goruntule",
  web: tembel(() => import("./web/OdevlerimWeb"), "OdevlerimWeb"),
  mobile: tembel(() => import("./mobile/OdevlerimMobil"), "OdevlerimMobil"),
});
