import { defineScreen, tembel } from "../../app/defineScreen";

/** Toplu duyuru (0036, kararlar/18). Görme `bildirim.goruntule`, gönderme `bildirim.duzenle`. Alıcı duyuruyu Bildirimler ekranında okur. */
export const duyurularEkrani = defineScreen({
  id: "duyurular", baslik: "Duyurular", yol: "/duyurular", izin: "bildirim.goruntule",
  saglayici: tembel(() => import("./hooks"), "DuyuruSaglayici"),
  web: tembel(() => import("./web/DuyuruWeb"), "DuyuruWeb"),
  mobile: tembel(() => import("./mobile/DuyuruMobil"), "DuyuruMobil"),
});
