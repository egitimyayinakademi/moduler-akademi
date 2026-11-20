import { defineScreen, tembel } from "../../app/defineScreen";

/** Ders Bul ve randevu alma (ekip/faz1/03_ekranlar 7). Öğrenci oturumu; hak satırı salt okunur (L-15). */
export const dersBulEkrani = defineScreen({
  id: "ders-bul",
  baslik: "Ders Bul",
  yol: "/ders-bul",
  izin: "randevu.kendi.olustur",
  saglayici: tembel(() => import("./hooks"), "DersBulSaglayici"),
  web: tembel(() => import("./web/DersBulWeb"), "DersBulWeb"),
  mobile: tembel(() => import("./mobile/DersBulMobil"), "DersBulMobil"),
});
