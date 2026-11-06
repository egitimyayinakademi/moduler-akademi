import { defineScreen } from "../../app/defineScreen";
import { DenetimMobil } from "./mobile/DenetimMobil";
import { DenetimWeb } from "./web/DenetimWeb";

/** denetim.oku henüz hiçbir role bağlı değil (kullanıcı kararı bekliyor): menü öğesi ve rota izinle kapalı kalır. */
export const denetimEkrani = defineScreen({
  id: "denetim",
  baslik: "Denetim Kaydı",
  yol: "/denetim",
  izin: "denetim.oku",
  web: DenetimWeb,
  mobile: DenetimMobil,
});
