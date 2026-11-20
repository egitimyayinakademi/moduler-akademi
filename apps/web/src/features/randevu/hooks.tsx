import { createContext, useContext, useState, type ReactNode } from "react";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { randevuApi, type Kapsam, type RandevuGorunumu } from "./api";
import { IPTAL_BASARI, ITIRAZ_BASARI } from "./model";

export type Adim = "ayrinti" | "iptal" | "itiraz";
export interface Sonuc { tamam: boolean; mesaj: string }

/** Görünümlerin üstünde yaşar: yerleşim değişince seçim ve adım korunur. Veri yalnız bellekte (L-17). */
function useRandevularimCekirdek() {
  const cevrimici = useCevrimici();
  const [kapsam, setKapsam] = useState<Kapsam>("yaklasan");
  const liste = useSorgu(`randevularim?kapsam=${kapsam}`, (s) => randevuApi.randevularim(kapsam, s));
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [adim, setAdim] = useState<Adim>("ayrinti");
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);

  const iptalYaz = useYazma((g: { id: string; tur: "iptal" | "itiraz" }, ek) => (g.tur === "iptal" ? randevuApi.iptal(g.id, ek.basliklar) : randevuApi.planItirazi(g.id, ek.basliklar)), { idempotent: true, gecersiz: ["randevularim", "ders-bul"] });

  const secili: RandevuGorunumu | undefined = liste.veri?.randevular.find((r) => r.id === seciliId);

  async function iptalEt(tur: "iptal" | "itiraz") {
    if (!secili) return;
    try {
      await iptalYaz.calistir({ id: secili.id, tur });
      setSonuc({ tamam: true, mesaj: tur === "iptal" ? IPTAL_BASARI : ITIRAZ_BASARI });
      setSeciliId(null);
      setAdim("ayrinti");
    } catch (e) {
      // Sunucu reddi (süre geçti, durum değişti): aynı metin, liste yenilenir, adım kapanır.
      gecersizKil("randevularim");
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
      setAdim("ayrinti");
    }
  }

  return {
    cevrimici, liste, baglantiYok: liste.baglantiYok || !cevrimici,
    kapsam, kapsamDegistir: (k: Kapsam) => { setKapsam(k); setSeciliId(null); setAdim("ayrinti"); },
    secili, seciliId,
    sec: (id: string) => { setSeciliId(id); setAdim("ayrinti"); setSonuc(null); },
    kapat: () => { setSeciliId(null); setAdim("ayrinti"); },
    adim, adimAc: (a: Adim) => { setAdim(a); setSonuc(null); iptalYaz.niyetiBitir(); },
    sonuc, sonucuKapat: () => setSonuc(null),
    iptalEt, mesgul: iptalYaz.mesgul,
  };
}

export type RandevularimCekirdek = ReturnType<typeof useRandevularimCekirdek>;
const Baglam = createContext<RandevularimCekirdek | null>(null);

export function RandevularimSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useRandevularimCekirdek()}>{children}</Baglam.Provider>;
}

export function useRandevularim(): RandevularimCekirdek {
  const r = useContext(Baglam);
  if (!r) throw new Error("RandevularimSaglayici eksik");
  return r;
}
