import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { DEKONT_SUNUCU_METNI, KART_SUNUCU_METNI, dekontDenetle } from "../paketlerim/model";
import { cocukApi, type CocukDersi, type CocukOzeti } from "./api";
import { BIRAKMA_BASARI, KART_DONUS_METNI, birakmaTuru } from "./model";

export interface Sonuc { tamam: boolean; mesaj: string }
type Birakma = { cocukId: string; ders: CocukDersi };

const kuralMetni = (e: unknown, tablo: Record<string, string>) =>
  (e instanceof ApiHata && typeof e.parametreler.kural === "string" ? tablo[e.parametreler.kural] : undefined) ?? yazmaHataMetni(e);

/** Web ve mobil görünümün üstünde: seçili çocuk, açık onay ve sonuç yerleşim değişince korunur. `yalniz`: listeye giren çocuklar (Ders bul: randevusunu velinin yönettiği). */
function useCocukCekirdek(yalniz?: (c: CocukOzeti) => boolean) {
  const cevrimici = useCevrimici();
  const { state } = useLocation();
  const liste = useSorgu("cocuklarim", cocukApi.cocuklar);
  const tumu = liste.veri?.cocuklar ?? [];
  const cocuklar = yalniz ? tumu.filter(yalniz) : tumu;
  const elenenler = yalniz ? tumu.filter((c) => !yalniz(c)) : [];
  // Bir ekrandan diğerine seçili çocukla geçilir (Program > Ders bul).
  const [secili, setSecili] = useState<string | null>(() => (state as { cocukId?: string } | null)?.cocukId ?? null);
  const cocuk = cocuklar.find((c) => c.id === secili) ?? cocuklar[0] ?? null;
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);

  // Randevuyu bırakma: iptal, ayrılan yerden vazgeçme ya da plan değişikliğine itiraz.
  const [birakma, setBirakma] = useState<Birakma | null>(null);
  const birakYaz = useYazma((g: { cocukId: string; randevuId: string; tur: "iptal" | "plan-itirazi" }, ek) => cocukApi.randevuBirak(g.cocukId, g.randevuId, g.tur, ek.basliklar), { idempotent: true, gecersiz: ["cocuk-program", "cocuk-ders-bul"] });
  async function birak() {
    if (!birakma) return;
    const tur = birakmaTuru(birakma.ders);
    try {
      await birakYaz.calistir({ cocukId: birakma.cocukId, randevuId: birakma.ders.id, tur: tur === "itiraz" ? "plan-itirazi" : "iptal" });
      setSonuc({ tamam: true, mesaj: BIRAKMA_BASARI[tur] });
    } catch (e) {
      gecersizKil("cocuk-program");
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
    setBirakma(null);
  }

  // Ödeme: kart sayfasından dönüş sonucu adresten bir kez okunur ve silinir (yenilemede tekrar görünmesin).
  useEffect(() => {
    const u = new URL(window.location.href);
    const k = u.searchParams.get("kart");
    if (!k) return;
    const m = KART_DONUS_METNI[k];
    if (m) setSonuc(m);
    u.searchParams.delete("kart");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }, []);
  const kartYaz = useYazma((g: { cocukId: string; odemeId: string }) => cocukApi.kartBaslat(g.cocukId, g.odemeId));
  async function kartlaOde(cocukId: string, odemeId: string) {
    setSonuc(null);
    try {
      window.location.assign(await kartYaz.calistir({ cocukId, odemeId }));
    } catch (e) {
      gecersizKil("cocuk-odemeler");
      setSonuc({ tamam: false, mesaj: kuralMetni(e, KART_SUNUCU_METNI) });
    }
  }
  const dekontYaz = useYazma((g: { cocukId: string; odemeId: string; dosya: File }) => cocukApi.dekontYukle(g.cocukId, g.odemeId, g.dosya), { gecersiz: ["cocuk-odemeler"] });
  async function dekontYukle(cocukId: string, odemeId: string, dosya: File) {
    const on = dekontDenetle(dosya);
    if (on) return setSonuc({ tamam: false, mesaj: on });
    try {
      await dekontYaz.calistir({ cocukId, odemeId, dosya });
      setSonuc({ tamam: true, mesaj: "Dekontunuz alındı. Ödeme kontrol edilecek." });
    } catch (e) {
      gecersizKil("cocuk-odemeler");
      setSonuc({ tamam: false, mesaj: kuralMetni(e, DEKONT_SUNUCU_METNI) });
    }
  }

  return {
    cevrimici, liste, cocuklar, elenenler, cocuk, hepsiElendi: !cocuk && tumu.length > 0,
    cocukSec: (id: string) => { setSecili(id); setSonuc(null); },
    sonuc, sonucuKapat: () => setSonuc(null),
    birakma: birakma?.ders ?? null, birakmaAc: (cocukId: string, ders: CocukDersi) => { setSonuc(null); birakYaz.niyetiBitir(); setBirakma({ cocukId, ders }); },
    birakmaKapat: () => setBirakma(null), birak, birakMesgul: birakYaz.mesgul,
    kartlaOde, kartMesgul: kartYaz.mesgul, dekontYukle, dekontMesgul: dekontYaz.mesgul,
  };
}
type Cekirdek = ReturnType<typeof useCocukCekirdek>;
const Baglam = createContext<Cekirdek | null>(null);

export function CocukSaglayici({ children, yalniz }: { children: ReactNode; yalniz?: (c: CocukOzeti) => boolean }) {
  return <Baglam.Provider value={useCocukCekirdek(yalniz)}>{children}</Baglam.Provider>;
}
export function useCocuk(): Cekirdek {
  const b = useContext(Baglam);
  if (!b) throw new Error("CocukSaglayici yok");
  return b;
}

/** Çocuk değişince önceki çocuğun verisi gösterilmez: eylem düğmeleri yanlış çocuğa ait olmasın. */
function useCocukSorgusu<T>(anahtar: string | null, getir: (s: AbortSignal) => Promise<T>) {
  const s = useSorgu(anahtar, getir);
  return s.eski ? { ...s, veri: undefined, yukleniyor: !s.hata } : s;
}

/** Seçili çocuğun yaklaşan ya da geçmiş dersleri. */
export function useCocukProgrami(kapsam: "yaklasan" | "gecmis") {
  const { cocuk } = useCocuk();
  return useCocukSorgusu(cocuk ? `cocuk-program?id=${cocuk.id}&kapsam=${kapsam}` : null, (s) => cocukApi.program(cocuk!.id, kapsam, s));
}
export function useCocukOdemeleri() {
  const { cocuk } = useCocuk();
  return useCocukSorgusu(cocuk ? `cocuk-odemeler?id=${cocuk.id}` : null, (s) => cocukApi.odemeler(cocuk!.id, s));
}
