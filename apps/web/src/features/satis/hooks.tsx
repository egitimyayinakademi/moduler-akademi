import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { satisApi, type SatisGorunumu } from "./api";
import { BOS_SATIS, kimNeyiDenetle, ozetle, satisGovdesi, satisiDenetle, tutariDenetle, type SatisGovdesi, type SatisHatalari, type SatisTaslak } from "./model";
import { paraYaz } from "../paket/model";

export const ARAMA_EN_AZ = 2;

export function indirimOzeti(g: SatisGovdesi): IslemOzeti {
  return {
    baslik: "İndirimli satışı kaydet",
    onayMetni: "Satışı kaydet",
    satirlar: [`${paraYaz(g.indirimKurus)} indirim uygulanacak.`, "Gerekçe satış kaydına ve denetim kaydına yazılır."],
  };
}

/** Sihirbazın çekirdeği: web ve mobil görünümün üstünde yaşar; cihaz dönünce taslak ve adım kaybolmaz. */
function useSatisCekirdek() {
  const cevrimici = useCevrimici();
  const [taslak, setTaslak] = useState<SatisTaslak>(BOS_SATIS);
  const [hatalar, setHatalar] = useState<SatisHatalari>({});
  const [adim, setAdim] = useState(1);
  const [ara, setAra] = useState("");
  const [yazmaHatasi, setYazmaHatasi] = useState<string | null>(null);
  const [kayit, setKayit] = useState<SatisGorunumu | null>(null);
  const [kayitAdi, setKayitAdi] = useState("");

  const paketler = useSorgu("paketler", satisApi.paketler);
  // Genel Bakış, Aranacaklar ve öğrenci kaydından gelen satış öğrencisi seçili açılır; ad sunucudan okunur, adresteki kimliğe güvenilmez.
  const [adres, adresYaz] = useSearchParams();
  const istenen = adres.get("ogrenci");
  const hazir = useSorgu(istenen ? "satis-ogrenci:" : null, (s) => satisApi.ogrenciAra("", s)).veri?.find((o) => o.id === istenen);
  useEffect(() => {
    if (!hazir) return;
    setTaslak((t) => (t.ogrenciId ? t : { ...t, ogrenciId: hazir.id, ogrenciAd: hazir.adSoyad }));
    adresYaz({}, { replace: true });
  }, [hazir, adresYaz]);
  const arama = ara.trim();
  const ogrenciler = useSorgu(arama.length >= ARAMA_EN_AZ ? `satis-ogrenci:${arama}` : null, (s) => satisApi.ogrenciAra(arama, s));
  const aktifPaketler = useMemo(() => (paketler.veri ?? []).filter((p) => p.aktif && p.fiyatKurus > 0), [paketler.veri]);
  const paket = aktifPaketler.find((p) => p.id === taslak.paketId);
  const ozet = ozetle(paket, taslak.indirim);

  const yaz = useYazma(async (g: SatisGovdesi, ek) => satisApi.ekle(g, ek.basliklar["Idempotency-Key"] ?? ""), { idempotent: true, gecersiz: ["satislar"] });

  const hassas = useHassasIslem<SatisGovdesi>({
    yurut: async (g, gerekce) => {
      const s = await yaz.calistir({ ...g, indirimGerekce: gerekce });
      gecersizKil("satislar");
      setKayit(s);
      return null;
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  function alanYaz<A extends keyof SatisTaslak>(alan: A, deger: SatisTaslak[A]) {
    setTaslak((t) => ({ ...t, [alan]: deger }));
    setHatalar((h) => {
      const { [alan as keyof SatisHatalari]: _silinen, ...kalan } = h;
      return kalan;
    });
  }

  function ogrenciSec(id: string, ad: string) {
    setTaslak((t) => ({ ...t, ogrenciId: id, ogrenciAd: ad }));
    setHatalar((h) => ({ ...h, ogrenciId: undefined }));
    setAra("");
  }

  /** Mobil: adımdan ileri; hata varsa kalır. */
  function ileri(): boolean {
    const h = adim === 1 ? kimNeyiDenetle(taslak) : adim === 2 ? tutariDenetle(taslak, paket) : {};
    setHatalar(h);
    if (Object.keys(h).length > 0) return false;
    setAdim((a) => Math.min(3, a + 1));
    return true;
  }
  const geri = () => setAdim((a) => Math.max(1, a - 1));

  async function kaydet() {
    setYazmaHatasi(null);
    const h = satisiDenetle(taslak, paket);
    setHatalar(h);
    if (Object.keys(h).length > 0) {
      // Mobilde hata hangi adımdaysa oraya dön.
      if (h.ogrenciId || h.paketId) setAdim(1);
      else if (h.indirim) setAdim(2);
      return;
    }
    const g = satisGovdesi(taslak);
    setKayitAdi(taslak.ogrenciAd);
    if (g.indirimKurus > 0) {
      hassas.baslat(g); // gerekçe + yeniden doğrulama
      return;
    }
    try {
      setKayit(await yaz.calistir(g));
    } catch (e) {
      setYazmaHatasi(yazmaHataMetni(e));
    }
  }

  function yeniSatis() {
    setTaslak(BOS_SATIS);
    setHatalar({});
    setAdim(1);
    setAra("");
    setKayit(null);
    setYazmaHatasi(null);
  }

  return {
    cevrimici,
    taslak,
    hatalar,
    adim,
    ara,
    setAra,
    ogrenciler: arama.length >= ARAMA_EN_AZ ? (ogrenciler.veri ?? []).slice(0, 8) : [],
    ogrenciAraniyor: arama.length >= ARAMA_EN_AZ && ogrenciler.yukleniyor,
    ogrenciHatasi: arama.length >= ARAMA_EN_AZ ? ogrenciler.hata : null,
    paketler: aktifPaketler,
    paketYukleniyor: paketler.yukleniyor,
    paketHatasi: (!paketler.veri && paketler.hata) || null,
    paketYenile: paketler.yenile,
    baglantiYok: paketler.baglantiYok || !cevrimici,
    paket,
    ozet,
    kayit,
    kayitAdi,
    kaydediliyor: yaz.mesgul,
    yazmaHatasi,
    hassas,
    alanYaz,
    ogrenciSec,
    ileri,
    geri,
    kaydet,
    yeniSatis,
  };
}

export type SatisCekirdek = ReturnType<typeof useSatisCekirdek>;
const Baglam = createContext<SatisCekirdek | null>(null);

export function SatisSaglayici({ children }: { children: ReactNode }) {
  const deger = useSatisCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useSatis(): SatisCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("SatisSaglayici eksik");
  return k;
}
