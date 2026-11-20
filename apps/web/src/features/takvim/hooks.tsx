import { createContext, useContext, useState, type ReactNode } from "react";
import { bugunTR, gunEkle } from "@akademi/shared";
import { apiGet } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { gunAnahtar } from "../../shared/tarih";
import { dersApi, type OturumGorunumu } from "../ders/api";

const sema: Sema<OturumGorunumu> = { safeParse: (v) => (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" && typeof (v as { baslangicAt?: unknown }).baslangicAt === "string" ? { success: true, data: v as OturumGorunumu } : { success: false }) };

export type Gorunum = "hafta" | "gun";
export interface Filtre { ogretmenId: string; tur: "" | "bireysel" | "grup"; durum: string }
export const FILTRE_BOS: Filtre = { ogretmenId: "", tur: "", durum: "" };

/** Takvim ve Planlama (yönetim, salt okunur; planlama sihirbazı sonraki dilim). Sürükle-bırak yok. Süre/eylem kararı sunucudan (L-18). */
function useTakvimCekirdek() {
  const cevrimici = useCevrimici();
  const bugun = bugunTR();
  const [odak, setOdak] = useState(bugun);
  const [gorunum, setGorunum] = useState<Gorunum>("hafta");
  const [filtre, setFiltre] = useState<Filtre>(FILTRE_BOS);
  const [seciliId, setSeciliId] = useState<string | null>(null);

  const sorgu = gorunum === "hafta" ? `hafta=${odak}` : `gun=${odak}`;
  const liste = useSorgu(`ders-oturumlari?takvim=${sorgu}`, (s) =>
    apiGet<{ kesildi?: unknown }>(`/ders-oturumlari?${sorgu}`, s).then((y) => {
      if (!y || typeof y !== "object") throw new ApiHata("BILINMEYEN");
      return { oturumlar: listeCoz<OturumGorunumu>(sema, y, "oturumlar"), kesildi: y.kesildi === true };
    }));
  const tumu = liste.veri?.oturumlar ?? [];
  const ogretmenler = [...new Map(tumu.map((o) => [o.ogretmenId, o.ogretmenAd])).entries()].map(([id, ad]) => ({ id, ad })).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const gorunen = tumu.filter((o) => (!filtre.ogretmenId || o.ogretmenId === filtre.ogretmenId) && (!filtre.tur || o.tur === filtre.tur) && (!filtre.durum || o.durum === filtre.durum));
  const secili = tumu.find((o) => o.id === seciliId);
  const randevular = useSorgu(seciliId ? `ders-oturumlari/${seciliId}/randevular` : null, (s) => dersApi.randevular(seciliId!, s));
  const adim = gorunum === "hafta" ? 7 : 1;

  return {
    cevrimici, baglantiYok: liste.baglantiYok || !cevrimici, liste, bugun, odak, gorunum, gorunumYaz: (g: Gorunum) => { setGorunum(g); setSeciliId(null); },
    onceki: () => { setOdak((o) => gunEkle(o, -adim)); setSeciliId(null); }, sonraki: () => { setOdak((o) => gunEkle(o, adim)); setSeciliId(null); }, bugunGit: () => { setOdak(bugun); setSeciliId(null); },
    gunSec: (g: string) => { setOdak(g); setGorunum("gun"); setSeciliId(null); },
    filtre, filtreYaz: (k: Partial<Filtre>) => setFiltre((f) => ({ ...f, ...k })), filtreTemizle: () => setFiltre(FILTRE_BOS), filtreli: JSON.stringify(filtre) !== JSON.stringify(FILTRE_BOS),
    tumu, gorunen, ogretmenler, secili, seciliId, sec: setSeciliId, randevular,
    bugunMu: (g: string) => g === bugun, gunOturumlari: (g: string) => gorunen.filter((o) => gunAnahtar(o.baslangicAt) === g),
  };
}

export type TakvimCekirdek = ReturnType<typeof useTakvimCekirdek>;
const Baglam = createContext<TakvimCekirdek | null>(null);
export function TakvimSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useTakvimCekirdek()}>{children}</Baglam.Provider>;
}
export function useTakvim(): TakvimCekirdek {
  const t = useContext(Baglam);
  if (!t) throw new Error("TakvimSaglayici eksik");
  return t;
}
