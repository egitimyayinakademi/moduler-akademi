import { createContext, useContext, useState, type ReactNode } from "react";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { surumCakismasiMi, yazmaHataMetni } from "../../shared/yazmaHatasi";
import { paketApi, type PaketTanimi } from "./api";
import { BOS_PAKET, bransaGore, paketGovdesi, paketiDenetle, paketTaslagi, type PaketHatalari, type PaketTaslak } from "./model";

export interface PaketKatmani {
  kayit: PaketTanimi | null;
  taslak: PaketTaslak;
  hatalar: PaketHatalari;
}

export type PasifIslemi = { id: string; ad: string };

export function pasifOzeti(i: PasifIslemi): IslemOzeti {
  return {
    baslik: "Paketi pasifleştir",
    onayMetni: "Pasifleştir",
    satirlar: [`${i.ad} yeni satışta görünmez.`, "Daha önce satılan paketler ve kalan haklar değişmez. Paket silinmez."],
  };
}

/** Ekranın çekirdeği: görünümlerin üstünde yaşar; cihaz dönünce açık form kaybolmaz. */
function usePaketCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const paketler = useSorgu("paketler", paketApi.listele);
  const branslar = useSorgu("branslar", paketApi.branslar);
  const [katman, setKatman] = useState<PaketKatmani | null>(null);
  const [yazmaHatasi, setYazmaHatasi] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);

  const pasif = useHassasIslem<PasifIslemi>({
    yurut: async (i, gerekce) => {
      await paketApi.pasiflestir(i.id, gerekce);
      gecersizKil("paketler");
      return `${i.ad} pasifleştirildi.`;
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  const yaz = useYazma(async (k: PaketKatmani) => {
    const g = paketGovdesi(k.taslak);
    if (k.kayit) await paketApi.guncelle(k.kayit.id, { ...g, surum: k.kayit.surum });
    else await paketApi.ekle({ ...g, tur: k.taslak.tur, bransId: k.taslak.bransId });
  }, { gecersiz: ["paketler"] });

  const aktifBranslar = (branslar.veri ?? []).filter((b) => b.aktif);
  const gruplar = bransaGore(paketler.veri ?? [], branslar.veri ?? []);

  function ac(k: PaketKatmani) {
    setSonuc(null);
    setYazmaHatasi(null);
    setKatman(k);
  }

  async function kaydet() {
    if (!katman) return;
    setYazmaHatasi(null);
    const hatalar = paketiDenetle(katman.taslak, !katman.kayit);
    if (Object.keys(hatalar).length > 0) return setKatman({ ...katman, hatalar });
    try {
      await yaz.calistir(katman);
      setSonuc(katman.kayit ? "Paket güncellendi." : `${katman.taslak.ad.trim()} eklendi.`);
      setKatman(null);
    } catch (e) {
      if (surumCakismasiMi(e)) { gecersizKil("paketler"); }
      const adCakismasi = e instanceof ApiHata && e.kod === "CAKISMA" && e.parametreler.alan === "ad";
      if (adCakismasi) setKatman({ ...katman, hatalar: { ...katman.hatalar, ad: yazmaHataMetni(e) } });
      else setYazmaHatasi(yazmaHataMetni(e));
    }
  }

  return {
    duzenlenebilir: izinVarMi(kullanici, "paket.duzenle"),
    cevrimici,
    yukleniyor: paketler.yukleniyor || branslar.yukleniyor,
    hata: (!paketler.veri && paketler.hata) || (!branslar.veri && branslar.hata) || null,
    baglantiYok: paketler.baglantiYok || branslar.baglantiYok || !cevrimici,
    yenile: () => { paketler.yenile(); branslar.yenile(); },
    paketler: paketler.veri ?? [],
    gruplar,
    aktifBranslar,
    katman,
    yazmaHatasi,
    kaydediliyor: yaz.mesgul,
    sonuc: sonuc ?? pasif.sonuc?.mesaj ?? null,
    sonucuKapat: () => { setSonuc(null); pasif.setSonuc(null); },
    pasif,
    ekle: () => ac({ kayit: null, taslak: { ...BOS_PAKET, bransId: aktifBranslar[0]?.id ?? "" }, hatalar: {} }),
    duzenle: (kayit: PaketTanimi) => ac({ kayit, taslak: paketTaslagi(kayit), hatalar: {} }),
    katmaniKapat: () => { setKatman(null); setYazmaHatasi(null); },
    kaydet,
    alanYaz: <A extends keyof PaketTaslak>(alan: A, deger: PaketTaslak[A]) =>
      setKatman((k) => {
        if (!k) return k;
        const { [alan as keyof PaketHatalari]: _silinen, ...hatalar } = k.hatalar;
        return { ...k, taslak: { ...k.taslak, [alan]: deger }, hatalar };
      }),
  };
}

export type PaketCekirdek = ReturnType<typeof usePaketCekirdek>;
const Baglam = createContext<PaketCekirdek | null>(null);

export function PaketSaglayici({ children }: { children: ReactNode }) {
  const deger = usePaketCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function usePaketler(): PaketCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("PaketSaglayici eksik");
  return k;
}
