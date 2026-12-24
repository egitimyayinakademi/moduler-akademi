import { createContext, useContext, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { bugunTR, gunEkle } from "@akademi/shared";
import { useHassasIslem } from "../../app/hassasIslem";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { ogretmenGunApi, type OgretmenDersGorunumu, type OgretmenDersKaydi, type YoklamaDurumu } from "./api";

export type Mod = "bugun" | "program" | "gecmis";
export type DersIslemi = { tur: "yapamadim"; ders: OgretmenDersGorunumu; etkilenen: number };
export const AKTIF = ["onay_bekliyor", "onaylandi"] as const;
export const aktifMi = (k: OgretmenDersKaydi) => (AKTIF as readonly string[]).includes(k.durum);

/** Bugünün bitmemiş ilk dersi: süren ders de "sıradaki"dir. */
export const siradakiDers = (dersler: readonly OgretmenDersGorunumu[], sunucuSaati: string | undefined) =>
  dersler.find((d) => d.durum === "yayinda" && Date.parse(d.bitisAt) > Date.parse(sunucuSaati ?? new Date().toISOString()));

/** Yoklaması eksik ve hâlâ girilebilen dersler, en eski üstte; aynı ders iki listeden gelse de bir kez. */
export const yoklamaBekleyenler = (dersler: readonly OgretmenDersGorunumu[]) =>
  [...new Map(dersler.map((d) => [d.id, d])).values()].filter((d) => d.yoklamaEksik > 0 && d.eylemler.yoklamaGirilebilir).sort((a, b) => a.baslangicAt.localeCompare(b.baslangicAt));

/**
 * Görünümlerin üstünde yaşar: yerleşim değişince yoklama işaretleri korunur. İşaretler yalnız bellekte ve yalnız `randevuId -> durum`
 * (ad yok, depolamaya yazılmaz); sunucuya yalnız "Dersi tamamla" ile tek idempotent istek gider (L-13). Eylem kararı sunucudandır (L-18).
 */
function useOgretmenGunCekirdek() {
  const { pathname } = useLocation();
  const mod: Mod = pathname.startsWith("/program") ? "program" : pathname.startsWith("/gecmis") ? "gecmis" : "bugun";
  const eslesme = /^\/(?:bugun|program|gecmis)\/([^/]+)$/.exec(pathname);
  const dersId = eslesme?.[1] ? decodeURIComponent(eslesme[1]) : null;
  const cevrimici = useCevrimici();
  const bugun = bugunTR();
  const [aralik, setAralik] = useState<"gun" | "hafta">("hafta");

  const sorgu = mod === "bugun" ? "" : mod === "program" ? (aralik === "gun" ? `gun=${bugun}` : `hafta=${bugun}`) : `hafta=${gunEkle(bugun, -7)}`;
  const liste = useSorgu(`ogretmen/dersler?${sorgu}`, (s) => ogretmenGunApi.program(sorgu, s));
  const detay = useSorgu(dersId ? `ogretmen/dersler/${dersId}` : null, (s) => ogretmenGunApi.ayrinti(dersId!, s));

  // Bugün: yoklaması bekleyen dersler bu haftadan ve geçen haftadan; ders kapanınca ya da süresi geçince düşer.
  const acilis = mod === "bugun" && !dersId;
  const buHafta = useSorgu(acilis ? `ogretmen/dersler?hafta=${bugun}` : null, (s) => ogretmenGunApi.program(`hafta=${bugun}`, s));
  const gecenHafta = useSorgu(acilis ? `ogretmen/dersler?hafta=${gunEkle(bugun, -7)}` : null, (s) => ogretmenGunApi.program(`hafta=${gunEkle(bugun, -7)}`, s));
  const siradakiId = acilis ? siradakiDers(liste.veri?.dersler ?? [], liste.veri?.sunucuSaati)?.id : undefined;
  // Süren dersin yoklaması kendi bloğunda; burada yalnız bitmiş dersler.
  const yoklamaBekleyen = acilis ? yoklamaBekleyenler([...(gecenHafta.veri?.dersler ?? []), ...(buHafta.veri?.dersler ?? []), ...(liste.veri?.dersler ?? [])]).filter((d) => d.id !== siradakiId) : [];
  const siradakiKayitlar = useSorgu(siradakiId ? `ogretmen/dersler/${siradakiId}` : null, (s) => ogretmenGunApi.ayrinti(siradakiId!, s)).veri?.kayitlar.filter(aktifMi) ?? [];

  const [taslak, setTaslak] = useState<Record<string, YoklamaDurumu>>({});
  const [eksikGoster, setEksikGoster] = useState(false);
  const [ozetAcik, setOzetAcik] = useState(false);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);

  const kayitlar = detay.veri?.kayitlar ?? [];
  const aktif = kayitlar.filter(aktifMi);
  const deger = (k: OgretmenDersKaydi): YoklamaDurumu | undefined => taslak[k.randevuId] ?? k.yoklama?.durum;
  const eksik = aktif.filter((k) => deger(k) === undefined);

  const tamamlaYaz = useYazma((g: { id: string; yoklama: { randevuId: string; durum: YoklamaDurumu }[] }, ek) => ogretmenGunApi.tamamla(g.id, g.yoklama, ek.basliklar), { idempotent: true, gecersiz: ["ogretmen/dersler"] });
  const yapamadimYaz = useYazma((g: { id: string; gerekce: string }, ek) => ogretmenGunApi.yapamadim(g.id, g.gerekce, ek.basliklar), { idempotent: true, gecersiz: ["ogretmen/dersler"] });

  const akis = useHassasIslem<DersIslemi>({
    yurut: async (i, gerekce) => {
      await yapamadimYaz.calistir({ id: i.ders.id, gerekce });
      return "Yönetime bildirildi. Öğrencilerin hakkı korundu, telafi tanımlandı.";
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  async function yapamadimBaslat() {
    const d = detay.veri?.ders;
    if (!d) return;
    setSonuc(null);
    try {
      const o = await ogretmenGunApi.yapamadimOnizle(d.id);
      akis.baslat({ tur: "yapamadim", ders: d, etkilenen: o.etkilenenOgrenciSayisi });
    } catch (e) {
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    }
  }

  async function tamamlaGonder() {
    const d = detay.veri?.ders;
    if (!d) return;
    const yoklama = aktif.map((k) => ({ randevuId: k.randevuId, durum: deger(k)! }));
    try {
      await tamamlaYaz.calistir({ id: d.id, yoklama });
      setOzetAcik(false);
      setTaslak({});
      setSonuc({ tamam: true, mesaj: "Ders tamamlandı." });
      gecersizKil("ogretmen/dersler");
    } catch (e) {
      setOzetAcik(false);
      // Sunucu reddi: işaretler cihazda durur (L-13), metin gösterilir.
      setSonuc({ tamam: false, mesaj: `${hataMetniDan(e)} Girdikleriniz bu cihazda duruyor, tekrar deneyin.` });
    }
  }

  return {
    yoklamaBekleyen, siradakiKayitlar, mod, dersId, bugun, cevrimici, aralik, aralikYaz: setAralik,
    liste, baglantiYok: liste.baglantiYok || !cevrimici, detay, ders: detay.veri?.ders, kayitlar, aktif, eksik,
    deger, isaretle: (id: string, d: YoklamaDurumu) => { setTaslak((t) => ({ ...t, [id]: d })); setEksikGoster(false); },
    hepsiKatildi: () => { setTaslak((t) => { const y = { ...t }; for (const k of aktif) if (y[k.randevuId] === undefined && k.yoklama === null) y[k.randevuId] = "katildi"; return y; }); setEksikGoster(false); },
    girilen: aktif.length - eksik.length, eksikGoster,
    tamamlaDevam: () => { if (eksik.length > 0) { setEksikGoster(true); return; } setOzetAcik(true); },
    ozetAcik, ozetKapat: () => setOzetAcik(false), tamamlaGonder, tamamlaMesgul: tamamlaYaz.mesgul,
    yapamadimBaslat, akis, sonuc, sonucuKapat: () => { setSonuc(null); akis.setSonuc(null); },
  };
}

export type OgretmenGunCekirdek = ReturnType<typeof useOgretmenGunCekirdek>;
const Baglam = createContext<OgretmenGunCekirdek | null>(null);
export function OgretmenGunSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useOgretmenGunCekirdek()}>{children}</Baglam.Provider>;
}
export function useOgretmenGun(): OgretmenGunCekirdek {
  const o = useContext(Baglam);
  if (!o) throw new Error("OgretmenGunSaglayici eksik");
  return o;
}
