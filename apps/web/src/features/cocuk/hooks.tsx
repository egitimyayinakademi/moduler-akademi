import { createContext, useContext, useState, type ReactNode } from "react";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { cocukApi } from "./api";

/** Web ve mobil görünümün üstünde: seçili çocuk yerleşim değişince ve ekranlar arası geçişte korunur. */
function useCocukCekirdek() {
  const cevrimici = useCevrimici();
  const liste = useSorgu("cocuklarim", cocukApi.cocuklar);
  const cocuklar = liste.veri?.cocuklar ?? [];
  const [secili, setSecili] = useState<string | null>(null);
  const cocuk = cocuklar.find((c) => c.id === secili) ?? cocuklar[0] ?? null;
  return { cevrimici, liste, cocuklar, cocuk, cocukSec: setSecili };
}
type Cekirdek = ReturnType<typeof useCocukCekirdek>;
const Baglam = createContext<Cekirdek | null>(null);

export function CocukSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useCocukCekirdek()}>{children}</Baglam.Provider>;
}
export function useCocuk(): Cekirdek {
  const b = useContext(Baglam);
  if (!b) throw new Error("CocukSaglayici yok");
  return b;
}

/** Seçili çocuğun yaklaşan ya da geçmiş dersleri. */
export function useCocukProgrami(kapsam: "yaklasan" | "gecmis") {
  const { cocuk } = useCocuk();
  return useSorgu(cocuk ? `cocuk-program?id=${cocuk.id}&kapsam=${kapsam}` : null, (s) => cocukApi.program(cocuk!.id, kapsam, s));
}
export function useCocukOdemeleri() {
  const { cocuk } = useCocuk();
  return useSorgu(cocuk ? `cocuk-odemeler?id=${cocuk.id}` : null, (s) => cocukApi.odemeler(cocuk!.id, s));
}
