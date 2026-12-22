import { useRef, useState, type FormEvent } from "react";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { useCevrimici } from "../../shared/sorgu";
import { sifreApi } from "./api";
import { politikaMetni, yeniSifreDenetle, type YeniSifreHatalari } from "./politika";

/** Oturum içinde şifre değiştirme çekirdeği. Alanlar her sonuçta boşaltılır; bu oturum açık kalır, diğerleri sunucuda kapanır. */
export function useSifreDegistir() {
  const cevrimici = useCevrimici();
  const mevcutRef = useRef<HTMLInputElement>(null);
  const sifreRef = useRef<HTMLInputElement>(null);
  const tekrarRef = useRef<HTMLInputElement>(null);
  const [gorunur, setGorunur] = useState(false);
  const [alanHatalari, setAlanHatalari] = useState<YeniSifreHatalari & { mevcut?: string }>({});
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const [mesgul, setMesgul] = useState(false);

  async function gonder(olay: FormEvent) {
    olay.preventDefault();
    if (mesgul) return;
    const alanlar = [mevcutRef, sifreRef, tekrarRef];
    const [mevcut, sifre, tekrar] = alanlar.map((r) => r.current?.value ?? "") as [string, string, string];
    const hatalar: YeniSifreHatalari & { mevcut?: string } = mevcut ? yeniSifreDenetle(sifre, tekrar) : { mevcut: "Şimdiki şifrenizi girin." };
    setAlanHatalari(hatalar);
    setSonuc(null);
    if (hatalar.mevcut) return mevcutRef.current?.focus();
    if (hatalar.sifre) return sifreRef.current?.focus();
    if (hatalar.tekrar) return tekrarRef.current?.focus();
    setMesgul(true);
    try {
      await sifreApi.degistir(mevcut, sifre);
      for (const r of alanlar) if (r.current) r.current.value = "";
      setGorunur(false);
      setSonuc({ tamam: true, mesaj: "Şifreniz değişti. Diğer cihazlardaki girişleriniz kapatıldı." });
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "GIRIS_BASARISIZ") {
        if (mevcutRef.current) mevcutRef.current.value = "";
        setAlanHatalari({ mevcut: "Şimdiki şifreniz yanlış. Kontrol edip tekrar yazın." });
        mevcutRef.current?.focus();
      } else if (e instanceof ApiHata && e.kod === "DOGRULAMA_HATASI") {
        for (const r of [sifreRef, tekrarRef]) if (r.current) r.current.value = "";
        setAlanHatalari({ sifre: politikaMetni(e.parametreler.kural) });
        sifreRef.current?.focus();
      } else {
        setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
      }
    } finally {
      setMesgul(false);
    }
  }

  return { cevrimici, mevcutRef, sifreRef, tekrarRef, gorunur, gorunurDegistir: () => setGorunur((g) => !g), alanHatalari, sonuc, mesgul, gonder };
}
