import { useLocation } from "react-router";
import { CocukGovdesi } from "../ortak";
import { EKRAN_BASLIGI, type CocukEkrani } from "../model";

export const ekranOku = (yol: string): CocukEkrani => (yol.startsWith("/cocuk-katilim") ? "katilim" : yol.startsWith("/cocuk-odevler") ? "odevler" : yol.startsWith("/cocuk-odemeler") ? "odemeler" : "program");

/** WEB (veli): ortada dar bir sütun, başlık ve çocuk adı üstte, liste tek sütun. Mobil görünümle bileşen paylaşmaz. */
export function CocukWeb() {
  const ekran = ekranOku(useLocation().pathname);
  return (
    <div className="p-sayfa cc-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>{EKRAN_BASLIGI[ekran]}</h1></header>
      <CocukGovdesi ekran={ekran} />
    </div>
  );
}
