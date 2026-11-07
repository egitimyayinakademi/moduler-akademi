import { defineScreen, tembel } from "../../app/defineScreen";

/** denetim.oku: Süper yönetici ve Yönetici (karar 10). Gerekçe yalnız kayıt ayrıntısında görünür (karar 13). */
export const denetimEkrani = defineScreen({
  id: "denetim",
  baslik: "Denetim Kaydı",
  yol: "/denetim",
  izin: "denetim.oku",
  web: tembel(() => import("./web/DenetimWeb"), "DenetimWeb"),
  mobile: tembel(() => import("./mobile/DenetimMobil"), "DenetimMobil"),
});
