import { useEffect, useRef, useState, type FormEvent } from "react";
import { hataMetniDan } from "../shared/hata";
import { Bildirim } from "./Bildirim";
import { Dugme } from "./Dugme";
import { Girdi } from "./Girdi";

interface Ozellikler {
  /** Şifreyi sunucuya doğrulatır (`yenidenDogrula`); başarısızsa reddeder. */
  onayla: (parola: string) => Promise<void>;
  vazgec: () => void;
  /** Mobilde tam genişlik düğmeler. */
  tam?: boolean;
}

/**
 * Hassas işlem öncesi şifre adımı. Alan denetimsizdir: şifre React durumuna ve DOM `value` özniteliğine geçmez,
 * yalnız gönderimde ref'ten okunur. Depolanmaz, üste taşınmaz, gönderilirken alan boşaltılır, bileşen kapanınca öğeyle birlikte yok olur.
 */
export function GuvenlikOnayi({ onayla, vazgec, tam }: Ozellikler) {
  const [hata, setHata] = useState<string | null>(null);
  const [alanHatasi, setAlanHatasi] = useState<string | undefined>();
  const [mesgul, setMesgul] = useState(false);
  const alan = useRef<HTMLInputElement>(null);
  const canli = useRef(true);

  useEffect(() => {
    canli.current = true;
    alan.current?.focus();
    return () => {
      canli.current = false;
    };
  }, []);

  async function gonder(olay: FormEvent) {
    olay.preventDefault();
    if (mesgul) return;
    setHata(null);
    const giden = alan.current?.value ?? "";
    if (!giden) {
      setAlanHatasi("Şifrenizi girin.");
      alan.current?.focus();
      return;
    }
    setAlanHatasi(undefined);
    setMesgul(true);
    if (alan.current) alan.current.value = "";
    try {
      await onayla(giden);
    } catch (e) {
      if (!canli.current) return;
      setHata(hataMetniDan(e));
      alan.current?.focus();
    } finally {
      if (canli.current) setMesgul(false);
    }
  }

  return (
    <form className="onay" noValidate onSubmit={(e) => void gonder(e)} aria-busy={mesgul}>
      <h2>Güvenlik onayı</h2>
      <p className="soluk">Bu işlem hassas olduğu için şifrenizi yeniden girin. Onaydan sonra işleminiz kaldığı yerden sürer.</p>
      <Girdi
        ref={alan}
        data-ilk-odak=""
        etiket="Şifre"
        type="password"
        autoComplete="current-password"
        autoCapitalize="none"
        spellCheck={false}
        hata={alanHatasi}
      />
      {hata && <Bildirim ton="hata">{hata}</Bildirim>}
      <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
        <Dugme type="submit" tam={!!tam} mesgul={mesgul} mesgulMetni="Doğrulanıyor…">Onayla ve devam et</Dugme>
        <Dugme tur="metin" tam={!!tam} disabled={mesgul} onClick={vazgec}>Vazgeç</Dugme>
      </div>
    </form>
  );
}
