import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "../../shared/api";
import { ApiHata, hataMetniDan } from "../../shared/hata";

export interface DenetimKaydi {
  id: string;
  zaman: string;
  eylem: string;
  aktorAd: string | null;
  nesneTur: string | null;
  nesneId: string | null;
  ozet: string | null;
}

/** Yalnız GET /denetim/:id döner; liste yanıtında gelse bile listede gösterilmez (karar 13). */
export interface DenetimAyrintisi extends DenetimKaydi {
  gerekce: string | null;
}

export interface DenetimFiltresi {
  eylem: string;
  nesne: string;
  /** YYYY-AA-GG, Türkiye günü. */
  baslangic: string;
  bitis: string;
}

export const BOS_FILTRE: DenetimFiltresi = { eylem: "", nesne: "", baslangic: "", bitis: "" };
export const SAYFA_BOYUTU = 50;

/** Türkiye UTC+3 sabit; gün sınırı ofsetiyle gönderilir. Sunucuda başlangıç dahil, bitiş hariç: bitiş günü de sayılsın diye ertesi gün. */
export function gunBaslangici(gun: string) {
  return `${gun}T00:00:00+03:00`;
}

export function ertesiGunBaslangici(gun: string) {
  const d = new Date(`${gun}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.toISOString().slice(0, 10)}T00:00:00+03:00`;
}

export function sorguYaz(f: DenetimFiltresi, imlec?: string): string {
  const s = new URLSearchParams();
  if (f.eylem) s.set("eylem", f.eylem);
  if (f.nesne) s.set("nesne", f.nesne);
  if (f.baslangic) s.set("baslangic", gunBaslangici(f.baslangic));
  if (f.bitis) s.set("bitis", ertesiGunBaslangici(f.bitis));
  if (imlec) s.set("imlec", imlec);
  s.set("limit", String(SAYFA_BOYUTU));
  return `/denetim?${s.toString()}`;
}

export interface FiltreHatalari {
  bitis?: string;
}

/** Sunucunun reddedeceği değerler gönderilmeden yakalanır. */
export function filtreyiDenetle(f: DenetimFiltresi): FiltreHatalari {
  const h: FiltreHatalari = {};
  if (f.baslangic && f.bitis && f.bitis < f.baslangic) h.bitis = "Bitiş, başlangıçtan önce olamaz.";
  return h;
}

export const filtreGecerli = (f: DenetimFiltresi) => Object.keys(filtreyiDenetle(f)).length === 0;

async function sayfaGetir(f: DenetimFiltresi, imlec?: string): Promise<{ kayitlar: DenetimKaydi[]; sonrakiImlec: string | null }> {
  const y = await apiGet<{ kayitlar?: unknown; sonrakiImlec?: unknown }>(sorguYaz(f, imlec));
  if (!Array.isArray(y?.kayitlar)) throw new ApiHata("BILINMEYEN");
  return { kayitlar: y.kayitlar as DenetimKaydi[], sonrakiImlec: typeof y.sonrakiImlec === "string" ? y.sonrakiImlec : null };
}

async function ayrintiGetir(id: string): Promise<DenetimAyrintisi> {
  const y = await apiGet<{ kayit?: Partial<DenetimAyrintisi> }>(`/denetim/${encodeURIComponent(id)}`);
  const k = y?.kayit;
  if (!k || typeof k.id !== "string" || typeof k.eylem !== "string" || typeof k.zaman !== "string") throw new ApiHata("BILINMEYEN");
  return { ...(k as DenetimKaydi), gerekce: typeof k.gerekce === "string" && k.gerekce ? k.gerekce : null };
}

/** Web ve mobil denetim görünümlerinin ortak çekirdeği: filtre, imleçle sayfalama, kayıt ayrıntısı. Geç gelen eski yanıt yok sayılır. */
export function useDenetim() {
  const [filtre, setFiltre] = useState<DenetimFiltresi>(BOS_FILTRE);
  const [durum, setDurum] = useState<"yukleniyor" | "hazir" | "hata">("yukleniyor");
  const [hata, setHata] = useState("");
  const [kayitlar, setKayitlar] = useState<DenetimKaydi[]>([]);
  const [imlec, setImlec] = useState<string | null>(null);
  const [dahaMesgul, setDahaMesgul] = useState(false);
  const [dahaHatasi, setDahaHatasi] = useState<string | null>(null);
  const istekNo = useRef(0);
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [ayrinti, setAyrinti] = useState<DenetimAyrintisi | null>(null);
  const [ayrintiHatasi, setAyrintiHatasi] = useState<string | null>(null);
  const ayrintiNo = useRef(0);

  const ayrintiYukle = useCallback(async (id: string) => {
    const no = ++ayrintiNo.current;
    setAyrinti(null);
    setAyrintiHatasi(null);
    try {
      const k = await ayrintiGetir(id);
      if (no === ayrintiNo.current) setAyrinti(k);
    } catch (e) {
      if (no === ayrintiNo.current) setAyrintiHatasi(hataMetniDan(e));
    }
  }, []);

  const sec = useCallback((id: string) => {
    setSeciliId(id);
    void ayrintiYukle(id);
  }, [ayrintiYukle]);

  /** Ayrıntı ve gerekçe bellekten de kalkar; geç gelen yanıt yok sayılır. */
  const secimiKapat = useCallback(() => {
    ayrintiNo.current += 1;
    setSeciliId(null);
    setAyrinti(null);
    setAyrintiHatasi(null);
  }, []);

  const yukle = useCallback(async (f: DenetimFiltresi) => {
    const no = ++istekNo.current;
    setDurum("yukleniyor");
    setDahaHatasi(null);
    try {
      const s = await sayfaGetir(f);
      if (no !== istekNo.current) return;
      setKayitlar(s.kayitlar);
      setImlec(s.sonrakiImlec);
      setDurum("hazir");
    } catch (e) {
      if (no !== istekNo.current) return;
      setHata(hataMetniDan(e));
      setDurum("hata");
    }
  }, []);

  useEffect(() => {
    secimiKapat();
    void yukle(filtre);
    return () => {
      istekNo.current += 1;
      ayrintiNo.current += 1;
    };
  }, [filtre, yukle, secimiKapat]);

  const dahaFazla = useCallback(async () => {
    if (!imlec || dahaMesgul) return;
    const no = istekNo.current;
    setDahaMesgul(true);
    setDahaHatasi(null);
    try {
      const s = await sayfaGetir(filtre, imlec);
      if (no !== istekNo.current) return;
      setKayitlar((l) => [...l, ...s.kayitlar]);
      setImlec(s.sonrakiImlec);
    } catch (e) {
      if (no === istekNo.current) setDahaHatasi(hataMetniDan(e));
    } finally {
      setDahaMesgul(false);
    }
  }, [imlec, dahaMesgul, filtre]);

  return {
    filtre,
    uygula: setFiltre,
    temizle: () => setFiltre(BOS_FILTRE),
    durum,
    hata,
    yenile: () => void yukle(filtre),
    kayitlar,
    dahaVar: imlec !== null,
    dahaFazla,
    dahaMesgul,
    dahaHatasi,
    seciliId,
    ayrinti,
    ayrintiHatasi,
    sec,
    secimiKapat,
    ayrintiTekrar: () => {
      if (seciliId) void ayrintiYukle(seciliId);
    },
  };
}
