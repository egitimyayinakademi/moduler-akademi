import { defineScreen } from "../../app/defineScreen";
import { AydinlatmaMobil } from "./mobile/AydinlatmaMobil";
import { AydinlatmaWeb } from "./web/AydinlatmaWeb";

/** KVKK aydınlatma metni (PLAN 13; kararlar/17). Girişsiz de okunur: giriş, davet ve Profilim buraya bağlanır. */
export const aydinlatmaEkrani = defineScreen({
  id: "aydinlatma",
  baslik: "Kişisel verilerin korunması",
  yol: "/aydinlatma",
  izin: null,
  kabuksuz: true,
  web: AydinlatmaWeb,
  mobile: AydinlatmaMobil,
});
