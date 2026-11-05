import { createContext, useContext, useMemo, type ReactNode } from "react";
import { sahteRandevuDeposu, type RandevuDeposu } from "./data/randevuDeposu";

const Baglam = createContext<RandevuDeposu | null>(null);

export function RandevuDeposuSaglayici({ depo, children }: { depo?: RandevuDeposu; children: ReactNode }) {
  const deger = useMemo(() => depo ?? sahteRandevuDeposu(), [depo]);
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useRandevuDeposu(): RandevuDeposu {
  const d = useContext(Baglam);
  if (!d) throw new Error("RandevuDeposuSaglayici eksik");
  return d;
}
