import { useState } from "react";
import { useLocation } from "react-router";
import { AltSayfa, Segment } from "../../../ui";
import { PaketIste } from "../../aranacak/ortak";
import { usePaketlerim } from "../hooks";
import { IadeFormu, IadeTalepleri, OdemeListesi, PaketListesi, SonucBildirimi, YapilacakSatiri } from "../ortak";

type Sekme = "paketler" | "odemeler";

/** MOBİL: üstte tek "ne yapmalıyım" satırı, altında Paketler/Ödemeler sekmesi; iade formu alttan açılan sayfada, dekont kameradan. */
export function PaketlerimMobil() {
  const k = usePaketlerim();
  const [sekme, setSekme] = useState<Sekme>(useLocation().pathname === "/odemelerim" ? "odemeler" : "paketler");
  return (
    <div className="mobil-sayfa pk-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Paketlerim</h1></header>
      <YapilacakSatiri tam />
      <SonucBildirimi />
      <Segment tam etiket="Bölüm" deger={sekme} secenekler={[{ deger: "paketler", metin: "Paketler" }, { deger: "odemeler", metin: "Ödemeler" }]} degistir={setSekme} />
      {sekme === "paketler" ? (<><PaketListesi />{!k.yap && <PaketIste tam />}<IadeTalepleri /></>) : <OdemeListesi tam />}
      {k.iade.paketId && <AltSayfa etiket="İade talebi" kapat={k.iadeKapat}><IadeFormu tam /></AltSayfa>}
    </div>
  );
}
