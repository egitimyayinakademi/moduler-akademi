import { defineScreen, tembel } from "../../app/defineScreen";

/** G-24..G-27 (ekip/faz1/04_p6_ogrenci_veli_kaydi.md). Görme: Süper, Yönetici, Planlama, Finans, Destek; yazma `ogrenci.duzenle` (Süper, Yönetici, Destek). */
export const ogrencilerEkrani = defineScreen({
  id: "ogrenciler",
  baslik: "Öğrenciler",
  yol: "/ogrenciler",
  altYollar: ["/ogrenciler/:id"],
  izin: "ogrenci.goruntule",
  saglayici: tembel(() => import("./hooks"), "OgrenciSaglayici"),
  web: tembel(() => import("./web/OgrencilerWeb"), "OgrencilerWeb"),
  mobile: tembel(() => import("./mobile/OgrencilerMobil"), "OgrencilerMobil"),
});
