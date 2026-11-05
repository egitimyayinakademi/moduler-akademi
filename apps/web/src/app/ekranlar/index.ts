/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { girisEkrani } from "../../features/giris";
import { randevularimEkrani } from "../../features/randevu";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [girisEkrani, randevularimEkrani, menuEkrani] as const;
