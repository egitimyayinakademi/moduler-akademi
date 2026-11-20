import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { izinVarMi, useOturum } from "../../app/oturum";
import { apiGet, apiPost } from "../../shared/api";
import { hataMetniDan } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import type { PersonelRandevuGorunumu } from "../ders/api";
import { ogrenciApi, type OgrenciSatiri } from "../ogrenci/api";

const semaR: Sema<PersonelRandevuGorunumu> = { safeParse: (v) => (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" && typeof (v as { ogrenciAd?: unknown }).ogrenciAd === "string" ? { success: true, data: v as PersonelRandevuGorunumu } : { success: false }) };

export type Kapsam = "yaklasan" | "gecmis";

/** Randevular (yönetim): API `oturumId` ya da `ogrenciId` ister (tüm randevuları dökmez). Ekran öğrenciyle başlar; derse göre görünüm Dersler panelindedir. */
function useRandevularCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const yazabilir = izinVarMi(kullanici, "randevu.duzenle");
  const ogrenciGorur = izinVarMi(kullanici, "ogrenci.goruntule");
  const [ara, setAra] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => { const t = setTimeout(() => setUygulanan(ara.trim()), 250); return () => clearTimeout(t); }, [ara]);
  const adaylar = useSorgu(ogrenciGorur && uygulanan.length >= 2 ? `ogrenciler?ara=${uygulanan}` : null, (s) => ogrenciApi.listele(uygulanan, s));
  const [ogrenci, setOgrenci] = useState<OgrenciSatiri | null>(null);
  const [kapsam, setKapsam] = useState<Kapsam>("yaklasan");
  const liste = useSorgu(ogrenci ? `randevular?ogrenciId=${ogrenci.id}&kapsam=${kapsam}` : null, (s) =>
    apiGet(`/randevular?ogrenciId=${encodeURIComponent(ogrenci!.id)}&kapsam=${kapsam}`, s).then((y) => listeCoz<PersonelRandevuGorunumu>(semaR, y, "randevular")));
  const [secili, setSecili] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const iptalYaz = useYazma((id: string, ek) => apiPost(`/randevular/${encodeURIComponent(id)}/iptal`, {}, ek.basliklar), { idempotent: true, gecersiz: ["randevular", "ders-oturumlari"] });

  async function iptal(id: string) {
    try {
      await iptalYaz.calistir(id);
      setSonuc({ tamam: true, mesaj: "Randevu iptal edildi, ders hakkı geri verildi." });
      setSecili(null);
    } catch (e) {
      gecersizKil("randevular");
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) || hataMetniDan(e) });
    }
  }

  return {
    cevrimici, yazabilir, ogrenciGorur, ara, araYaz: setAra, adaylar,
    ogrenci, ogrenciSec: (o: OgrenciSatiri) => { setOgrenci(o); setSecili(null); setSonuc(null); setAra(""); }, ogrenciTemizle: () => { setOgrenci(null); setSecili(null); },
    kapsam, kapsamDegistir: (k: Kapsam) => { setKapsam(k); setSecili(null); },
    liste, secili: liste.veri?.find((r) => r.id === secili), sec: setSecili, sonuc, sonucuKapat: () => setSonuc(null), iptal, iptalMesgul: iptalYaz.mesgul,
    baglantiYok: liste.baglantiYok || !cevrimici,
  };
}

export type RandevularCekirdek = ReturnType<typeof useRandevularCekirdek>;
const Baglam = createContext<RandevularCekirdek | null>(null);
export function RandevularSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useRandevularCekirdek()}>{children}</Baglam.Provider>;
}
export function useRandevular(): RandevularCekirdek {
  const r = useContext(Baglam);
  if (!r) throw new Error("RandevularSaglayici eksik");
  return r;
}
