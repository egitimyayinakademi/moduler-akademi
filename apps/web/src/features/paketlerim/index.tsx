import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Paketlerim ve Ödemelerim (Faz 2 dilim 5, ekip/faz2/01 G9, çizim tasarim/faz2 bölüm 4). Öğrenci oturumu; veri yalnız kendi kayıtlarıdır (RLS).
 * Menüdeki "Ödemelerim" (/odemelerim) aynı ekrandır: ödemeler ve paketler tek sayfada, "ne yapmalıyım" satırı üstte.
 */
export const paketlerimEkrani = defineScreen({
  id: "haklarim",
  baslik: "Paketlerim ve Ödemelerim",
  yol: "/haklarim",
  altYollar: ["/odemelerim"],
  izin: "hak.kendi.goruntule",
  saglayici: tembel(() => import("./hooks"), "PaketlerimSaglayici"),
  web: tembel(() => import("./web/PaketlerimWeb"), "PaketlerimWeb"),
  mobile: tembel(() => import("./mobile/PaketlerimMobil"), "PaketlerimMobil"),
});
