/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { randevularimEkrani } from "../../features/randevu";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [randevularimEkrani, menuEkrani] as const;
