import { defineScreen, tembel } from "../../app/defineScreen";

/** G-01. Yetki Süper, Yönetici, Planlama (karar 26). Okuma ucu `takvim.goruntule` sihirbaz içindir; bu ekran yönetim ekranıdır. */
export const kurslarEkrani = defineScreen({
  id: "kurslar",
  baslik: "Kurslar ve Branşlar",
  yol: "/kurslar",
  altYollar: ["/kurslar/:bransId"],
  izin: "kurs.duzenle",
  saglayici: tembel(() => import("./hooks"), "KursSaglayici"),
  web: tembel(() => import("./web/KurslarWeb"), "KurslarWeb"),
  mobile: tembel(() => import("./mobile/KurslarMobil"), "KurslarMobil"),
});
