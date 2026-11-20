import { createContext, useContext, useState, type ReactNode } from "react";
import { ApiHata, hataMetni, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { gunYaz, kisaTarihYaz, saatYaz } from "../../shared/tarih";
import { randevuApi, type DersBulSatiri } from "../randevu/api";

export type TurFiltresi = "hepsi" | "bireysel" | "grup";
export const BASARI = "Randevunuz onaylandı.";
export const FILTRE_BOS = "Bu filtreye uyan ders yok.";
export const HIC_DERS_YOK = "Şu an açık ders yok. Yeni dersler eklenince burada görünür.";

/** Satırın seçilebilirliği ve onay düğmesinin yerine geçen metin: karar sunucudan gelen alanlardandır (L-18), ekran hak ya da kontenjan hesaplamaz. */
export type Engel = { tur: "doldu" } | { tur: "benim" } | { tur: "cakisma" } | { tur: "hak_yok" } | null;

export function engel(d: DersBulSatiri, doldu: ReadonlySet<string>): Engel {
  if (d.benimRandevum) return { tur: "benim" };
  if (d.kalanYer <= 0 || doldu.has(d.oturumId)) return { tur: "doldu" };
  if (d.cakisiyor) return { tur: "cakisma" };
  if (!d.hak) return { tur: "hak_yok" };
  return null;
}

export const hakMetni = (d: DersBulSatiri) =>
  d.hak ? (d.hak.telafi ? `1 telafi hakkı kullanılır, son kullanım ${kisaTarihYaz(d.hak.bitisAt)}` : `1 hak kullanılır, son kullanım ${kisaTarihYaz(d.hak.bitisAt)}`) : null;

export function iptalBilgisi(d: DersBulSatiri, sunucuSaati: string): string {
  return Date.parse(d.iptalSonuAt) > Date.parse(sunucuSaati)
    ? `${gunYaz(d.iptalSonuAt)} ${saatYaz(d.iptalSonuAt)}'e kadar iptal ederseniz hakkınız geri verilir.`
    : "Bu randevu iptal edilemez.";
}

export const minEksikMetni = (d: DersBulSatiri): string | null => {
  const dolu = d.max - d.kalanYer;
  return dolu < d.min ? `${d.min - dolu} kişi daha katılınca kesinleşir.` : null;
};

export const engelMetni = (e: NonNullable<Engel>): string => {
  if (e.tur === "doldu") return hataMetni("KONTENJAN_DOLU");
  if (e.tur === "benim") return "Bu derste zaten randevunuz var.";
  if (e.tur === "cakisma") return "Bu saatte başka dersiniz var.";
  return hataMetni("HAK_YOK");
};

function useDersBulCekirdek() {
  const cevrimici = useCevrimici();
  const liste = useSorgu("ders-bul", (s) => randevuApi.dersBul({}, s));
  const [tur, setTur] = useState<TurFiltresi>("hepsi");
  const [kursId, setKursId] = useState("");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [doldu, setDoldu] = useState<ReadonlySet<string>>(new Set());
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string; randevuAlindi?: boolean } | null>(null);

  const al = useYazma((oturumId: string, ek) => randevuApi.randevuAl(oturumId, ek.basliklar), { idempotent: true, gecersiz: ["ders-bul", "randevularim"] });

  const tumu = liste.veri?.dersler ?? [];
  const kurslar = [...new Map(tumu.map((d) => [d.kursId, d.kursAd])).entries()].map(([id, ad]) => ({ id, ad })).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const suzulen = tumu.filter((d) => (tur === "hepsi" || d.tur === tur) && (!kursId || d.kursId === kursId));
  const acik = suzulen.filter((d) => engel(d, doldu)?.tur !== "doldu");
  const dolu = suzulen.filter((d) => engel(d, doldu)?.tur === "doldu");
  const secili = tumu.find((d) => d.oturumId === seciliId);

  async function onayla() {
    if (!secili) return;
    try {
      await al.calistir(secili.oturumId);
      setSonuc({ tamam: true, mesaj: BASARI, randevuAlindi: true });
      setSeciliId(null);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "KONTENJAN_DOLU") setDoldu((s) => new Set(s).add(secili.oturumId));
      gecersizKil("ders-bul");
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }

  return {
    cevrimici, liste, baglantiYok: liste.baglantiYok || !cevrimici,
    tur, turYaz: setTur, kursId, kursYaz: setKursId, kurslar,
    filtreTemizle: () => { setTur("hepsi"); setKursId(""); },
    filtreli: tur !== "hepsi" || kursId !== "",
    tumuSayisi: tumu.length, acik, dolu, doldu,
    secili, seciliId, sec: (id: string) => { setSeciliId(id); setSonuc(null); al.niyetiBitir(); }, kapat: () => setSeciliId(null),
    sonuc, sonucuKapat: () => setSonuc(null),
    onayla, mesgul: al.mesgul, sunucuSaati: liste.veri?.sunucuSaati ?? new Date().toISOString(),
  };
}

export type DersBulCekirdek = ReturnType<typeof useDersBulCekirdek>;
const Baglam = createContext<DersBulCekirdek | null>(null);

export function DersBulSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useDersBulCekirdek()}>{children}</Baglam.Provider>;
}

export function useDersBul(): DersBulCekirdek {
  const d = useContext(Baglam);
  if (!d) throw new Error("DersBulSaglayici eksik");
  return d;
}
