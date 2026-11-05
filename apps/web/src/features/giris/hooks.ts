import { useRef, useState, type FormEvent } from "react";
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
 * Parola, kod ve giriş bileti yalnız bellekte durur; depolamaya, konsola, adrese yazılmaz.
 * Parola ilk adım geçilince, bilet geri dönülünce silinir.
 */
export function useGiris() {
  const { api, oturumAc, durum } = useOturumBaglami();
  const [adim, setAdim] = useState<GirisAdimi>("kimlik");
  const [eposta, setEposta] = useState("");
  const [parola, setParola] = useState("");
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

  async function kimlikGonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (mesgul) return;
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
      const { girisBileti } = await api.giris(eposta.trim(), parola);
      bilet.current = girisBileti;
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

  /** Kod adımından çıkış: bilet ve kod silinir, e-posta kalır, şifre yeniden istenir (yeni kod gönderilir). */
  function geri() {
    bilet.current = null;
    setKodHam("");
    setParola("");
    setAlanHatalari({});
    setHata(null);
    setAdim("kimlik");
  }

  const sureDoldu = durum.durum === "yok" && durum.neden === "sure" && !denendi;

  return {
    adim,
    eposta,
    setEposta,
    parola,
    setParola,
    kod,
    setKod,
    parolaGorunur,
    parolaGorunurDegistir: () => setParolaGorunur((g) => !g),
    alanHatalari,
    hata,
    uyari: sureDoldu ? hataMetni("OTURUM_YOK") : null,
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
