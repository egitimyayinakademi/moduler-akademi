import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useOturum } from "../../app/oturum";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { raporApi } from "./api";
import { aralikGecerli, gorunenRaporlar, hazirAralik, type Hazir, type RaporTuru } from "./model";

/** Web ve mobil görünümün üstünde: seçili rapor ve aralık yerleşim değişince kaybolmaz. */
function useRaporCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const turler = useMemo(() => gorunenRaporlar(kullanici.izinler), [kullanici.izinler]);
  const [secilen, setSecilen] = useState<RaporTuru | null>(null);
  const tur: RaporTuru | null = secilen && turler.includes(secilen) ? secilen : (turler[0] ?? null);
  const [hazir, setHazir] = useState<Hazir | null>("hafta");
  const [aralik, setAralik] = useState(() => hazirAralik("hafta"));
  const gecerli = aralikGecerli(aralik.bas, aralik.bit);

  const anahtar = (t: RaporTuru) => (tur === t && gecerli ? `rapor-${t}?bas=${aralik.bas}&bit=${aralik.bit}` : null);
  const ders = useSorgu(anahtar("ders"), (s) => raporApi.ders(aralik.bas, aralik.bit, s));
  const finans = useSorgu(anahtar("finans"), (s) => raporApi.finans(aralik.bas, aralik.bit, s));

  return {
    turler, tur, tureGit: setSecilen, cevrimici, gecerli, aralik, hazir,
    hazirSec: (h: Hazir) => { setHazir(h); setAralik(hazirAralik(h)); },
    aralikYaz: (bas: string, bit: string) => { setHazir(null); setAralik({ bas, bit }); },
    ders, finans,
  };
}

type Cekirdek = ReturnType<typeof useRaporCekirdek>;
const Baglam = createContext<Cekirdek | null>(null);

export function RaporSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useRaporCekirdek()}>{children}</Baglam.Provider>;
}

export function useRapor(): Cekirdek {
  const b = useContext(Baglam);
  if (!b) throw new Error("RaporSaglayici yok");
  return b;
}
