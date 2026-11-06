import { defineScreen } from "../../app/defineScreen";
import { DenetimMobil } from "./mobile/DenetimMobil";
import { DenetimWeb } from "./web/DenetimWeb";

/** denetim.oku: Süper yönetici ve Yönetici (karar 10). Gerekçe yalnız kayıt ayrıntısında görünür (karar 13). */
export const denetimEkrani = defineScreen({
  id: "denetim",
  baslik: "Denetim Kaydı",
  yol: "/denetim",
  izin: "denetim.oku",
  web: DenetimWeb,
  mobile: DenetimMobil,
});
