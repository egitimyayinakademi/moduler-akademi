import { Link } from "react-router";
import { AYDINLATMA_BASLIGI, AydinlatmaGovdesi } from "../ortak";

/** WEB: okuma genişliğinde tek sütun, üstte marka satırı. */
export function AydinlatmaWeb() {
  return (
    <div className="ysw-sayfa" data-yerlesim="web">
      <header className="ysw-ust"><span className="ysw-marka">Akademi</span><Link to="/">Uygulamaya dön</Link></header>
      <main className="ysw-govde"><h1>{AYDINLATMA_BASLIGI}</h1><AydinlatmaGovdesi /></main>
    </div>
  );
}
