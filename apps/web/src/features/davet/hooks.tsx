import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { apiPost } from "../../shared/api";
import { ApiHata, hataMetni, hataMetniDan } from "../../shared/hata";
import { POLITIKA_IPUCU, politikaMetni, yeniSifreDenetle, type YeniSifreHatalari } from "../sifre/politika";

export { POLITIKA_IPUCU };

/** Aynı akışın iki kullanımı: davet (ilk şifre) ve yönetimin verdiği yenileme bağlantısı. */
interface Kullanim {
  uc: string;
  girisDurumu: Record<string, true>;
  slogan: string;
  baslik: string;
  gecersizMetni: string;
}
const DAVET: Kullanim = {
  uc: "/oturum/davet-kabul",
  girisDurumu: { davetTamam: true },
  slogan: "Hesabınız hazır. Son adım şifrenizi belirlemek.",
  baslik: "Şifrenizi belirleyin",
  gecersizMetni: hataMetni("DAVET_GECERSIZ"),
};
const SIFRE_YENILE: Kullanim = {
  uc: "/oturum/parola-baglantisi",
  girisDurumu: { sifreTamam: true },
  slogan: "Yeni şifrenizi belirleyip kaldığınız yerden devam edin.",
  baslik: "Yeni şifrenizi belirleyin",
  gecersizMetni: "Bu şifre yenileme bağlantısı kullanılamıyor. Yeni bir bağlantı için akademiyle görüşün.",
};

/**
 * Web ve mobil davet görünümlerinin ortak çekirdeği. Görünümlerin üstünde yaşar: telefon yan çevrilip yerleşim değişse de belirteç kaybolmaz.
 * Belirteç adresin parçasından (#) bir kez okunur, ilk boyamadan önce adres çubuğundan silinir, yalnız bellekte durur ve işlem bitince silinir.
 * Şifre alanları denetimsizdir: değer React durumuna ve DOM `value` özniteliğine geçmez, gönderimde ref'ten okunur (B-35).
 */
function useDavetCekirdek(kullanim: Kullanim) {
  const { hash, pathname } = useLocation();
  const yonlen = useNavigate();
  const [ilkBelirtec] = useState(() => (hash.startsWith("#") && hash.length > 1 ? hash.slice(1) : null));
  const belirtec = useRef(ilkBelirtec);
  const sifreRef = useRef<HTMLInputElement>(null);
  const tekrarRef = useRef<HTMLInputElement>(null);
  const [gecersiz, setGecersiz] = useState(ilkBelirtec === null);
  const [gorunur, setGorunur] = useState(false);
  const [alanHatalari, setAlanHatalari] = useState<YeniSifreHatalari>({});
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
    const yeni = yeniSifreDenetle(sifre, tekrar);
    setAlanHatalari(yeni);
    setHata(null);
    if (yeni.sifre) return sifreRef.current?.focus();
    if (yeni.tekrar) return tekrarRef.current?.focus();
    if (!belirtec.current) return setGecersiz(true);

    setMesgul(true);
    alanlariBosalt();
    try {
      await apiPost(kullanim.uc, { belirtec: belirtec.current, parola: sifre });
      belirtec.current = null;
      yonlen("/giris", { replace: true, state: kullanim.girisDurumu });
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "DAVET_GECERSIZ") {
        belirtec.current = null;
        setGecersiz(true);
      } else if (e instanceof ApiHata && e.kod === "DOGRULAMA_HATASI") {
        setAlanHatalari({ sifre: politikaMetni(e.parametreler.kural) });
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
    slogan: kullanim.slogan,
    baslik: kullanim.baslik,
    gecersizMetni: kullanim.gecersizMetni,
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
  return <Baglam.Provider value={useDavetCekirdek(DAVET)}>{children}</Baglam.Provider>;
}

export function SifreYenileSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useDavetCekirdek(SIFRE_YENILE)}>{children}</Baglam.Provider>;
}

export function useDavet(): DavetCekirdek {
  const d = useContext(Baglam);
  if (!d) throw new Error("DavetSaglayici eksik");
  return d;
}
