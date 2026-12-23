import { FinansSekmeleri } from "../../iade/sekmeler";
import { OdemeListesi, OgrenciSecimi } from "../ortak";

/** MOBİL: tam genişlik arama ve süzgeç; satırda ad solda, tutar ve durum sağda. */
export function OdemelerMobil() {
  return (
    <div className="mobil-sayfa fo-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Ödemeler</h1></header>
      <FinansSekmeleri etkin="odemeler" />
      <OgrenciSecimi tam />
      <OdemeListesi tam />
    </div>
  );
}
