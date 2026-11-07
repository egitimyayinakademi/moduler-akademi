import { createContext, useContext, useState, type ReactNode } from "react";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { surumCakismasiMi, yazmaHataMetni } from "../../shared/yazmaHatasi";
import { ogretmenApi } from "../ogretmen/api";
import { kursApi, type Brans, type Kurs } from "./api";
import { adHatasi, atamaPlani, BOS_KURS, bransOzetleri, kursGovdesi, kurstanTaslak, kursuDenetle, type KursHatalari, type KursTaslak } from "./model";

export type KursKatmani =
  | { tur: "brans"; kayit: Brans | null; ad: string; hata?: string | undefined }
  | { tur: "kurs"; kayit: Kurs | null; bransId: string; taslak: KursTaslak; hatalar: KursHatalari }
  | { tur: "atama"; bransId: string; secili: string[] };

export type PasifIslemi = { tur: "brans" | "kurs"; id: string; ad: string };

export function pasifOzeti(i: PasifIslemi): IslemOzeti {
  return i.tur === "brans"
    ? { baslik: "Branşı pasifleştir", onayMetni: "Pasifleştir", satirlar: [`${i.ad} yeni kurs ve öğretmen ataması almaz.`, "Geçmiş kayıtları silinmez."] }
    : { baslik: "Kursu pasifleştir", onayMetni: "Pasifleştir", satirlar: [`${i.ad} için yeni ders açılamaz. Açılmış dersler sürer.`, "Geçmiş kayıtları silinmez."] };
}

