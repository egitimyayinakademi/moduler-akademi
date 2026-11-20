import { Link } from "react-router";
import { Bildirim, Bos, Hata, Yukleniyor } from "../../../ui";
import { BOS, GRUPLAR, useGenel } from "../hooks";

/** WEB: `/genel`, tek sütun liste, kalem türüne göre başlıklı grup; satır: simge, metin, sağda tek metin eylem. Satıra tıklamak eylemle aynı. */
export function GenelWeb() {
  const o = useGenel();
  return (
    <div className="og-sayfa" data-yerlesim="web">
      <header className="rw-ust"><div><h1>Genel Bakış</h1><p className="soluk">Bugün elle kapatacağınız işler. İş bitince listeden kendiliğinden düşer.</p></div></header>
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      {o.yukleniyor && <Yukleniyor />}
      {!o.hazir && o.hata && <Hata tekrar={o.yenile}>{o.hata}</Hata>}
      {o.hazir && !o.yukleniyor && o.kalemler.length === 0 && <Bos baslik={BOS}>{""}</Bos>}
      {o.kesildi && <p className="soluk">Bazı türlerde liste kısaltıldı.</p>}
      {GRUPLAR.map((g) => {
        const liste = o.grup(g.grup);
        if (liste.length === 0) return null;
        return (
          <section key={g.grup} className="gn-grup" aria-label={g.baslik}>
            <h2>{g.baslik} <span className="soluk">({liste.length})</span></h2>
            <ul>
              {liste.map((k) => (
                <li key={k.id} className={k.ton === "sorun" ? "gn-satir gn-sorun" : "gn-satir"}>
                  <span aria-hidden="true" className="gn-simge">{g.simge}</span>
                  <span>{k.metin}</span>
                  <Link to={k.yol} className="gn-eylem">{k.eylem}</Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
