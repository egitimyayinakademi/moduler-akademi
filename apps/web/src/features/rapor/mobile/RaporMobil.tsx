import { AralikSecimi, RaporGovdesi, TurSecimi } from "../ortak";

/** MOBİL: tek sütun; rapor türü ve aralık tam genişlik segmentlerde, döküm satır listesi (tablo yok). */
export function RaporMobil() {
  return (
    <div className="mobil-sayfa rp-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Raporlar</h1></header>
      <TurSecimi tam />
      <AralikSecimi tam />
      <RaporGovdesi tam />
    </div>
  );
}
