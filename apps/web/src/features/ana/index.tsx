import { defineScreen, tembel } from "../../app/defineScreen";

/**
 * Öğrencinin açılış ekranı (kararlar/16): sıradaki ders ve derse katılma, kalan hak, bekleyen ödeme. Yeni uç yok; Randevularım ve Paketlerim
 * ekranlarının sorgularını paylaşır. Öğretmenin açılışı `/bugun` (karar 31), velininki `/cocuk-genel`.
 */
export const anaEkrani = defineScreen({
  id: "ana",
  baslik: "Ana Sayfam",
  yol: "/ana",
  izin: "randevu.kendi.goruntule",
  web: tembel(() => import("./web/AnaWeb"), "AnaWeb"),
  mobile: tembel(() => import("./mobile/AnaMobil"), "AnaMobil"),
});
