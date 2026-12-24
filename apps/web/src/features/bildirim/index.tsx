import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Bildirim merkezi (Faz 3 dilim 1, ekip/faz3/01). Menüde tüm hesap türlerinde "Bildirimler" (/bildirimler). İzin aranmaz: herkes yalnız KENDİ bildirimini görür (API + RLS).
 * Üstte bildirimin uygulama dışındaki yolları (bu cihaz, e-posta; 0040, kararlar/22) açılıp kapatılır; sunucuda kapalı kanal çizilmez.
 */
export const bildirimEkrani = defineScreen({
  id: "bildirimler",
  baslik: "Bildirimler",
  yol: "/bildirimler",
  izin: null,
  saglayici: tembel(() => import("./hooks"), "BildirimSaglayici"),
  web: tembel(() => import("./web/BildirimWeb"), "BildirimWeb"),
  mobile: tembel(() => import("./mobile/BildirimMobil"), "BildirimMobil"),
});
