/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { ayarlarEkrani } from "../../features/ayarlar";
import { davetEkrani } from "../../features/davet";
import { denetimEkrani } from "../../features/denetim";
import { girisEkrani } from "../../features/giris";
import { personelEkrani } from "../../features/personel";
import { randevularimEkrani } from "../../features/randevu";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [girisEkrani, davetEkrani, randevularimEkrani, personelEkrani, ayarlarEkrani, denetimEkrani, menuEkrani] as const;
