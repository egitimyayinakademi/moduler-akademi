import type { ReactNode } from "react";
import { DersBulSaglayici, type DersBulKaynagi } from "../dersbul/hooks";
import { randevuApi } from "../randevu/api";
import type { CocukOzeti } from "./api";
import { CocukSaglayici, useCocuk } from "./hooks";

const randevusuYonetilen = (c: CocukOzeti) => c.randevuAlabilir;

function Kaynak({ children }: { children: ReactNode }) {
  const id = useCocuk().cocuk?.id ?? null;
  const kaynak: DersBulKaynagi = {
    kimin: "cocuk",
    ...(id ? { cocukId: id } : {}),
    anahtar: id ? `cocuk-ders-bul?id=${id}` : null,
    getir: (s) => randevuApi.cocukDersBul(id!, s),
    al: (oturumId, basliklar) => randevuApi.cocukRandevuAl(id!, oturumId, basliklar),
    haftalar: (oturumId, s) => randevuApi.haftalar(id, oturumId, s),
    bekle: (oturumId, beklemede) => randevuApi.bekle(id, oturumId, beklemede),
    gecersiz: ["cocuk-ders-bul", "cocuk-program"],
  };
  return <DersBulSaglayici kaynak={kaynak}>{children}</DersBulSaglayici>;
}

/** Velinin Ders bul ekranı: öğrencinin çekirdeği, seçili çocuğun uçlarıyla. Yalnız 13 yaş altı çocuklar listelenir. */
export function CocukDersBulSaglayici({ children }: { children: ReactNode }) {
  return <CocukSaglayici yalniz={randevusuYonetilen}><Kaynak>{children}</Kaynak></CocukSaglayici>;
}
