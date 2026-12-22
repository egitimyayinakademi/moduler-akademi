import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Profilim (veli, öğrenci, öğretmen menüsünde). Yalnız okuma: kayıtlı iletişim bilgisi ve velide bağlı öğrenciler.
 * İzin aranmaz: herkes yalnız kendi bilgisini görür (kimlik oturumdan gelir). Değişikliği akademi yapar.
 */
export const profilEkrani = defineScreen({
  id: "profil",
  baslik: "Profilim",
  yol: "/profil",
  izin: null,
  web: tembel(() => import("./web/ProfilWeb"), "ProfilWeb"),
  mobile: tembel(() => import("./mobile/ProfilMobil"), "ProfilMobil"),
});
