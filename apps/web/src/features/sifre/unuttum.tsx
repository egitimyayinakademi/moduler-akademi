import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { sifreApi } from "./api";
import { politikaMetni, yeniSifreDenetle, type YeniSifreHatalari } from "./politika";

export const KOD_UZUNLUGU = 6;
export const KAPALI_METNI = "Şifre yenileme kodu şu anda gönderilemiyor. Akademiyi arayın; size yeni şifre belirleyebileceğiniz tek kullanımlık bir bağlantı gönderirler.";
export const KOD_METNI = `Bu e-posta bir hesaba aitse ${KOD_UZUNLUGU} haneli bir kod gönderdik. Gelmediyse istenmeyen posta klasörüne bakın ya da akademiden yenileme bağlantısı isteyin.`;

type Hatalar = YeniSifreHatalari & { eposta?: string; kod?: string };

/**
 * Şifremi unuttum: e-posta -> kod + yeni şifre -> giriş ekranı. Kod gönderimi kapalıysa (e-posta sunucusu yok) kişi boşuna bekletilmez, akademiye yönlendirilir.
 * Görünümlerin üstünde yaşar: telefon yan çevrilince bilet kaybolmaz. Bilet, kod ve şifre depolamaya, adrese, konsola yazılmaz; oturum açılmaz.
 */
function useUnuttumCekirdek() {
  const yonlen = useNavigate();
  const [durum, setDurum] = useState<"yukleniyor" | "hata" | "kapali" | "eposta" | "kod">("yukleniyor");
  const [deneme, setDeneme] = useState(0);
  const [eposta, setEposta] = useState("");
  const [kod, setKodHam] = useState("");
  const [gorunur, setGorunur] = useState(false);
  const [alanHatalari, setAlanHatalari] = useState<Hatalar>({});
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const bilet = useRef<string | null>(null);
  const epostaRef = useRef<HTMLInputElement>(null);
  const kodRef = useRef<HTMLInputElement>(null);
  const sifreRef = useRef<HTMLInputElement>(null);
  const tekrarRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const iptal = new AbortController();
    sifreApi.kodAcikMi(iptal.signal).then(
      (acik) => { if (!iptal.signal.aborted) setDurum(acik ? "eposta" : "kapali"); },
      (e: unknown) => {
        if (iptal.signal.aborted) return;
        setHata(hataMetniDan(e));
        setDurum("hata");
      },
    );
    return () => iptal.abort();
  }, [deneme]);

  function sifreleriBosalt() {
    for (const r of [sifreRef, tekrarRef]) if (r.current) r.current.value = "";
  }

  async function epostaGonder(olay: FormEvent) {
    olay.preventDefault();
    if (mesgul) return;
    setHata(null);
    if (!/^\S+@\S+\.\S+$/.test(eposta.trim())) {
      setAlanHatalari({ eposta: "Geçerli bir e-posta adresi yazın." });
      return epostaRef.current?.focus();
    }
    setAlanHatalari({});
    setMesgul(true);
    try {
      bilet.current = await sifreApi.kodIste(eposta.trim());
      setKodHam("");
      setDurum("kod");
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "BULUNAMADI") setDurum("kapali");
      else setHata(hataMetniDan(e));
    } finally {
      setMesgul(false);
    }
  }

  async function yenile(olay: FormEvent) {
    olay.preventDefault();
    if (mesgul) return;
    const sifre = sifreRef.current?.value ?? "";
    const hatalar: Hatalar = kod.length === KOD_UZUNLUGU ? yeniSifreDenetle(sifre, tekrarRef.current?.value ?? "") : { kod: `Kod ${KOD_UZUNLUGU} haneli olmalı.` };
    setAlanHatalari(hatalar);
    setHata(null);
    if (hatalar.kod) return kodRef.current?.focus();
    if (hatalar.sifre) return sifreRef.current?.focus();
    if (hatalar.tekrar) return tekrarRef.current?.focus();
    if (!bilet.current) return geri();
    setMesgul(true);
    try {
      await sifreApi.yenile(bilet.current, kod, sifre);
      bilet.current = null;
      sifreleriBosalt();
      yonlen("/giris", { replace: true, state: { sifreTamam: true } });
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "KOD_GECERSIZ") {
        setKodHam("");
        setHata(hataMetniDan(e));
        kodRef.current?.focus();
      } else if (e instanceof ApiHata && e.kod === "DOGRULAMA_HATASI") {
        sifreleriBosalt();
        setAlanHatalari({ sifre: politikaMetni(e.parametreler.kural) });
        sifreRef.current?.focus();
      } else {
        setHata(hataMetniDan(e));
      }
    } finally {
      setMesgul(false);
    }
  }

  function geri() {
    bilet.current = null;
    sifreleriBosalt();
    setKodHam("");
    setGorunur(false);
    setAlanHatalari({});
    setHata(null);
    setDurum("eposta");
  }

  return {
    durum, eposta, setEposta, kod,
    setKod: (d: string) => setKodHam(d.replace(/\D/g, "").slice(0, KOD_UZUNLUGU)),
    gorunur, gorunurDegistir: () => setGorunur((g) => !g),
    alanHatalari, hata, mesgul, epostaRef, kodRef, sifreRef, tekrarRef, epostaGonder, yenile, geri,
    tekrarDene: () => {
      setHata(null);
      setDurum("yukleniyor");
      setDeneme((d) => d + 1);
    },
  };
}

type UnuttumCekirdek = ReturnType<typeof useUnuttumCekirdek>;
const Baglam = createContext<UnuttumCekirdek | null>(null);

export function UnuttumSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useUnuttumCekirdek()}>{children}</Baglam.Provider>;
}

export function useUnuttum(): UnuttumCekirdek {
  const u = useContext(Baglam);
  if (!u) throw new Error("UnuttumSaglayici eksik");
  return u;
}
