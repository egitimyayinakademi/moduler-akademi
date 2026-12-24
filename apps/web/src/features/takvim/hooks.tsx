import { createContext, useContext, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { bugunTR, gunEkle, haftaBasi } from "@akademi/shared";
import { apiGet } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { gunAnahtar } from "../../shared/tarih";
import { ayGunleri, ayKaydir } from "./model";
import { izinVarMi, useOturum } from "../../app/oturum";
import type { OturumGorunumu } from "../ders/api";
import { DersSaglayici } from "../ders/hooks";
import type { SihirbazFormu } from "../dersplan/hooks";
import { kursApi } from "../kurs/api";
import { ogretmenApi } from "../ogretmen/api";

const sema: Sema<OturumGorunumu> = { safeParse: (v) => (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" && typeof (v as { baslangicAt?: unknown }).baslangicAt === "string" ? { success: true, data: v as OturumGorunumu } : { success: false }) };

export type Gorunum = "ay" | "hafta" | "gun";
/** `kurs`: "" hepsi, "b:<id>" branş, "k:<id>" kurs. Branş ve kursun tarihi yoktur; takvimde süzgeç olarak durur. */
export interface Filtre { ogretmenId: string; kurs: string; tur: "" | "bireysel" | "grup"; durum: string }
export const FILTRE_BOS: Filtre = { ogretmenId: "", kurs: "", tur: "", durum: "" };

function aySorgusu(odak: string): string {
  const gunler = ayGunleri(odak);
  const an = (g: string) => encodeURIComponent(new Date(`${g}T00:00:00+03:00`).toISOString());
  return `baslangic=${an(gunler[0]!)}&bitis=${an(gunEkle(gunler.at(-1)!, 1))}`;
}

/** Takvim: planlamanın tek yeri. Ders burada görünür, boş güne ya da saate dokununca eklenir, seçilince yönetilir (kararlar/21). Sürükle-bırak yok. Süre/eylem kararı sunucudan (L-18). */
export interface TakvimOgretmeni { id: string; ad: string; branslar: readonly { id: string; ad: string }[] }

function useTakvimCekirdek() {
  const kullanici = useOturum();
  const { search } = useLocation();
  const duzenleyebilir = izinVarMi(kullanici, "takvim.duzenle");
  const cevrimici = useCevrimici();
  const bugun = bugunTR();
  // Genel Bakış'taki iş "Dersi aç" ile gününe ve kendisine gelir: /takvim?gun=…&ders=…
  const [istenen] = useState(() => { const q = new URLSearchParams(search); const g = q.get("gun"); return { gun: g && /^\d{4}-\d{2}-\d{2}$/.test(g) && !Number.isNaN(Date.parse(g)) ? g : null, ders: q.get("ders") }; });
  const [odak, setOdak] = useState(istenen.gun ?? bugun);
  const [gorunum, setGorunum] = useState<Gorunum>("hafta");
  const [filtre, setFiltre] = useState<Filtre>(FILTRE_BOS);
  const [seciliId, setSeciliId] = useState<string | null>(istenen.ders);

  // Gün de haftasıyla istenir: telefondaki gün şeridi öbür günlerin ders sayısını doğru yazar, gün değişince yeniden yüklenmez.
  const sorgu = gorunum === "ay" ? aySorgusu(odak) : `hafta=${haftaBasi(odak)}`;
  const liste = useSorgu(`ders-oturumlari?takvim=${sorgu}`, (s) =>
    apiGet<{ kesildi?: unknown }>(`/ders-oturumlari?${sorgu}`, s).then((y) => {
      if (!y || typeof y !== "object") throw new ApiHata("BILINMEYEN");
      return { oturumlar: listeCoz<OturumGorunumu>(sema, y, "oturumlar"), kesildi: y.kesildi === true };
    }));
  const tumu = liste.veri?.oturumlar ?? [];
  const branslar = useSorgu("branslar", kursApi.branslar).veri ?? [];
  const kurslar = useSorgu("kurslar", kursApi.kurslar).veri ?? [];
  // Kadro izni yoksa yalnız dersi olan öğretmenler bilinir.
  const kadro = useSorgu(izinVarMi(kullanici, "ogretmen.goruntule") ? "ogretmenler" : null, ogretmenApi.listele).veri ?? [];
  const ogretmenler: TakvimOgretmeni[] = [...new Map<string, TakvimOgretmeni>([
    ...tumu.map((o) => [o.ogretmenId, { id: o.ogretmenId, ad: o.ogretmenAd, branslar: [] }] as const),
    ...kadro.filter((o) => o.durum === "aktif").map((o) => [o.id, { id: o.id, ad: o.adSoyad, branslar: o.branslar }] as const),
  ]).values()].sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const kursSecenekleri = branslar.map((b) => ({ brans: b, kurslar: kurslar.filter((k) => k.aktif && k.bransId === b.id) })).filter((x) => x.brans.aktif && x.kurslar.length > 0);
  const kursId = filtre.kurs.startsWith("k:") ? filtre.kurs.slice(2) : "";
  const bransId = filtre.kurs.startsWith("b:") ? filtre.kurs.slice(2) : kurslar.find((k) => k.id === kursId)?.bransId ?? "";
  const suzulen = tumu.filter((o) => (!filtre.ogretmenId || o.ogretmenId === filtre.ogretmenId) && (!filtre.kurs || (kursId ? o.kursId === kursId : o.bransId === bransId)) && (!filtre.tur || o.tur === filtre.tur) && (!filtre.durum || o.durum === filtre.durum));
  const secili = tumu.find((o) => o.id === seciliId);
  const [yeni, setYeni] = useState<Partial<SihirbazFormu> | null>(null);
  const gunOturumlari = (g: string) => suzulen.filter((o) => gunAnahtar(o.baslangicAt) === g);
  const gorunen = gorunum === "gun" ? gunOturumlari(odak) : suzulen;
  const eklenebilir = (g: string) => duzenleyebilir && g >= bugun;
  /** Günün öğretmenleri: önce dersi olanlar, sonra süzgece uyan boş öğretmenler. Geçmiş günde boş öğretmen yazılmaz. */
  const gunOgretmenleri = (g: string) => {
    const dolu = new Set(gunOturumlari(g).map((o) => o.ogretmenId));
    const bosta = g < bugun ? [] : ogretmenler.filter((o) => !dolu.has(o.id) && kadro.some((k) => k.id === o.id) && (!filtre.ogretmenId || o.id === filtre.ogretmenId) && (!bransId || o.branslar.some((b) => b.id === bransId)));
    return { dolu: ogretmenler.filter((o) => dolu.has(o.id)), bosta };
  };
  const kaydir = (yon: 1 | -1) => { setOdak((o) => (gorunum === "ay" ? ayKaydir(o, yon) : gunEkle(o, yon * (gorunum === "hafta" ? 7 : 1)))); setSeciliId(null); };

  return {
    cevrimici, baglantiYok: liste.baglantiYok || !cevrimici, liste, bugun, odak, gorunum, gorunumYaz: (g: Gorunum) => { setGorunum(g); setSeciliId(null); },
    onceki: () => kaydir(-1), sonraki: () => kaydir(1), bugunGit: () => { setOdak(bugun); setSeciliId(null); },
    gunSec: (g: string) => { setOdak(g); setGorunum("gun"); setSeciliId(null); },
    filtre, filtreYaz: (k: Partial<Filtre>) => setFiltre((f) => ({ ...f, ...k })), filtreTemizle: () => setFiltre(FILTRE_BOS), filtreli: JSON.stringify(filtre) !== JSON.stringify(FILTRE_BOS),
    tumu, gorunen, ogretmenler, kursSecenekleri, secili, seciliId, sec: setSeciliId,
    duzenleyebilir, eklenebilir, gunOgretmenleri,
    // Yeni ders: dokunulan gün, saat, öğretmen ve açık süzgeç forma dolu gelir.
    yeni, yeniKapat: () => setYeni(null),
    ekleAc: (an: Partial<SihirbazFormu> = {}) => { setSeciliId(null); setYeni({ ...(kursId ? { kursId } : {}), ...(filtre.ogretmenId ? { ogretmenId: filtre.ogretmenId } : {}), ...an }); },
    bugunMu: (g: string) => g === bugun, gunOturumlari,
  };
}

export type TakvimCekirdek = ReturnType<typeof useTakvimCekirdek>;
const Baglam = createContext<TakvimCekirdek | null>(null);
export function TakvimSaglayici({ children }: { children: ReactNode }) {
  const t = useTakvimCekirdek();
  return (
    <Baglam.Provider value={t}>
      <DersSaglayici kaynak={{ secili: t.secili, seciliId: t.seciliId, sec: t.sec }}>{children}</DersSaglayici>
    </Baglam.Provider>
  );
}
export function useTakvim(): TakvimCekirdek {
  const t = useContext(Baglam);
  if (!t) throw new Error("TakvimSaglayici eksik");
  return t;
}
