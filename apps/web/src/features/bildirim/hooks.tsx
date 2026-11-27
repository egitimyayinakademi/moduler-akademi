import { createContext, useContext, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { bildirimApi, type BildirimGorunumu } from "./api";

/** Web ve mobil görünümün üstünde yaşar: yerleşim değişince yüklenen "daha eski" sayfalar kaybolmaz. */
function useBildirimCekirdek() {
  const cevrimici = useCevrimici();
  const ilk = useSorgu("bildirimlerim", (s) => bildirimApi.liste(null, s));
  const [eski, setEski] = useState<{ liste: BildirimGorunumu[]; sonraki: string | null } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const git = useNavigate();
  const okunduYaz = useYazma((id: string) => bildirimApi.okundu(id), { gecersiz: ["bildirimlerim"] });
  const hepsiYaz = useYazma(() => bildirimApi.tumunuOkundu(), { gecersiz: ["bildirimlerim"] });
  const daha = useYazma((oncesi: string) => bildirimApi.liste(oncesi), {});

  const bildirimler = [...(ilk.veri?.bildirimler ?? []), ...(eski?.liste ?? [])];
  const sonraki = eski ? eski.sonraki : (ilk.veri?.sonraki ?? null);

  /** Okunmamışı işaretler (başarısız olsa da bağlantı açılır), varsa ilgili ekrana götürür. */
  async function ac(b: BildirimGorunumu) {
    setHata(null);
    if (!b.okunduAt) {
      try { await okunduYaz.calistir(b.id); } catch (e) { setHata(yazmaHataMetni(e)); }
    }
    if (b.hedefYol) git(b.hedefYol);
  }
  async function hepsiniOkunduYap() {
    setHata(null);
    try { await hepsiYaz.calistir(undefined as never); setEski(null); } catch (e) { setHata(yazmaHataMetni(e)); }
  }
  async function dahaGetir() {
    if (!sonraki) return;
    setHata(null);
    try {
      const y = await daha.calistir(sonraki);
      setEski({ liste: [...(eski?.liste ?? []), ...y.bildirimler], sonraki: y.sonraki });
    } catch (e) { setHata(yazmaHataMetni(e)); }
  }
  function yenile() { setEski(null); gecersizKil("bildirimlerim"); }

  return {
    cevrimici, ilk, bildirimler, sonraki, okunmamis: ilk.veri?.okunmamisSayisi ?? 0, hata,
    ac, hepsiniOkunduYap, dahaGetir, yenile, mesgul: okunduYaz.mesgul || hepsiYaz.mesgul, dahaMesgul: daha.mesgul,
  };
}

export type BildirimCekirdek = ReturnType<typeof useBildirimCekirdek>;
const Baglam = createContext<BildirimCekirdek | null>(null);

export function BildirimSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useBildirimCekirdek()}>{children}</Baglam.Provider>;
}

export function useBildirimler(): BildirimCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("BildirimSaglayici eksik");
  return k;
}
