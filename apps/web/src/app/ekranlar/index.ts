/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { ayarlarEkrani } from "../../features/ayarlar";
import { davetEkrani } from "../../features/davet";
import { dersBulEkrani } from "../../features/dersbul";
import { denetimEkrani } from "../../features/denetim";
import { girisEkrani } from "../../features/giris";
import { kurslarEkrani } from "../../features/kurs";
import { ogrencilerEkrani } from "../../features/ogrenci";
import { ogretmenlerEkrani } from "../../features/ogretmen";
import { personelEkrani } from "../../features/personel";
import { randevularimEkrani } from "../../features/randevu";
import { velilerEkrani } from "../../features/veli";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [girisEkrani, davetEkrani, dersBulEkrani, randevularimEkrani, personelEkrani, kurslarEkrani, ogrencilerEkrani, ogretmenlerEkrani, velilerEkrani, ayarlarEkrani, denetimEkrani, menuEkrani] as const;
