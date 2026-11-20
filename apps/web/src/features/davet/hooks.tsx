import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { apiPost } from "../../shared/api";
import { ApiHata, hataMetni, hataMetniDan } from "../../shared/hata";

export const SIFRE_EN_AZ = 10;
export const POLITIKA_IPUCU = `En az ${SIFRE_EN_AZ} karakter olmalı, e-postanızı içermemeli.`;

interface AlanHatalari {
  sifre?: string;
  tekrar?: string;
}

/**
 * Web ve mobil davet görünümlerinin ortak çekirdeği. Görünümlerin üstünde yaşar: telefon yan çevrilip yerleşim değişse de belirteç kaybolmaz.
 * Belirteç adresin parçasından (#) bir kez okunur, ilk boyamadan önce adres çubuğundan silinir, yalnız bellekte durur ve işlem bitince silinir.
 * Şifre alanları denetimsizdir: değer React durumuna ve DOM `value` özniteliğine geçmez, gönderimde ref'ten okunur (B-35).
 */
function useDavetCekirdek() {
  const { hash, pathname } = useLocation();
  const yonlen = useNavigate();
  const [ilkBelirtec] = useState(() => (hash.startsWith("#") && hash.length > 1 ? hash.slice(1) : null));
  const belirtec = useRef(ilkBelirtec);
  const sifreRef = useRef<HTMLInputElement>(null);
  const tekrarRef = useRef<HTMLInputElement>(null);
  const [gecersiz, setGecersiz] = useState(ilkBelirtec === null);
  const [gorunur, setGorunur] = useState(false);
  const [alanHatalari, setAlanHatalari] = useState<AlanHatalari>({});
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  // Adres çubuğu ilk boyamadan önce temizlenir.
  useLayoutEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, []);
  // Yönlendirici durumu da temizlenir. Katman etkisinde olamaz: yönlendirici dinleyicisi üst bileşende, alttan sonra bağlanır, haber kaybolurdu.
  // Aynı sekmede yeni bağlantı açılırsa sayfa yeniden yüklenmez, yalnız parça değişir: yeni belirteç burada alınır (B-44).
  useEffect(() => {
    if (!hash) return;
    const yeni = hash.length > 1 ? hash.slice(1) : null;
    if (yeni && yeni !== belirtec.current) {
      belirtec.current = yeni;
      alanlariBosalt();
      setAlanHatalari({});
      setHata(null);
      setGecersiz(false);
    }
    yonlen(pathname, { replace: true });
  }, [hash, pathname, yonlen]);

  function alanlariBosalt() {
    if (sifreRef.current) sifreRef.current.value = "";
    if (tekrarRef.current) tekrarRef.current.value = "";
  }

  async function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (mesgul) return;
    const sifre = sifreRef.current?.value ?? "";
    const tekrar = tekrarRef.current?.value ?? "";
    const yeni: AlanHatalari = {};
    if (sifre.length < SIFRE_EN_AZ) yeni.sifre = `Şifre en az ${SIFRE_EN_AZ} karakter olmalı.`;
    else if (sifre !== tekrar) yeni.tekrar = "Şifreler aynı değil. İkisini de aynı yazın.";
    setAlanHatalari(yeni);
    setHata(null);
    if (yeni.sifre) return sifreRef.current?.focus();
    if (yeni.tekrar) return tekrarRef.current?.focus();
    if (!belirtec.current) return setGecersiz(true);

    setMesgul(true);
    alanlariBosalt();
    try {
      await apiPost("/oturum/davet-kabul", { belirtec: belirtec.current, parola: sifre });
      belirtec.current = null;
      yonlen("/giris", { replace: true, state: { davetTamam: true } });
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "DAVET_GECERSIZ") {
        belirtec.current = null;
        setGecersiz(true);
      } else if (e instanceof ApiHata && e.kod === "DOGRULAMA_HATASI") {
        const k = e.parametreler.kural;
        const neden = k === "PAROLA_EPOSTA_ICERIYOR" ? "Şifre e-postanızı içeremez." : k === "PAROLA_COK_KISA" ? `Şifre en az ${SIFRE_EN_AZ} karakter olmalı.` : k === "PAROLA_ZAYIF" ? "Bu şifre kolay tahmin ediliyor. Farklı karakterlerden oluşan, yaygın olmayan bir şifre seçin." : `Bu şifre kabul edilmedi. ${POLITIKA_IPUCU}`;
        setAlanHatalari({ sifre: neden });
        sifreRef.current?.focus();
      } else {
        setHata(hataMetniDan(e));
        sifreRef.current?.focus();
      }
    } finally {
      setMesgul(false);
    }
  }

  return {
    gecersiz,
    gecersizMetni: hataMetni("DAVET_GECERSIZ"),
    sifreRef,
    tekrarRef,
    gorunur,
    gorunurDegistir: () => setGorunur((g) => !g),
    alanHatalari,
    hata,
    mesgul,
    gonder,
  };
}

export type DavetCekirdek = ReturnType<typeof useDavetCekirdek>;

const Baglam = createContext<DavetCekirdek | null>(null);

export function DavetSaglayici({ children }: { children: ReactNode }) {
  const deger = useDavetCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useDavet(): DavetCekirdek {
  const d = useContext(Baglam);
  if (!d) throw new Error("DavetSaglayici eksik");
  return d;
}
