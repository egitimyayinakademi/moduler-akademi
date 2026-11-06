import { defineScreen } from "../../app/defineScreen";
import { DavetSaglayici } from "./hooks";
import { DavetMobil } from "./mobile/DavetMobil";
import { DavetWeb } from "./web/DavetWeb";

/**
 * Oturumdan bağımsız, kabuksuz şifre belirleme ekranı. `/davet` yalnız SPA sayfasıdır, API'ye gitmez;
 * belirteç parçada (#) durduğu için sunucu günlüğüne ve Referer'a düşmez. API yol listesine eklenmez.
 */
export const davetEkrani = defineScreen({
  id: "davet",
  baslik: "Davet",
  yol: "/davet",
  izin: null,
  kabuksuz: true,
  saglayici: DavetSaglayici,
  web: DavetWeb,
  mobile: DavetMobil,
});
