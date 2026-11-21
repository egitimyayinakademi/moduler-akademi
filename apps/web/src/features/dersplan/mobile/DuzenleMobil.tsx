import type { OturumGorunumu } from "@akademi/shared";
import { AltSayfa, Dugme } from "../../../ui";
import { DuzenleAlanlari, DuzenleDugmeleri, DuzenleHata, EtkilenenListesi, OnayAlani, useDuzenle } from "../duzenle";

/** MOBİL: `AltSayfa`, ikinci adım aynı sayfada (önce/sonra), tam genişlik ana düğme. */
export function DuzenleMobil({ oturum, onBitti, kapat }: { oturum: OturumGorunumu; onBitti: (mesaj: string, telafi: number) => void; kapat: () => void }) {
  const d = useDuzenle(oturum, onBitti);
  return (
    <AltSayfa etiket="Dersi düzenle" kapat={kapat}>
      <div className="onay">
        <h2>Dersi düzenle</h2>
        <p className="soluk">{oturum.kursAd}</p>
        {d.adim === "form" ? <DuzenleAlanlari d={d} /> : <OnayAlani d={d} o={oturum} />}
        <DuzenleHata d={d} />
        <div className="onay-eylem-mobil"><DuzenleDugmeleri d={d} kapat={kapat} tam /></div>
      </div>
    </AltSayfa>
  );
}

/** MOBİL: etkilenen öğrenciler listesi (salt okunur). */
export function EtkilenenSayfasi({ dersId, baslik, kapat }: { dersId: string; baslik: string; kapat: () => void }) {
  return (
    <AltSayfa etiket="Etkilenenler" kapat={kapat}>
      <div className="onay">
        <h2>Etkilenenler</h2>
        <p className="soluk">{baslik}</p>
        <EtkilenenListesi dersId={dersId} />
        <Dugme tur="metin" tam onClick={kapat}>Kapat</Dugme>
      </div>
    </AltSayfa>
  );
}
