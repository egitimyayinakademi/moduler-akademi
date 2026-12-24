import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useHassasIslem } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { ogrenciApi } from "../ogrenci/api";
import { dersApi, type OturumGorunumu, type Segment } from "./api";

export type DersIslemi = { tur: "iptal"; oturum: OturumGorunumu; etkilenen: number; telafi: number };
export interface Sonuc { tamam: boolean; mesaj: string }

/** Seçim başka bir ekranın listesinden geliyorsa (Takvim) verilir: kendi listesi istenmez, ders işlemleri aynı çekirdekten yürür. */
export interface DersKaynagi { secili: OturumGorunumu | undefined; seciliId: string | null; sec: (id: string | null) => void }

/** Görünümlerin üstünde yaşar: yerleşim değişince seçim, arama ve açık form korunur. Veri yalnız bellekte (L-17). */
function useDersCekirdek(kaynak?: DersKaynagi) {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const duzenlenebilir = izinVarMi(kullanici, "takvim.duzenle");
  const randevuYazabilir = izinVarMi(kullanici, "randevu.duzenle") && izinVarMi(kullanici, "ogrenci.goruntule");
  const [segment, setSegment] = useState<Segment>("yaklasan");
  const liste = useSorgu(kaynak ? null : `ders-oturumlari?segment=${segment}`, (s) => dersApi.oturumlar(segment, s));
  const [kendiId, setKendiId] = useState<string | null>(null);
  const seciliId = kaynak ? kaynak.seciliId : kendiId;
  const setSeciliId = kaynak ? kaynak.sec : setKendiId;
  const secili = kaynak ? kaynak.secili : liste.veri?.oturumlar.find((o) => o.id === seciliId);
  const randevular = useSorgu(seciliId ? `ders-oturumlari/${seciliId}/randevular` : null, (s) => dersApi.randevular(seciliId!, s));
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);
  const [ekleAcik, setEkleAcik] = useState(false);
  const [yeniAcik, setYeniAcik] = useState(false);
  const [duzenleAcik, setDuzenleAcik] = useState(false);
  const [etkilenenId, setEtkilenenId] = useState<string | null>(null);

  // Öğrenci ekleme: arama gecikmeli, yalnız ekleme açıkken.
  const [ara, setAra] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => { const t = setTimeout(() => setUygulanan(ara.trim()), 250); return () => clearTimeout(t); }, [ara]);
  const adaylar = useSorgu(ekleAcik && uygulanan.length >= 2 ? `ogrenciler?ara=${uygulanan}` : null, (s) => ogrenciApi.listele(uygulanan, s));
  const [ogrenciId, setOgrenciId] = useState<string | null>(null);

  const durumYaz = useYazma(async (g: { id: string; surum: number; tur: "yayinla" | "yayindanAl" }) => (g.tur === "yayinla" ? dersApi.yayinla(g.id, g.surum) : dersApi.yayindanAl(g.id, g.surum)), { gecersiz: ["ders-oturumlari"] });
  const randevuYaz = useYazma((g: { oturumId: string; ogrenciId: string }, ek) => dersApi.randevuOlustur(g.oturumId, g.ogrenciId, ek.basliklar), { idempotent: true, gecersiz: ["ders-oturumlari"] });
  const randevuIptalYaz = useYazma((id: string, ek) => dersApi.randevuIptal(id, ek.basliklar), { idempotent: true, gecersiz: ["ders-oturumlari"] });

  const akis = useHassasIslem<DersIslemi>({
    yurut: async (i, gerekce) => {
      await dersApi.iptal(i.oturum.id, gerekce);
      gecersizKil("ders-oturumlari");
      return "Ders iptal edildi. Öğrencilerin hakları korundu, telafi tanımlandı.";
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  async function durumDegistir(tur: "yayinla" | "yayindanAl") {
    if (!secili) return;
    try {
      await durumYaz.calistir({ id: secili.id, surum: secili.surum, tur });
      setSonuc({ tamam: true, mesaj: tur === "yayinla" ? "Ders yayınlandı." : "Ders yayından alındı." });
    } catch (e) {
      gecersizKil("ders-oturumlari");
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
  }

  async function iptalBaslat() {
    if (!secili) return;
    setSonuc(null);
    try {
      const o = await dersApi.iptalOnizle(secili.id);
      akis.baslat({ tur: "iptal", oturum: secili, etkilenen: o.etkilenenOgrenciSayisi, telafi: o.telafiSayisi });
    } catch (e) {
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }

  async function randevuOlustur() {
    if (!secili || !ogrenciId) return;
    try {
      await randevuYaz.calistir({ oturumId: secili.id, ogrenciId });
      setSonuc({ tamam: true, mesaj: "Randevu oluşturuldu." });
      setEkleAcik(false); setOgrenciId(null); setAra("");
      gecersizKil(`ders-oturumlari/${secili.id}`);
    } catch (e) {
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
  }

  async function randevuIptal(id: string) {
    try {
      await randevuIptalYaz.calistir(id);
      setSonuc({ tamam: true, mesaj: "Randevu iptal edildi." });
    } catch (e) {
      gecersizKil("ders-oturumlari");
      setSonuc({ tamam: false, mesaj: e instanceof ApiHata ? yazmaHataMetni(e) : hataMetniDan(e) });
    }
  }

  return {
    cevrimici, duzenlenebilir, randevuYazabilir, liste, baglantiYok: liste.baglantiYok || !cevrimici,
    segment, segmentDegistir: (s: Segment) => { setSegment(s); setSeciliId(null); setSonuc(null); },
    secili, seciliId, sec: (id: string) => { setSeciliId(id); setSonuc(null); setEkleAcik(false); }, kapat: () => { setSeciliId(null); setEkleAcik(false); },
    randevular, sonuc, sonucuKapat: () => setSonuc(null), bildir: (s: Sonuc) => setSonuc(s),
    durumDegistir, durumMesgul: durumYaz.mesgul, iptalBaslat, akis,
    ekleAcik, ekleAc: () => { setEkleAcik(true); setOgrenciId(null); setAra(""); randevuYaz.niyetiBitir(); }, ekleKapat: () => setEkleAcik(false),
    ara, araYaz: (a: string) => { setAra(a); setOgrenciId(null); }, adaylar, ogrenciId, ogrenciSec: setOgrenciId, randevuOlustur, randevuMesgul: randevuYaz.mesgul,
    randevuIptal, randevuIptalMesgul: randevuIptalYaz.mesgul,
    // Yeni ders sihirbazı (G-04..G-06): features/dersplan.
    yeniAcik, yeniAc: () => { setYeniAcik(true); setSonuc(null); }, yeniKapat: () => setYeniAcik(false),
    yeniBitti: (mesaj: string) => { setYeniAcik(false); setSonuc({ tamam: true, mesaj }); },
    // Düzenleme (G-07) ve Etkilenenler (G-11): features/dersplan.
    duzenleAcik, duzenleAc: () => { setDuzenleAcik(true); setSonuc(null); }, duzenleKapat: () => setDuzenleAcik(false),
    duzenleBitti: (mesaj: string, telafi: number) => { setDuzenleAcik(false); setSonuc({ tamam: true, mesaj }); if (telafi > 0 && seciliId) setEtkilenenId(seciliId); },
    etkilenenId, etkilenenAc: (id: string) => setEtkilenenId(id), etkilenenKapat: () => setEtkilenenId(null),
  };
}

export type DersCekirdek = ReturnType<typeof useDersCekirdek>;
const Baglam = createContext<DersCekirdek | null>(null);

export function DersSaglayici({ children, kaynak }: { children: ReactNode; kaynak?: DersKaynagi }) {
  return <Baglam.Provider value={useDersCekirdek(kaynak)}>{children}</Baglam.Provider>;
}

export function useDersler(): DersCekirdek {
  const d = useContext(Baglam);
  if (!d) throw new Error("DersSaglayici eksik");
  return d;
}
