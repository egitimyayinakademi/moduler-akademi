import type { OturumGorunumu } from "@akademi/shared";
import { Dugme, Pencere } from "../../../ui";
import { DuzenleAlanlari, DuzenleDugmeleri, DuzenleHata, EtkilenenListesi, OnayAlani, useDuzenle } from "../duzenle";

/** WEB: `Pencere`, iki görünüm: form → (saat/öğretmen değişirse) önce/sonra + etkilenenler → kaydet. */
export function DuzenleWeb({ oturum, onBitti, kapat }: { oturum: OturumGorunumu; onBitti: (mesaj: string, telafi: number) => void; kapat: () => void }) {
  const d = useDuzenle(oturum, onBitti);
  return (
    <Pencere etiket="Dersi düzenle" kapat={kapat}>
      <h2>Dersi düzenle</h2>
      <p className="soluk">{oturum.kursAd}</p>
      {d.adim === "form" ? <DuzenleAlanlari d={d} /> : <OnayAlani d={d} o={oturum} />}
      <DuzenleHata d={d} />
      <div className="sh-eylem"><DuzenleDugmeleri d={d} kapat={kapat} /></div>
    </Pencere>
  );
}

/** WEB: etkilenen öğrenciler listesi (salt okunur). */
export function EtkilenenPenceresi({ dersId, baslik, kapat }: { dersId: string; baslik: string; kapat: () => void }) {
  return (
    <Pencere etiket="Etkilenenler" kapat={kapat}>
      <h2>Etkilenenler</h2>
      <p className="soluk">{baslik}</p>
      <EtkilenenListesi dersId={dersId} />
      <div className="sh-eylem"><Dugme tur="metin" onClick={kapat}>Kapat</Dugme></div>
    </Pencere>
  );
}
