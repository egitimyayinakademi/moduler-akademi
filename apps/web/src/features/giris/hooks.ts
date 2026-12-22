import { useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import { useOturumBaglami } from "../../app/oturum";
import { ApiHata, hataMetni, hataMetniDan } from "../../shared/hata";

export type GirisAdimi = "kimlik" | "kod";

export const KOD_UZUNLUGU = 6;

interface AlanHatalari {
  eposta?: string;
  parola?: string;
  kod?: string;
}

/**
 * Web ve mobil giriş görünümlerinin ortak çekirdeği: aynı adımlar, aynı doğrulama, farklı yerleşim.
 * Kod ve giriş bileti yalnız bellekte durur; depolamaya, konsola, adrese yazılmaz.
 * Şifre alanı denetimsizdir: değer React durumuna ve DOM `value` özniteliğine geçmez, gönderimde ref'ten okunur.
 * Şifre ilk adım geçilince, bilet geri dönülünce silinir.
 */
export function useGiris() {
  const { api, oturumAc, durum } = useOturumBaglami();
  const konum = useLocation();
  const [adim, setAdim] = useState<GirisAdimi>("kimlik");
  const [eposta, setEposta] = useState("");
  const [kod, setKodHam] = useState("");
  const [parolaGorunur, setParolaGorunur] = useState(false);
  const [alanHatalari, setAlanHatalari] = useState<AlanHatalari>({});
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [denendi, setDenendi] = useState(false);
  const bilet = useRef<string | null>(null);
  const epostaRef = useRef<HTMLInputElement>(null);
  const parolaRef = useRef<HTMLInputElement>(null);
  const kodRef = useRef<HTMLInputElement>(null);

  /** Yapıştırılan "123 456" gibi değerler de 6 rakama iner. */
  const setKod = (deger: string) => setKodHam(deger.replace(/\D/g, "").slice(0, KOD_UZUNLUGU));
  const setParola = (deger: string) => {
    if (parolaRef.current) parolaRef.current.value = deger;
  };

  async function kimlikGonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (mesgul) return;
    const parola = parolaRef.current?.value ?? "";
    const yeni: AlanHatalari = {};
    if (!eposta.trim()) yeni.eposta = "E-posta adresinizi girin.";
    if (!parola) yeni.parola = "Şifrenizi girin.";
    setAlanHatalari(yeni);
    setHata(null);
    setDenendi(true);
    if (yeni.eposta) return epostaRef.current?.focus();
    if (yeni.parola) return parolaRef.current?.focus();

    setMesgul(true);
    try {
      const y = await api.giris(eposta.trim(), parola);
      if ("kullanici" in y) {
        setParola("");
        return oturumAc(y.kullanici);
      }
      bilet.current = y.girisBileti;
      setParola("");
      setParolaGorunur(false);
      setKodHam("");
      setAdim("kod");
    } catch (e) {
      setHata(hataMetniDan(e));
      if (e instanceof ApiHata && e.kod === "GIRIS_BASARISIZ") {
        setParola("");
        parolaRef.current?.focus();
      }
    } finally {
      setMesgul(false);
    }
  }

  async function kodGonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (mesgul) return;
    const yeni: AlanHatalari = {};
    if (!kod) yeni.kod = "Kodu girin.";
    else if (kod.length !== KOD_UZUNLUGU) yeni.kod = `Kod ${KOD_UZUNLUGU} haneli olmalı.`;
    setAlanHatalari(yeni);
    setHata(null);
    if (yeni.kod) return kodRef.current?.focus();
    if (!bilet.current) return geri();

    setMesgul(true);
    try {
      oturumAc(await api.kod(bilet.current, kod));
    } catch (e) {
      setHata(hataMetniDan(e));
      if (e instanceof ApiHata && e.kod === "KOD_GECERSIZ") {
        setKodHam("");
        kodRef.current?.focus();
      }
    } finally {
      setMesgul(false);
    }
  }

  /** Kod adımından çıkış: bilet ve kod silinir, e-posta kalır; şifre alanı boş açılır, yeniden istenir (yeni kod gönderilir). */
  function geri() {
    bilet.current = null;
    setKodHam("");
    setAlanHatalari({});
    setHata(null);
    setAdim("kimlik");
  }

  const gecis = konum.state as { davetTamam?: unknown; sifreTamam?: unknown } | null;
  const sureDoldu = durum.durum === "yok" && durum.neden === "sure" && !denendi;

  return {
    adim,
    eposta,
    setEposta,
    kod,
    setKod,
    parolaGorunur,
    parolaGorunurDegistir: () => setParolaGorunur((g) => !g),
    alanHatalari,
    hata,
    uyari: sureDoldu ? hataMetni("OTURUM_YOK") : null,
    // Davet ve şifre yenileme ekranından dönüş: yalnız bir bayrak taşınır, belirteç taşınmaz.
    bilgi: denendi ? null
      : gecis?.davetTamam === true ? "Şifreniz oluşturuldu. E-postanız ve yeni şifrenizle giriş yapın."
      : gecis?.sifreTamam === true ? "Şifreniz değişti. E-postanız ve yeni şifrenizle giriş yapın."
      : null,
    mesgul,
    epostaRef,
    parolaRef,
    kodRef,
    kimlikGonder,
    kodGonder,
    geri,
  };
}

export type GirisCekirdek = ReturnType<typeof useGiris>;
