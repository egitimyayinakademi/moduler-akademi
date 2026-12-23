import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { useOturum } from "../../app/oturum";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { FINANS_AYAR_ANAHTARI, finansAyarApi } from "../finansayar/api";
import { finansApi, type IncelemeDurumu, type SatisGorunumu } from "./api";
import { INCELEME_METNI, kuyrukOzeti, onayEngeli, onaySonucuMetni, paraYaz } from "./model";

export const BEKLEYEN_ANAHTARI = "finans-bekleyen";

/** Gerekçe isteyen iki işlem: ret (hassas, şifre onayı gerekebilir) ve ara sonuç (eksik bilgi, tutar, yanlış hesap). */
export type FinansIslemi =
  | { tur: "reddet"; odemeId: string; ad: string; tutarKurus: number }
  | { tur: "incele"; odemeId: string; ad: string; tutarKurus: number; durum: IncelemeDurumu };

export function islemOzeti(i: FinansIslemi): IslemOzeti {
  if (i.tur === "reddet") {
    return {
      baslik: "Ödemeyi reddet",
      onayMetni: "Reddet",
      satirlar: [`${i.ad} · ${paraYaz(i.tutarKurus)}`, "Hak yazılmaz, satış iptal olur, yer tutmalar serbest kalır. Gerekçeyi öğrenci görür."],
    };
  }
  return {
    baslik: INCELEME_METNI[i.durum].baslik,
    onayMetni: "Gönder",
    satirlar: [`${i.ad} · ${paraYaz(i.tutarKurus)}`, "Ödeme karara bağlanmaz; gerekçe öğrenciye not olarak görünür."],
  };
}

type OnayGirdisi = { odemeId: string };

function useFinansCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const kuyruk = useSorgu(BEKLEYEN_ANAHTARI, finansApi.bekleyenler);
  const adlar = useSorgu("finans-ogrenciler", finansApi.ogrenciAdlari);
  // Ayar yüklenmeden ya da okunamadan kural açık sayılır; son söz veritabanında.
  const ikinciKisi = useSorgu(FINANS_AYAR_ANAHTARI, finansAyarApi.getir).veri?.["odeme.dort_goz"].deger !== 0;
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const [yazmaHatasi, setYazmaHatasi] = useState<string | null>(null);
  const [dekontHatasi, setDekontHatasi] = useState<string | null>(null);
  const [dekontMesgul, setDekontMesgul] = useState(false);
  const [simdi, setSimdi] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setSimdi(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const liste: SatisGorunumu[] = useMemo(() => kuyruk.veri ?? [], [kuyruk.veri]);
  // Seçili kayıt karara bağlanıp listeden düşerse sıradakine geçilir.
  const secili = liste.find((s) => s.odeme?.id === seciliId) ?? liste[0] ?? null;
  const siraNo = secili ? liste.indexOf(secili) : -1;
  const adDe = useCallback((s: SatisGorunumu) => adlar.veri?.[s.ogrenciId] ?? "Öğrenci", [adlar.veri]);

  const sec = useCallback((id: string) => { setSeciliId(id); setDekontHatasi(null); }, []);
  const git = useCallback((fark: number) => {
    if (liste.length === 0) return;
    const hedef = liste[Math.min(liste.length - 1, Math.max(0, (siraNo < 0 ? 0 : siraNo) + fark))];
    if (hedef?.odeme) sec(hedef.odeme.id);
  }, [liste, siraNo, sec]);

  const onayYaz = useYazma(async (g: OnayGirdisi, ek) => finansApi.onayla(g.odemeId, ek.basliklar["Idempotency-Key"] ?? ""), { idempotent: true });
  const hassasYaz = useYazma(
    async (g: { islem: FinansIslemi; gerekce: string }, ek) => {
      const anahtar = ek.basliklar["Idempotency-Key"] ?? "";
      if (g.islem.tur === "reddet") await finansApi.reddet(g.islem.odemeId, g.gerekce, anahtar);
      else await finansApi.incele(g.islem.odemeId, g.islem.durum, g.gerekce, anahtar);
    },
    { idempotent: true },
  );

  const hassas = useHassasIslem<FinansIslemi>({
    yurut: async (i, gerekce) => {
      await hassasYaz.calistir({ islem: i, gerekce });
      gecersizKil(BEKLEYEN_ANAHTARI);
      return i.tur === "reddet" ? "Ödeme reddedildi." : "Öğrenciye not gönderildi.";
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  async function onayla(s: SatisGorunumu) {
    if (!s.odeme) return;
    setYazmaHatasi(null);
    setSonuc(null);
    // İstemci engeli yalnız kolaylık; dört göz ve durum denetimi API ve veritabanında da yapılır.
    const engel = onayEngeli(s, kullanici.id, ikinciKisi);
    if (engel) { setYazmaHatasi(engel); return; }
    try {
      await onayYaz.calistir({ odemeId: s.odeme.id });
      gecersizKil(BEKLEYEN_ANAHTARI);
      setSonuc({ tamam: true, mesaj: `${adDe(s)} · ${paraYaz(s.odeme.tutarKurus)} onaylandı. ${onaySonucuMetni(s)}` });
    } catch (e) {
      setYazmaHatasi(yazmaHataMetni(e));
    }
  }

  async function dekontAc(s: SatisGorunumu) {
    const d = s.odeme?.dekont;
    if (!s.odeme || !d) return;
    setDekontHatasi(null);
    setDekontMesgul(true);
    try {
      const blob = await finansApi.dekontIndir(s.odeme.id);
      const adres = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = adres;
      a.download = `dekont.${d.tur}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(adres), 10_000);
    } catch (e) {
      setDekontHatasi(hataMetniDan(e));
    } finally {
      setDekontMesgul(false);
    }
  }

  return {
    kullaniciId: kullanici.id, ikinciKisi,
    cevrimici,
    yukleniyor: kuyruk.yukleniyor,
    hata: (!kuyruk.veri && kuyruk.hata) || null,
    baglantiYok: kuyruk.baglantiYok || !cevrimici,
    yenile: kuyruk.yenile,
    liste,
    secili,
    siraNo,
    sec,
    git,
    adDe,
    ozet: kuyrukOzeti(liste, simdi),
    simdi,
    sonuc,
    sonucuKapat: () => setSonuc(null),
    yazmaHatasi,
    mesgul: onayYaz.mesgul,
    onayla,
    dekontAc,
    dekontHatasi,
    dekontMesgul,
    hassas,
  };
}

export type FinansCekirdek = ReturnType<typeof useFinansCekirdek>;
const Baglam = createContext<FinansCekirdek | null>(null);

export function FinansSaglayici({ children }: { children: ReactNode }) {
  const deger = useFinansCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useFinans(): FinansCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("FinansSaglayici eksik");
  return k;
}
