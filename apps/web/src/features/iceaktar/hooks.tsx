import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useOturumBaglami } from "../../app/oturum";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { iceAktarApi, type OnIzlemeYaniti } from "./api";
import { aktarilabilir, dosyaBoyutuHatasi, sonucMetni } from "./model";

export const GECMIS_ANAHTARI = "ice-aktar-gecmis";

/** Şifre onayı gerektirebilen iki işlem. Şifre yalnız `yenidenDogrula` çağrısına geçer, burada saklanmaz. */
export type AktarimIslemi = { tur: "uygula" } | { tur: "iptal"; id: string };

function useIceAktarCekirdek() {
  const { api } = useOturumBaglami();
  const cevrimici = useCevrimici();
  const gecmis = useSorgu(GECMIS_ANAHTARI, iceAktarApi.gecmis);
  // Dosya metni yalnız bellekte: kişi verisi içerir, depolanmaz, günlüğe yazılmaz.
  const [metin, setMetin] = useState<string | null>(null);
  const [dosyaAdi, setDosyaAdi] = useState("");
  const [onizleme, setOnizleme] = useState<OnIzlemeYaniti | null>(null);
  const [okuyor, setOkuyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const [onay, setOnay] = useState<AktarimIslemi | null>(null);
  const [guvenlik, setGuvenlik] = useState<AktarimIslemi | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const sifirla = useCallback(() => {
    setMetin(null);
    setDosyaAdi("");
    setOnizleme(null);
    setHata(null);
  }, []);

  async function dosyaSec(dosya: File) {
    setSonuc(null);
    setHata(null);
    setOnizleme(null);
    const boyut = dosyaBoyutuHatasi(dosya.size);
    if (boyut) {
      setHata(boyut);
      return;
    }
    setOkuyor(true);
    try {
      const m = await dosya.text();
      setMetin(m);
      setDosyaAdi(dosya.name);
      setOnizleme(await iceAktarApi.onizle(m));
    } catch (e) {
      setMetin(null);
      setHata(yazmaHataMetni(e));
    } finally {
      setOkuyor(false);
    }
  }

  async function yurut(i: AktarimIslemi) {
    setMesgul(true);
    setHata(null);
    try {
      if (i.tur === "uygula") {
        if (metin === null) return;
        const y = await iceAktarApi.uygula(metin);
        setSonuc({ tamam: true, mesaj: sonucMetni(y) });
        sifirla();
      } else {
        const y = await iceAktarApi.iptal(i.id);
        setSonuc({ tamam: true, mesaj: `Aktarım geri alındı: ${y.iptalEdilen} öğrenci arşive taşındı, açılış hakları ters kayıtla kapatıldı.` });
      }
      gecersizKil(GECMIS_ANAHTARI);
      setOnay(null);
      setGuvenlik(null);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "YENIDEN_DOGRULAMA_GEREKLI") {
        setOnay(null);
        setGuvenlik(i);
        return;
      }
      setOnay(null);
      setGuvenlik(null);
      setSonuc({ tamam: false, mesaj: yazmaHataMetni(e) });
    } finally {
      setMesgul(false);
    }
  }

  async function guvenlikOnayla(parola: string) {
    await api.yenidenDogrula(parola);
    if (guvenlik) await yurut(guvenlik);
  }

  return {
    cevrimici, gecmis, dosyaAdi, onizleme, okuyor, hata, sonuc, onay, guvenlik, mesgul,
    aktarilabilir: aktarilabilir(onizleme),
    dosyaSec, sifirla, yurut,
    onayiAc: (i: AktarimIslemi) => { setSonuc(null); setOnay(i); },
    onayiKapat: () => setOnay(null),
    guvenligiKapat: () => setGuvenlik(null),
    guvenlikOnayla,
    sonucuKapat: () => setSonuc(null),
  };
}

export type IceAktarCekirdek = ReturnType<typeof useIceAktarCekirdek>;
const Baglam = createContext<IceAktarCekirdek | null>(null);

export function IceAktarSaglayici({ children }: { children: ReactNode }) {
  const deger = useIceAktarCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useIceAktar(): IceAktarCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("IceAktarSaglayici eksik");
  return k;
}
