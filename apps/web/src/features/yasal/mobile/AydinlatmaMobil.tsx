import { Link } from "react-router";
import { AYDINLATMA_BASLIGI, AydinlatmaGovdesi } from "../ortak";

/** MOBİL: üstte geri bağlantısı, metin tam genişlik. */
export function AydinlatmaMobil() {
  return (
    <main className="ysm-sayfa" data-yerlesim="mobile">
      <Link to="/" className="o-geri"><span aria-hidden="true">‹</span> Geri dön</Link>
      <h1>{AYDINLATMA_BASLIGI}</h1>
      <AydinlatmaGovdesi />
    </main>
  );
}
