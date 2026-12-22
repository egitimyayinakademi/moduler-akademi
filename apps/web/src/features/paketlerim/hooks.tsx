import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { paketlerimApi, type OgrenciPaketGorunumu } from "./api";
import { DEKONT_SUNUCU_METNI, KART_DONUS_METNI, KART_SUNUCU_METNI, dekontDenetle, iadeEdilebilirPaketler, yapilacak } from "./model";

export interface Sonuc { tamam: boolean; mesaj: string }

/** Web ve mobil görünümün üstünde yaşar: yerleşim değişince açık iade paneli ve yazılanlar kaybolmaz. */
function usePaketlerimCekirdek() {
  const cevrimici = useCevrimici();
  const paketler = useSorgu("paketlerim", paketlerimApi.paketler);
  const odemeSorgusu = useSorgu("odemelerim", paketlerimApi.odemeler);
  const odemeler = { ...odemeSorgusu, veri: odemeSorgusu.veri?.odemeler };
  const iadeler = useSorgu("iade-taleplerim", paketlerimApi.iadeler);
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);

  // Dekont
  const dekontYaz = useYazma((g: { odemeId: string; dosya: File }) => paketlerimApi.dekontYukle(g.odemeId, g.dosya), { gecersiz: ["odemelerim"] });
  async function dekontYukle(odemeId: string, dosya: File) {
    const on = dekontDenetle(dosya);
    if (on) return setSonuc({ tamam: false, mesaj: on });
    try {
      await dekontYaz.calistir({ odemeId, dosya });
      setSonuc({ tamam: true, mesaj: "Dekontunuz alındı. Ödemeniz kontrol edilecek." });
    } catch (e) {
      const kural = e instanceof ApiHata && typeof e.parametreler.kural === "string" ? DEKONT_SUNUCU_METNI[e.parametreler.kural] : undefined;
      gecersizKil("odemelerim");
      setSonuc({ tamam: false, mesaj: kural ?? yazmaHataMetni(e) });
    }
  }

  // Kartla ödeme (iyzico): dönüş sonucu adres çubuğundan bir kez okunur ve adresten silinir (yenilemede tekrar görünmesin).
  useEffect(() => {
    const u = new URL(window.location.href);
    const k = u.searchParams.get("kart");
    if (!k) return;
    const m = KART_DONUS_METNI[k];
    if (m) setSonuc(m);
    u.searchParams.delete("kart");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }, []);
  const kartYaz = useYazma((odemeId: string) => paketlerimApi.kartBaslat(odemeId));
  async function kartlaOde(odemeId: string) {
    setSonuc(null);
    try {
      const url = await kartYaz.calistir(odemeId);
      window.location.assign(url);
    } catch (e) {
      const kural = e instanceof ApiHata && typeof e.parametreler.kural === "string" ? KART_SUNUCU_METNI[e.parametreler.kural] : undefined;
      gecersizKil("odemelerim");
      setSonuc({ tamam: false, mesaj: kural ?? yazmaHataMetni(e) });
    }
  }

  // İade talebi
  const [iadePaketId, setIadePaketId] = useState<string | null>(null);
  const [ders, setDers] = useState<number | null>(null);
  const [gerekce, setGerekce] = useState("");
  const paket: OgrenciPaketGorunumu | undefined = paketler.veri?.find((p) => p.id === iadePaketId);
  const onizleme = useSorgu(iadePaketId ? `iade-onizleme:${iadePaketId}:${ders ?? "hepsi"}` : null, (s) => paketlerimApi.onizle(iadePaketId ?? "", ders, s));
  const iadeYaz = useYazma((g: { id: string; istenenDers?: number; gerekce?: string }, ek) => paketlerimApi.iadeTalebi(g.id, { ...(g.istenenDers ? { istenenDers: g.istenenDers } : {}), ...(g.gerekce ? { gerekce: g.gerekce } : {}) }, ek.basliklar), { idempotent: true, gecersiz: ["paketlerim", "iade-taleplerim"] });
  const iptalYaz = useYazma((id: string, ek) => paketlerimApi.iadeIptal(id, ek.basliklar), { idempotent: true, gecersiz: ["paketlerim", "iade-taleplerim"] });

  function iadeAc(id: string) { setIadePaketId(id); setDers(null); setGerekce(""); setSonuc(null); iadeYaz.niyetiBitir(); }
  function iadeKapat() { setIadePaketId(null); }
  async function iadeGonder() {
    if (!iadePaketId) return;
    const g = gerekce.trim();
    if (g && g.length < 3) return setSonuc({ tamam: false, mesaj: "Neden en az 3 karakter olmalı ya da boş bırakılmalı." });
    try {
      await iadeYaz.calistir({ id: iadePaketId, ...(ders ? { istenenDers: ders } : {}), ...(g ? { gerekce: g } : {}) });
      setSonuc({ tamam: true, mesaj: "İade talebiniz alındı. Sonucu burada görürsünüz." });
      setIadePaketId(null);
    } catch (e) {
      gecersizKil("paketlerim");
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
  }
  async function iadeIptalEt(id: string) {
    try {
      await iptalYaz.calistir(id);
      setSonuc({ tamam: true, mesaj: "İade talebi iptal edildi." });
    } catch (e) {
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
  }

  const yap = useMemo(() => yapilacak(odemeler.veri ?? []), [odemeler.veri]);
  return {
    cevrimici, paketler, odemeler, banka: odemeSorgusu.veri?.banka ?? null, iadeler, yap, iadeEdilebilir: iadeEdilebilirPaketler(paketler.veri ?? []),
    sonuc, sonucuKapat: () => setSonuc(null),
    dekontYukle, yukleniyor: dekontYaz.mesgul, kartlaOde, kartMesgul: kartYaz.mesgul,
    iade: { paket, paketId: iadePaketId, ders, gerekce, onizleme, gonderiliyor: iadeYaz.mesgul, iptalMesgul: iptalYaz.mesgul },
    iadeAc, iadeKapat, dersSec: setDers, gerekceYaz: setGerekce, iadeGonder, iadeIptalEt,
  };
}

export type PaketlerimCekirdek = ReturnType<typeof usePaketlerimCekirdek>;
const Baglam = createContext<PaketlerimCekirdek | null>(null);

export function PaketlerimSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={usePaketlerimCekirdek()}>{children}</Baglam.Provider>;
}

export function usePaketlerim(): PaketlerimCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("PaketlerimSaglayici eksik");
  return k;
}
