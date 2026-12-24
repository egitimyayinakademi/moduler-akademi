import { createContext, useContext, useState, type ReactNode } from "react";
import { ApiHata, hataMetni, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { gunYaz, kisaTarihYaz, saatYaz } from "../../shared/tarih";
import { randevuApi, type DersBulSatiri, type DersBulSonucu, type HaftalarSonucu, type RandevuGorunumu } from "../randevu/api";

export type TurFiltresi = "hepsi" | "bireysel" | "grup";
/** Randevuyu kim için: öğrencinin kendisi ya da velinin 13 yaş altı çocuğu (kararlar/17). Yalnız metinleri ve gidilecek programı değiştirir. */
export type Kimin = "kendi" | "cocuk";
export const BASARI: Record<Kimin, string> = { kendi: "Randevunuz onaylandı.", cocuk: "Randevu onaylandı." };
export const PROGRAM: Record<Kimin, { yol: string; metin: string }> = {
  kendi: { yol: "/randevularim", metin: "Randevularıma git" },
  cocuk: { yol: "/cocuk-program", metin: "Ders programına git" },
};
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

export function iptalBilgisi(d: DersBulSatiri, sunucuSaati: string, kimin: Kimin = "kendi"): string {
  return Date.parse(d.iptalSonuAt) > Date.parse(sunucuSaati)
    ? `${gunYaz(d.iptalSonuAt)} ${saatYaz(d.iptalSonuAt)}'e kadar iptal ederseniz ${kimin === "kendi" ? "hakkınız" : "ders hakkı"} geri verilir.`
    : "Bu randevu iptal edilemez.";
}

export const minEksikMetni = (d: DersBulSatiri): string | null => {
  const dolu = d.max - d.kalanYer;
  return dolu < d.min ? `${d.min - dolu} kişi daha katılınca kesinleşir.` : null;
};

export const engelMetni = (e: NonNullable<Engel>, kimin: Kimin = "kendi"): string => {
  if (e.tur === "doldu") return hataMetni("KONTENJAN_DOLU");
  if (kimin === "cocuk") return e.tur === "benim" ? "Çocuğunuzun bu derste zaten randevusu var." : e.tur === "cakisma" ? "Çocuğunuzun bu saatte başka dersi var." : "Çocuğunuzun bu ders için geçerli hakkı yok.";
  if (e.tur === "benim") return "Bu derste zaten randevunuz var.";
  if (e.tur === "cakisma") return "Bu saatte başka dersiniz var.";
  return "Bu ders için geçerli hakkınız yok.";
};

/** Derslerin nereden geldiği ve randevunun nereye yazıldığı. `anahtar` null: kişi henüz belli değil, istek atılmaz. */
export interface DersBulKaynagi {
  kimin: Kimin;
  /** Veli ekranında seçili çocuk: hak bitmişse paket isteği onun adına gider. */
  cocukId?: string;
  anahtar: string | null;
  getir: (s: AbortSignal) => Promise<DersBulSonucu>;
  al: (oturumId: string, basliklar: Record<string, string>) => Promise<RandevuGorunumu>;
  /** Haftalık dersin birlikte alınabilecek tarihleri. */
  haftalar: (oturumId: string, s: AbortSignal) => Promise<HaftalarSonucu>;
  /** Dolu derste yer açılınca haber isteği ya da vazgeçme. */
  bekle: (oturumId: string, beklemede: boolean) => Promise<void>;
  gecersiz: readonly string[];
}
const KENDI: DersBulKaynagi = { kimin: "kendi", anahtar: "ders-bul", getir: (s) => randevuApi.dersBul({}, s), al: (id, b) => randevuApi.randevuAl(id, b), haftalar: (id, s) => randevuApi.haftalar(null, id, s), bekle: (id, b) => randevuApi.bekle(null, id, b), gecersiz: ["ders-bul", "randevularim"] };

/** Yalnız bu hatalar o haftaya özgüdür, sıradaki denenir; gerisinde (bağlantı, oturum, sınır) durulur. */
const DERSE_OZGU = new Set(["KONTENJAN_DOLU", "HAK_YOK", "OGRENCI_CAKISMA", "CAKISMA", "DOGRULAMA_HATASI", "BULUNAMADI"]);
export interface TopluSonuc { alinan: string[]; alinamayan: Map<string, string>; yerTutulan: number; kesildi: string | null }

function useDersBulCekirdek(kaynak: DersBulKaynagi) {
  const cevrimici = useCevrimici();
  const sorgu = useSorgu(kaynak.anahtar, kaynak.getir);
  // Kişi değişince önceki kişinin hakkı ve doluluğu gösterilmez: yanlış kişi için onay verilmesin.
  const liste = sorgu.eski ? { ...sorgu, veri: undefined, yukleniyor: !sorgu.hata } : sorgu;
  const [tur, setTur] = useState<TurFiltresi>("hepsi");
  const [kursId, setKursId] = useState("");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [doldu, setDoldu] = useState<ReadonlySet<string>>(new Set());
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string; randevuAlindi?: boolean } | null>(null);

  const [kisi, setKisi] = useState(kaynak.anahtar);
  if (kisi !== kaynak.anahtar) {
    setKisi(kaynak.anahtar);
    setSeciliId(null);
    setDoldu(new Set());
    setSonuc(null);
    setKursId("");
  }

  const al = useYazma((g: { kisi: string | null; oturumId: string }, ek) => kaynak.al(g.oturumId, ek.basliklar), { idempotent: true });
  const tazele = () => { for (const onek of kaynak.gecersiz) gecersizKil(onek); };
  const [topluMesgul, setTopluMesgul] = useState(false);

  const bekleYaz = useYazma((g: { oturumId: string; beklemede: boolean }) => kaynak.bekle(g.oturumId, g.beklemede), { gecersiz: kaynak.anahtar ? [kaynak.anahtar] : [] });
  async function bekle(d: DersBulSatiri) {
    setSonuc(null);
    try {
      await bekleYaz.calistir({ oturumId: d.oturumId, beklemede: !d.beklemede });
      setSonuc({ tamam: true, mesaj: d.beklemede ? "Bu ders için artık haber verilmeyecek." : "Yer açılınca bildirim gönderilecek. Yer ayrılmaz, ilk alan kaydolur." });
    } catch (e) {
      if (e instanceof ApiHata && e.parametreler.kural === "BEKLEME_YER_VAR") setDoldu((s) => new Set([...s].filter((x) => x !== d.oturumId)));
      if (kaynak.anahtar) gecersizKil(kaynak.anahtar);
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }

  const tumu = liste.veri?.dersler ?? [];
  const kurslar = [...new Map(tumu.map((d) => [d.kursId, d.kursAd])).entries()].map(([id, ad]) => ({ id, ad })).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const suzulen = tumu.filter((d) => (tur === "hepsi" || d.tur === tur) && (!kursId || d.kursId === kursId));
  const acik = suzulen.filter((d) => engel(d, doldu)?.tur !== "doldu");
  const dolu = suzulen.filter((d) => engel(d, doldu)?.tur === "doldu");
  const secili = tumu.find((d) => d.oturumId === seciliId);

  async function onayla() {
    if (!secili) return;
    try {
      await al.calistir({ kisi: kaynak.anahtar, oturumId: secili.oturumId });
      tazele();
      setSonuc({ tamam: true, mesaj: BASARI[kaynak.kimin], randevuAlindi: true });
      setSeciliId(null);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "KONTENJAN_DOLU") setDoldu((s) => new Set(s).add(secili.oturumId));
      if (kaynak.anahtar) gecersizKil(kaynak.anahtar);
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }

  /**
   * Seçilen haftalar tarih sırasıyla, her biri AYRI randevu isteğiyle alınır: biri alınamazsa diğerleri etkilenmez, alınanlar tek tek iptal edilebilir.
   * Bağlantı koparsa durulur; sonraki deneme kalan ilk dersten ve aynı anahtarla sürer (`useYazma`), çift randevu oluşmaz.
   */
  async function topluAl(idler: readonly string[]): Promise<TopluSonuc> {
    const alinan: string[] = [], alinamayan = new Map<string, string>();
    let yerTutulan = 0;
    let kesildi: string | null = null;
    setTopluMesgul(true);
    try {
      for (const id of idler) {
        try {
          if ((await al.calistir({ kisi: kaynak.anahtar, oturumId: id })).durum === "onay_bekliyor") yerTutulan += 1;
          alinan.push(id);
        } catch (e) {
          if (!(e instanceof ApiHata) || !DERSE_OZGU.has(e.kod)) { kesildi = hataMetniDan(e); break; }
          alinamayan.set(id, hataMetniDan(e));
        }
      }
    } finally {
      setTopluMesgul(false);
      tazele();
    }
    return { alinan, alinamayan, yerTutulan, kesildi };
  }

  return {
    kaynak, topluAl,
    kimin: kaynak.kimin, cocukId: kaynak.cocukId, cevrimici, liste, baglantiYok: liste.baglantiYok || !cevrimici,
    tur, turYaz: setTur, kursId, kursYaz: setKursId, kurslar,
    filtreTemizle: () => { setTur("hepsi"); setKursId(""); },
    filtreli: tur !== "hepsi" || kursId !== "",
    tumuSayisi: tumu.length, acik, dolu, doldu,
    secili, seciliId, sec: (id: string) => { setSeciliId(id); setSonuc(null); al.niyetiBitir(); }, kapat: () => setSeciliId(null),
    sonuc, sonucuKapat: () => setSonuc(null),
    onayla, mesgul: al.mesgul || topluMesgul, bekle, bekleMesgul: bekleYaz.mesgul, sunucuSaati: liste.veri?.sunucuSaati ?? new Date().toISOString(),
  };
}

export type DersBulCekirdek = ReturnType<typeof useDersBulCekirdek>;
const Baglam = createContext<DersBulCekirdek | null>(null);

export function DersBulSaglayici({ children, kaynak = KENDI }: { children: ReactNode; kaynak?: DersBulKaynagi }) {
  return <Baglam.Provider value={useDersBulCekirdek(kaynak)}>{children}</Baglam.Provider>;
}

export function useDersBul(): DersBulCekirdek {
  const d = useContext(Baglam);
  if (!d) throw new Error("DersBulSaglayici eksik");
  return d;
}
