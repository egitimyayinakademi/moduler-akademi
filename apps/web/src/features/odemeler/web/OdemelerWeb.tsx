import { FinansSekmeleri } from "../../iade/sekmeler";
import { OdemeListesi, OgrenciSecimi } from "../ortak";

/** WEB: arama ve süzgeç üstte, altında tek sütun döküm; öğrenci seçilince aynı yer onun hesabıdır. */
export function OdemelerWeb() {
  return (
    <div className="p-sayfa fo-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Finans · Ödemeler</h1></header>
      <FinansSekmeleri etkin="odemeler" />
      <OgrenciSecimi />
      <OdemeListesi />
    </div>
  );
}
