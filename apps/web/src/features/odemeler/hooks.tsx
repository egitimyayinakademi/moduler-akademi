import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { finansApi } from "../finans/api";
import { ogrenciApi } from "../ogrenci/api";
import type { SatisSuzgeci } from "./model";

/** Ödeme geçmişi ve öğrenci hesabı: yalnız okur. Seçili öğrenci adreste tutulur (`?ogrenci=`), öğrenci sayfasından doğrudan açılır. */
function useOdemelerCekirdek() {
  const cevrimici = useCevrimici();
  const [p, setP] = useSearchParams();
  const ogrenciId = p.get("ogrenci") || null;
  const [durum, setDurum] = useState<SatisSuzgeci>("");
  const [ara, setAra] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => { const t = setTimeout(() => setUygulanan(ara.trim()), 250); return () => clearTimeout(t); }, [ara]);
  const sorgu = useSorgu(`finans-odemeler?durum=${durum}&ogrenci=${ogrenciId ?? ""}`, (s) => finansApi.gecmis({ durum, ogrenciId }, s));
  // Öğrenci ya da süzgeç değişince önceki kişinin tutarları gösterilmez.
  const liste = sorgu.eski ? { ...sorgu, veri: undefined, yukleniyor: !sorgu.hata } : sorgu;
  const adlar = useSorgu("finans-ogrenciler", finansApi.ogrenciAdlari);
  const adaylar = useSorgu(uygulanan.length >= 2 ? `ogrenciler?ara=${uygulanan}` : null, (s) => ogrenciApi.listele(uygulanan, s));
  const [secilenAd, setSecilenAd] = useState<string | null>(null);
  const sec = (id: string | null, ad: string | null) => { setSecilenAd(ad); setAra(""); setP(id ? { ogrenci: id } : {}, { replace: true }); };
  return {
    cevrimici, liste, durum, durumYaz: setDurum, ara, araYaz: setAra, adaylar: uygulanan.length >= 2 ? adaylar.veri : undefined,
    ogrenciId, ogrenciAd: ogrenciId ? (adlar.veri?.[ogrenciId] ?? secilenAd ?? "Öğrenci") : null, sec, adDe: (id: string) => adlar.veri?.[id] ?? "Öğrenci",
  };
}
type Cekirdek = ReturnType<typeof useOdemelerCekirdek>;
const Baglam = createContext<Cekirdek | null>(null);
export function OdemelerSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useOdemelerCekirdek()}>{children}</Baglam.Provider>;
}
export function useOdemeler(): Cekirdek {
  const b = useContext(Baglam);
  if (!b) throw new Error("OdemelerSaglayici yok");
  return b;
}
