/** Modülün dışa açık yüzü: başka modüller yalnız buradan içe aktarır (test/modul-sinirlari.test.ts). */
export { PgBeklemeDeposu } from "./bekleme-depo";
export { PgDersOturumuDeposu } from "./ders-oturumu-depo";
export { dersOturumuRotalariKaydet } from "./ders-oturumu-rota";
export { dersRotalariKaydet } from "./ders-rota";
export { PgIsListesiDeposu } from "./is-listesi-depo";
export { isListesiRotalariKaydet } from "./is-listesi-rota";
export { PgOgretmenDeposu } from "./ogretmen-depo";
export { PgOgretmenDersDeposu } from "./ogretmen-ders-depo";
export { ogretmenDersRotalariKaydet } from "./ogretmen-ders-rota";
export { randevuBaglantisi } from "./randevu-baglantisi";
export { PgRandevuDeposu } from "./randevu-depo";
export { randevuRotalariKaydet } from "./randevu-rota";
export { RandevuServisi } from "./randevu-servis";
export { ayarSayisi, randevulariTelafiyeAl, telafiGunSayisi } from "./telafi";
export type { BeklemeDeposu, DersOturumuDeposu, IsListesiDeposu, OgretmenDeposu, OgretmenDersDeposu, RandevuDeposu } from "./tipler";
export { yerTutmaSupurucusuBaslat } from "./yer-tutma-supurucu";
