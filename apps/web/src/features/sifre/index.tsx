import { defineScreen, tembel } from "../../app/defineScreen";
import { SifreYenileSaglayici } from "../davet/hooks";
import { DavetMobil } from "../davet/mobile/DavetMobil";
import { DavetWeb } from "../davet/web/DavetWeb";
import { UnuttumMobil } from "./mobile/UnuttumMobil";
import { UnuttumSaglayici } from "./unuttum";
import { UnuttumWeb } from "./web/UnuttumWeb";

/** Oturum içinde şifre değiştirme. İzin aranmaz: herkes yalnız kendi şifresini değiştirir (kimlik oturumdan gelir). */
export const sifreEkrani = defineScreen({
  id: "sifre",
  baslik: "Şifremi değiştir",
  yol: "/sifre",
  izin: null,
  web: tembel(() => import("./web/SifreWeb"), "SifreWeb"),
  mobile: tembel(() => import("./mobile/SifreMobil"), "SifreMobil"),
});

/** Oturum yokken, giriş ekranındaki bağlantıdan. */
export const unuttumEkrani = defineScreen({
  id: "sifremi-unuttum",
  baslik: "Şifremi unuttum",
  yol: "/sifremi-unuttum",
  izin: null,
  kabuksuz: true,
  saglayici: UnuttumSaglayici,
  web: UnuttumWeb,
  mobile: UnuttumMobil,
});

/** Yönetimin verdiği tek kullanımlık bağlantı. Davetle aynı akış ve düzen: belirteç adresin parçasındadır (#), sunucu günlüğüne ve Referer'a düşmez. */
export const sifreYenileEkrani = defineScreen({
  id: "sifre-yenile",
  baslik: "Yeni şifre",
  yol: "/sifre-yenile",
  izin: null,
  kabuksuz: true,
  saglayici: SifreYenileSaglayici,
  web: DavetWeb,
  mobile: DavetMobil,
});
