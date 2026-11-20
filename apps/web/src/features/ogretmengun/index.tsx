import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Öğretmen: Bugün, Program, Geçmiş (ekip/faz1/03_ekranlar 9, 10). Üç ekran tek görünüm çifti ve tek sağlayıcı paylaşır; yoklama işaretleri geçişte korunur.
 * Ders sayfası `/bugun/:id`, `/program/:id`, `/gecmis/:id`. Öğretmen telefon, veli, paket, ödeme, doğum tarihi görmez.
 */
const ortak = {
  izin: "oturum.kendi.goruntule",
  saglayici: tembel(() => import("./hooks"), "OgretmenGunSaglayici"),
  web: tembel(() => import("./web/OgretmenGunWeb"), "OgretmenGunWeb"),
  mobile: tembel(() => import("./mobile/OgretmenGunMobil"), "OgretmenGunMobil"),
} as const;

export const bugunEkrani = defineScreen({ id: "bugun", baslik: "Bugün", yol: "/bugun", altYollar: ["/bugun/:id"], ...ortak });
export const programEkrani = defineScreen({ id: "program", baslik: "Program", yol: "/program", altYollar: ["/program/:id"], ...ortak });
export const gecmisEkrani = defineScreen({ id: "gecmis", baslik: "Geçmiş dersler", yol: "/gecmis", altYollar: ["/gecmis/:id"], ...ortak });
