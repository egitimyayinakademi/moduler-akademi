import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { ogrenciApi } from "../ogrenci/api";

/** Arama metni görünümün üstünde yaşar: yerleşim değişince korunur. Finans yalnız adla arar; maske sunucudan gelir (`veliKaydiniFiltrele`). */
function useVeliCekirdek() {
  const cevrimici = useCevrimici();
  const [arama, setArama] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setUygulanan(arama.trim()), 250);
    return () => clearTimeout(t);
  }, [arama]);
  const liste = useSorgu(`veliler?ara=${uygulanan}`, (s) => ogrenciApi.veliler(uygulanan, s));
  return { cevrimici, arama, aramaYaz: setArama, liste, baglantiYok: liste.baglantiYok || !cevrimici };
}

export type VeliCekirdek = ReturnType<typeof useVeliCekirdek>;
const Baglam = createContext<VeliCekirdek | null>(null);

export function VeliSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useVeliCekirdek()}>{children}</Baglam.Provider>;
}

export function useVeliler(): VeliCekirdek {
  const v = useContext(Baglam);
  if (!v) throw new Error("VeliSaglayici eksik");
  return v;
}
