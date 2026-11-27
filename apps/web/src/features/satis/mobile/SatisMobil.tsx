import { useNavigate } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { AdimKabugu, Dugme } from "../../../ui";
import { indirimOzeti, useSatis } from "../hooks";
import { Hatalar, IndirimBolumu, KayitSonucu, OdemeBolumu, OgrenciBolumu, OzetBolumu, PaketBolumu } from "../ortak";

const BASLIKLAR = ["Kim ve ne", "Tutar", "Ödeme"] as const;

/** MOBİL: üç tam ekran adım (kim-ne, tutar, ödeme); özet son adımda. Geri düğmesi önceki adıma, ilk adımda ekrandan çıkar. */
export function SatisMobil() {
  const k = useSatis();
  const git = useNavigate();
  if (k.kayit) {
    return <div className="mobil-sayfa p-sayfa" data-yerlesim="mobile"><KayitSonucu tam /></div>;
  }
  const son = k.adim === 3;
  return (
    <div data-yerlesim="mobile">
      <AdimKabugu
        baslik={`Yeni satış · ${BASLIKLAR[k.adim - 1]}`}
        adim={k.adim}
        toplam={3}
        geri={() => (k.adim > 1 ? k.geri() : git(-1))}
        altEylem={
          son
            ? <Dugme type="submit" form="satis-formu" tam disabled={!k.cevrimici} mesgul={k.kaydediliyor} mesgulMetni="Kaydediliyor…">Satışı kaydet</Dugme>
            : <Dugme type="submit" form="satis-formu" tam>İleri</Dugme>
        }
      >
        <form id="satis-formu" className="p-form" noValidate onSubmit={(e) => { e.preventDefault(); if (son) void k.kaydet(); else k.ileri(); }}>
          <Hatalar />
          {k.adim === 1 && (<><OgrenciBolumu /><PaketBolumu /></>)}
          {k.adim === 2 && (<><OzetBolumu /><IndirimBolumu /></>)}
          {k.adim === 3 && (<><OdemeBolumu tam /><OzetBolumu /></>)}
        </form>
      </AdimKabugu>
      <HassasAkis akis={k.hassas} kabuk="alt-sayfa" ozetle={indirimOzeti} />
    </div>
  );
}