/** Ekranın çekirdeği: görünümlerin üstünde yaşar, kısa kenarı 600-700 px cihaz dönünce açık form kaybolmaz. Seçili branş adreste durur. */
function useKursCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const branslar = useSorgu("branslar", kursApi.branslar);
  const kurslar = useSorgu("kurslar", kursApi.kurslar);
  const ogretmenler = useSorgu(izinVarMi(kullanici, "ogretmen.goruntule") ? "ogretmenler" : null, ogretmenApi.listele);

  const [katman, setKatman] = useState<KursKatmani | null>(null);
  const [yazmaHatasi, setYazmaHatasi] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);

  const pasif = useHassasIslem<PasifIslemi>({
    yurut: async (i, gerekce) => {
      if (i.tur === "brans") await kursApi.bransPasiflestir(i.id, gerekce);
      else await kursApi.kursPasiflestir(i.id, gerekce);
      gecersizKil(i.tur === "brans" ? "branslar" : "kurslar");
      return `${i.ad} pasifleştirildi.`;
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  const bransYaz = useYazma(async (k: Extract<KursKatmani, { tur: "brans" }>) => {
    if (k.kayit) await kursApi.bransGuncelle(k.kayit.id, { ad: k.ad.trim(), surum: k.kayit.surum });
    else await kursApi.bransEkle(k.ad.trim());
  }, { gecersiz: ["branslar", "ogretmenler"] });

  const kursYaz = useYazma(async (k: Extract<KursKatmani, { tur: "kurs" }>) => {
    if (k.kayit) await kursApi.kursGuncelle(k.kayit.id, { ...kursGovdesi(k.taslak), surum: k.kayit.surum });
    else await kursApi.kursEkle({ ...kursGovdesi(k.taslak), bransId: k.bransId });
  }, { gecersiz: ["kurslar"] });

  const atamaYaz = useYazma(async (k: Extract<KursKatmani, { tur: "atama" }>) => {
    const plan = atamaPlani(k.bransId, k.secili, ogretmenler.veri ?? []);
    if (plan.engel) throw new Error(plan.engel);
    try {
      for (const d of plan.degisen) await ogretmenApi.branslarDegistir(d.ogretmen.id, { branslar: d.branslar, surum: d.ogretmen.surum });
    } finally {
      gecersizKil("ogretmenler"); // Yarıda kalırsa da liste gerçeği göstersin.
    }
    return plan.degisen.length;
  });

  const ozetler = bransOzetleri(branslar.veri ?? [], kurslar.veri ?? [], ogretmenler.veri ?? []);
  const atanabilir = (ogretmenler.veri ?? []).filter((o) => o.durum === "aktif");

  function ac(k: KursKatmani) {
    setSonuc(null);
    setYazmaHatasi(null);
    setKatman(k);
  }

  function katmaniKapat() {
    setKatman(null);
    setYazmaHatasi(null);
  }

  function sunucuHatasi(e: unknown) {
    if (surumCakismasiMi(e)) {
      gecersizKil("branslar");
      gecersizKil("kurslar");
    }
    return e instanceof ApiHata ? yazmaHataMetni(e) : e instanceof Error && !(e instanceof TypeError) ? e.message : yazmaHataMetni(e);
  }

  async function kaydet() {
    if (!katman) return;
    setYazmaHatasi(null);
    try {
      if (katman.tur === "brans") {
        const hata = adHatasi(katman.ad);
        if (hata) return setKatman({ ...katman, hata });
        await bransYaz.calistir(katman);
        setSonuc(katman.kayit ? "Branş güncellendi." : `${katman.ad.trim()} eklendi.`);
      } else if (katman.tur === "kurs") {
        const hatalar = kursuDenetle(katman.taslak);
        if (Object.keys(hatalar).length > 0) return setKatman({ ...katman, hatalar });
        await kursYaz.calistir(katman);
        setSonuc(katman.kayit ? "Kurs güncellendi." : `${katman.taslak.ad.trim()} eklendi.`);
      } else {
        const sayi = await atamaYaz.calistir(katman);
        setSonuc(sayi ? "Öğretmen atamaları güncellendi." : "Atamalarda değişiklik yok.");
      }
      setKatman(null);
    } catch (e) {
      // Ad çakışması alanın altında, gerisi formun sonunda.
      const adCakismasi = e instanceof ApiHata && e.kod === "CAKISMA" && e.parametreler.alan === "ad";
      if (adCakismasi && katman.tur === "brans") setKatman({ ...katman, hata: yazmaHataMetni(e) });
      else if (adCakismasi && katman.tur === "kurs") setKatman({ ...katman, hatalar: { ...katman.hatalar, ad: yazmaHataMetni(e) } });
      else setYazmaHatasi(sunucuHatasi(e));
    }
  }

  return {
    duzenlenebilir: izinVarMi(kullanici, "kurs.duzenle"),
    cevrimici,
    yukleniyor: branslar.yukleniyor || kurslar.yukleniyor,
    hata: (!branslar.veri && branslar.hata) || (!kurslar.veri && kurslar.hata) || null,
    baglantiYok: branslar.baglantiYok || kurslar.baglantiYok || !cevrimici,
    yenile: () => {
      branslar.yenile();
      kurslar.yenile();
      ogretmenler.yenile();
    },
    ozetler,
    atanabilir,
    katman,
    yazmaHatasi,
    kaydediliyor: bransYaz.mesgul || kursYaz.mesgul || atamaYaz.mesgul,
    sonuc: sonuc ?? pasif.sonuc?.mesaj ?? null,
    sonucuKapat: () => {
      setSonuc(null);
      pasif.setSonuc(null);
    },
    pasif,
    bransEkle: () => ac({ tur: "brans", kayit: null, ad: "" }),
    bransDuzenle: (kayit: Brans) => ac({ tur: "brans", kayit, ad: kayit.ad }),
    kursEkle: (bransId: string) => ac({ tur: "kurs", kayit: null, bransId, taslak: BOS_KURS, hatalar: {} }),
    kursDuzenle: (kayit: Kurs) => ac({ tur: "kurs", kayit, bransId: kayit.bransId, taslak: kurstanTaslak(kayit), hatalar: {} }),
    atamaAc: (bransId: string) => ac({ tur: "atama", bransId, secili: atanabilir.filter((o) => o.branslar.some((b) => b.id === bransId)).map((o) => o.id) }),
    katmaniKapat,
    kaydet,
    bransAdYaz: (ad: string) => setKatman((k) => (k?.tur === "brans" ? { ...k, ad, hata: undefined } : k)),
    kursYaz: <A extends keyof KursTaslak>(alan: A, deger: KursTaslak[A]) =>
      setKatman((k) => {
        if (k?.tur !== "kurs") return k;
        const { [alan as keyof KursHatalari]: _silinen, ...hatalar } = k.hatalar;
        return { ...k, taslak: { ...k.taslak, [alan]: deger }, hatalar };
      }),
    atamaDegistir: (id: string) =>
      setKatman((k) => (k?.tur === "atama" ? { ...k, secili: k.secili.includes(id) ? k.secili.filter((x) => x !== id) : [...k.secili, id] } : k)),
  };
}

export type KursCekirdek = ReturnType<typeof useKursCekirdek>;

const Baglam = createContext<KursCekirdek | null>(null);

export function KursSaglayici({ children }: { children: ReactNode }) {
  const deger = useKursCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useKurslar(): KursCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("KursSaglayici eksik");
  return k;
}
