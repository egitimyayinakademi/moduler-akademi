import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Veli paneli (Faz 3 dilim 4, ekip/faz3/04). Üç ekran tek görünüm çifti ve tek sağlayıcı paylaşır (seçili çocuk geçişte korunur):
 * Ders programı, Katılım ve geçmiş, Ödemeler. Yalnız okuma. Kullanıcı kararı: veli program, devam ve ödeme DURUMUNU görür.
 * Yollar öğretmen ekranlarıyla (/program) çakışmasın diye `cocuk-` önekli; veli bildirimlerinin bağlantıları da bunlardır.
 */
const ortak = {
  saglayici: tembel(() => import("./hooks"), "CocukSaglayici"),
  web: tembel(() => import("./web/CocukWeb"), "CocukWeb"),
  mobile: tembel(() => import("./mobile/CocukMobil"), "CocukMobil"),
} as const;

export const cocukProgramEkrani = defineScreen({ id: "cocuk-program", baslik: "Ders programı", yol: "/cocuk-program", izin: "cocuk.randevu.goruntule", ...ortak });
export const cocukKatilimEkrani = defineScreen({ id: "cocuk-katilim", baslik: "Katılım ve geçmiş", yol: "/cocuk-katilim", izin: "cocuk.randevu.goruntule", ...ortak });
export const cocukOdemeEkrani = defineScreen({ id: "cocuk-odemeler", baslik: "Ödemeler", yol: "/cocuk-odemeler", izin: "odeme.cocuk.goruntule", ...ortak });
/** Velinin açılış ekranı (kararlar/16). `/genel` yönetimin iş listesidir, veliye kapalıdır. */
export const cocukGenelEkrani = defineScreen({
  id: "cocuk-genel", baslik: "Genel Bakış", yol: "/cocuk-genel", izin: "cocuk.goruntule", saglayici: ortak.saglayici,
  web: tembel(() => import("./web/CocukGenelWeb"), "CocukGenelWeb"),
  mobile: tembel(() => import("./mobile/CocukGenelMobil"), "CocukGenelMobil"),
});
