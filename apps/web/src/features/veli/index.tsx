import { defineScreen, tembel } from "../../app/defineScreen";

/** 03_ekranlar 20.2. Süper, Yönetici, Destek, Finans (karar 16, 28). Ayrı veli detayı ve ekleme yok: veli öğrenci kaydından bağlanır. */
export const velilerEkrani = defineScreen({
  id: "veliler",
  baslik: "Veliler",
  yol: "/veliler",
  izin: "veli.goruntule",
  saglayici: tembel(() => import("./hooks"), "VeliSaglayici"),
  web: tembel(() => import("./web/VelilerWeb"), "VelilerWeb"),
  mobile: tembel(() => import("./mobile/VelilerMobil"), "VelilerMobil"),
});
