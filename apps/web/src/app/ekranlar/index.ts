/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { ayarlarEkrani } from "../../features/ayarlar";
import { denetimEkrani } from "../../features/denetim";
import { girisEkrani } from "../../features/giris";
import { randevularimEkrani } from "../../features/randevu";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [girisEkrani, randevularimEkrani, ayarlarEkrani, denetimEkrani, menuEkrani] as const;
