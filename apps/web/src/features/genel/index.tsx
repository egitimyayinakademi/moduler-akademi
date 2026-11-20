import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Genel Bakış, personel iş listesi (G-22, ekip/faz1/03_ekranlar 14). Yönetim hesapları açılışı. Sorgudur: sayaç kutusu, worker, bildirim yok.
 * Kalem türleri izinle süzülür (sunucu); öğrenci hesabı kalemleri `ogrenci.duzenle` ile. "Dersi aç" şimdilik Dersler listesine gider.
 */
export const genelEkrani = defineScreen({
  id: "genel",
  baslik: "Genel Bakış",
  yol: "/genel",
  izin: "takvim.goruntule",
  saglayici: tembel(() => import("./hooks"), "GenelSaglayici"),
  web: tembel(() => import("./web/GenelWeb"), "GenelWeb"),
  mobile: tembel(() => import("./mobile/GenelMobil"), "GenelMobil"),
});
