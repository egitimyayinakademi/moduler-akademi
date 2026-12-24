import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigationType } from "react-router";
import { izinVarMi, useOturum } from "../../app/oturum";
import { apiGet, apiPost } from "../../shared/api";
import { hataMetniDan } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { anahtarUret, gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { useHassasIslem } from "../../app/hassasIslem";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import type { PersonelRandevuGorunumu } from "../ders/api";
import { ogrenciApi, type OgrenciSatiri } from "../ogrenci/api";

const semaR: Sema<PersonelRandevuGorunumu> = { safeParse: (v) => (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" && typeof (v as { ogrenciAd?: unknown }).ogrenciAd === "string" ? { success: true, data: v as PersonelRandevuGorunumu } : { success: false }) };

export type Kapsam = "yaklasan" | "gecmis";

/** İstisna (G-15): süre dışı iptal ya da "Katılmadı" için hak iadesi. Anahtar işlem başında üretilir: şifre onayından sonra aynı istek aynı anahtarla gider. */
export interface IstisnaIslemi { randevu: PersonelRandevuGorunumu; tur: "iptal" | "katilmadi"; anahtar: string }

/** Hangi istisna uygulanabilir: süresi geçmiş onaylı randevu iptal eder, "Katılmadı" hakkı geri verir; başkası için eylem yok. */
export function istisnaTuru(r: PersonelRandevuGorunumu): "iptal" | "katilmadi" | null {
  if (r.durum === "onaylandi" && !r.iptalEdilebilir) return "iptal";
  if (r.durum === "katilmadi") return "katilmadi";
  return null;
}

/**
 * Bir öğrencinin randevuları (yönetim): Dersler ekranının içinde yaşar (kararlar/22), ayrı sayfası yok. Öğrenci aramayla ya da ders panelindeki ada basınca
 * (`Link state`) seçilir; adres çubuğuna kişi bilgisi yazılmaz.
 */
function useRandevularCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const yazabilir = izinVarMi(kullanici, "randevu.duzenle");
  const istisnaVerebilir = izinVarMi(kullanici, "randevu.istisna");
  const ogrenciGorur = izinVarMi(kullanici, "ogrenci.goruntule");
  const [ara, setAra] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => { const t = setTimeout(() => setUygulanan(ara.trim()), 250); return () => clearTimeout(t); }, [ara]);
  const adaylar = useSorgu(ogrenciGorur && uygulanan.length >= 2 ? `ogrenciler?ara=${uygulanan}` : null, (s) => ogrenciApi.listele(uygulanan, s));
  const [ogrenci, setOgrenci] = useState<Pick<OgrenciSatiri, "id" | "adSoyad"> | null>(null);
  const [secili, setSecili] = useState<string | null>(null);
  const konum = useLocation();
  const gecis = useNavigationType();
  const [gelen, setGelen] = useState<string | null>(null);
  if (gelen !== konum.key) {
    setGelen(konum.key);
    const g = (konum.state as { ogrenci?: { id?: unknown; adSoyad?: unknown } } | null)?.ogrenci;
    if (g && typeof g.id === "string" && typeof g.adSoyad === "string") { setOgrenci({ id: g.id, adSoyad: g.adSoyad }); setSecili(null); }
    // Menüden yeniden "Dersler": ders listesine dönülür. Alt sayfanın geri tuşu (POP) öğrenciyi kapatmaz.
    else if (gecis === "PUSH") setOgrenci(null);
  }
  const [kapsam, setKapsam] = useState<Kapsam>("yaklasan");
  const liste = useSorgu(ogrenci ? `randevular?ogrenciId=${ogrenci.id}&kapsam=${kapsam}` : null, (s) =>
    apiGet(`/randevular?ogrenciId=${encodeURIComponent(ogrenci!.id)}&kapsam=${kapsam}`, s).then((y) => listeCoz<PersonelRandevuGorunumu>(semaR, y, "randevular")));
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const iptalYaz = useYazma((id: string, ek) => apiPost(`/randevular/${encodeURIComponent(id)}/iptal`, {}, ek.basliklar), { idempotent: true, gecersiz: ["randevular", "ders-oturumlari"] });

  const istisnaAkis = useHassasIslem<IstisnaIslemi>({
    yurut: async (i, gerekce) => {
      await apiPost(`/randevular/${encodeURIComponent(i.randevu.id)}/istisna`, { gerekce }, { "Idempotency-Key": i.anahtar });
      gecersizKil("randevular");
      gecersizKil("ders-oturumlari");
      setSecili(null);
      return "İstisna kaydedildi, ders hakkı geri verildi.";
    },
    hataCevir: (e) => { gecersizKil("randevular"); return { metin: yazmaHataMetni(e) || hataMetniDan(e) }; },
  });
  const istisnaBaslat = (r: PersonelRandevuGorunumu) => {
    const tur = istisnaTuru(r);
    if (tur) { setSonuc(null); istisnaAkis.baslat({ randevu: r, tur, anahtar: anahtarUret() }); }
  };

  async function iptal(id: string) {
    try {
      await iptalYaz.calistir(id);
      setSonuc({ tamam: true, mesaj: "Randevu iptal edildi, ders hakkı geri verildi." });
      setSecili(null);
    } catch (e) {
      gecersizKil("randevular");
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) || hataMetniDan(e) });
    }
  }

  return {
    cevrimici, yazabilir, istisnaVerebilir, istisnaAkis, istisnaBaslat, ogrenciGorur, ara, araYaz: setAra, adaylar,
    ogrenci, ogrenciSec: (o: Pick<OgrenciSatiri, "id" | "adSoyad">) => { setOgrenci(o); setSecili(null); setSonuc(null); setAra(""); }, ogrenciTemizle: () => { setOgrenci(null); setSecili(null); },
    kapsam, kapsamDegistir: (k: Kapsam) => { setKapsam(k); setSecili(null); },
    liste, secili: liste.veri?.find((r) => r.id === secili), sec: setSecili, sonuc, sonucuKapat: () => setSonuc(null), iptal, iptalMesgul: iptalYaz.mesgul,
    baglantiYok: liste.baglantiYok || !cevrimici,
  };
}

export type RandevularCekirdek = ReturnType<typeof useRandevularCekirdek>;
const Baglam = createContext<RandevularCekirdek | null>(null);
export function RandevularSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useRandevularCekirdek()}>{children}</Baglam.Provider>;
}
export function useRandevular(): RandevularCekirdek {
  const r = useContext(Baglam);
  if (!r) throw new Error("RandevularSaglayici eksik");
  return r;
}
