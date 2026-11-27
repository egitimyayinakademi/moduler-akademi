import { useLocation } from "react-router";
import { CocukGovdesi } from "../ortak";
import { EKRAN_BASLIGI } from "../model";
import { ekranOku } from "../web/CocukWeb";

/** MOBİL (veli): tam genişlik satırlar (en az 44 px dokunma alanı), çocuk seçimi tam genişlik segment. */
export function CocukMobil() {
  const ekran = ekranOku(useLocation().pathname);
  return (
    <div className="mobil-sayfa cc-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>{EKRAN_BASLIGI[ekran]}</h1></header>
      <CocukGovdesi ekran={ekran} tam />
    </div>
  );
}
