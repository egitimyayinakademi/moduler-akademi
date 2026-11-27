import { useCallback, useState } from "react";
import { ApiHata, hataMetniDan } from "../shared/hata";
import { AltSayfa, GuvenlikOnayi, OnayOzeti, Pencere } from "../ui";
import { useOturumBaglami } from "./oturum";

export const GEREKCE_EN_AZ = 3;

export interface IslemOzeti {
  baslik: string;
  onayMetni: string;
  satirlar: readonly string[];
}

interface Secenek<I> {
  /** İşlemi yapar, başarı metnini döner. Şifre onayından sonra aynı işlem aynı gerekçeyle yeniden çalışır. */
  yurut: (islem: I, gerekce: string) => Promise<string | null>;
  /** Hatanın ekrandaki metni; undefined ise genel katalog. `kapat`: akış kapanır, metin ekran sonucuna gider (kayıt başkasınca değişti). */
  hataCevir?: (e: unknown, islem: I) => { metin: string; kapat?: boolean } | undefined;
  /** false dönerse gerekçe alanı çıkmaz ve aranmaz (ör. onay: sunucu gerekçe almaz). Verilmezse her işlem gerekçe ister. */
  gerekceIster?: (islem: I) => boolean;
}

/**
 * Sonuç özeti + gerekçe -> gerekirse şifre onayı -> işlem. Şifre yalnız `yenidenDogrula` çağrısına geçer, saklanmaz.
 * Sonraki ekranlar (ders iptali, randevu istisnası) aynı akışı kullanır.
 */
export function useHassasIslem<I>({ yurut, hataCevir, gerekceIster }: Secenek<I>) {
  const { api } = useOturumBaglami();
  const [islem, setIslem] = useState<I | null>(null);
  const [adim, setAdim] = useState<"onay" | "guvenlik" | null>(null);
  const [gerekce, setGerekceHam] = useState("");
  const [gerekceHatasi, setGerekceHatasi] = useState<string | undefined>();
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);

  const kapat = useCallback(() => {
    setIslem(null);
    setAdim(null);
    setGerekceHam("");
    setGerekceHatasi(undefined);
    setHata(null);
  }, []);

  function baslat(i: I) {
    setSonuc(null);
    setHata(null);
    setIslem(i);
    setAdim("onay");
  }

  async function calistir() {
    if (islem === null) return;
    setMesgul(true);
    setHata(null);
    try {
      const mesaj = await yurut(islem, gerekce.trim());
      kapat();
      if (mesaj) setSonuc({ tamam: true, mesaj });
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "YENIDEN_DOGRULAMA_GEREKLI") {
        setAdim("guvenlik");
        return;
      }
      const cevrilen = hataCevir?.(e, islem);
      if (cevrilen?.kapat) {
        kapat();
        setSonuc({ tamam: false, mesaj: cevrilen.metin });
        return;
      }
      setAdim("onay");
      setHata(cevrilen?.metin ?? hataMetniDan(e));
    } finally {
      setMesgul(false);
    }
  }

  const gerekceGerekli = islem === null || !gerekceIster || gerekceIster(islem);

  async function gonder() {
    if (mesgul) return;
    if (gerekceGerekli && gerekce.trim().length < GEREKCE_EN_AZ) {
      setGerekceHatasi(`Gerekçeyi en az ${GEREKCE_EN_AZ} karakterle yazın.`);
      return;
    }
    setGerekceHatasi(undefined);
    await calistir();
  }

  /** Başarısızsa reddeder, adım açık kalır; başarıda bekleyen işlem yinelenir. */
  async function guvenlikOnayla(parola: string) {
    await api.yenidenDogrula(parola);
    await calistir();
  }

  return {
    islem, adim, gerekce, gerekceHatasi, gerekceGerekli, mesgul, hata, sonuc, baslat, kapat, gonder, guvenlikOnayla,
    setSonuc,
    setGerekce: (d: string) => {
      setGerekceHam(d);
      setGerekceHatasi(undefined);
    },
    guvenliktenDon: () => setAdim("onay"),
  };
}

export type HassasIslem<I> = ReturnType<typeof useHassasIslem<I>>;

/** Akışın iki katmanı. Web `pencere`, mobil `alt-sayfa`; düzen görünümdedir. */
export function HassasAkis<I>({ akis, kabuk, ozetle }: { akis: HassasIslem<I>; kabuk: "pencere" | "alt-sayfa"; ozetle: (i: I) => IslemOzeti }) {
  const mobil = kabuk === "alt-sayfa";
  const Guvenlik = mobil ? AltSayfa : Pencere;
  if (akis.islem === null) return null;
  const ozet = ozetle(akis.islem);
  return (
    <>
      {akis.adim === "onay" && (
        <OnayOzeti
          kabuk={kabuk}
          baslik={ozet.baslik}
          onayMetni={ozet.onayMetni}
          onayla={() => void akis.gonder()}
          vazgec={akis.kapat}
          {...(mobil ? { vazgecMetni: "Geri dön" } : {})}
          mesgul={akis.mesgul}
          hata={akis.hata}
          {...(akis.gerekceGerekli ? { gerekce: { deger: akis.gerekce, degistir: akis.setGerekce, hata: akis.gerekceHatasi } } : {})}
        >
          {ozet.satirlar.map((s) => <p key={s}>{s}</p>)}
        </OnayOzeti>
      )}
      {akis.adim === "guvenlik" && (
        <Guvenlik etiket="Güvenlik onayı" kapat={akis.mesgul ? undefined : akis.guvenliktenDon}>
          <GuvenlikOnayi tam={mobil} onayla={akis.guvenlikOnayla} vazgec={akis.guvenliktenDon} />
        </Guvenlik>
      )}
    </>
  );
}
