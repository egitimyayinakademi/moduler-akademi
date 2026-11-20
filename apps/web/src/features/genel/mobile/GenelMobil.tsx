import { useState } from "react";
import { Link } from "react-router";
import { Bildirim, Bos, Dugme, Hata, Yukleniyor } from "../../../ui";
import { BOS, GRUPLAR, useGenel, type Grup } from "../hooks";

const ILK = 3;

/** MOBİL: açılış ekranı. İş kuyruğu kartları, sıra aynı; kartta metin + tam genişlik tek eylem. Aynı türden çok kart varsa ilk 3 + "Tümü (N)". `Fab` yok. */
export function GenelMobil() {
  const o = useGenel();
  const [acik, setAcik] = useState<ReadonlySet<Grup>>(new Set());
  return (
    <div className="mobil-sayfa og-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Genel Bakış</h1></header>
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      {o.yukleniyor && <Yukleniyor />}
      {!o.hazir && o.hata && <Hata tekrar={o.yenile}>{o.hata}</Hata>}
      {o.hazir && !o.yukleniyor && o.kalemler.length === 0 && <Bos baslik={BOS}>{""}</Bos>}
      {GRUPLAR.map((g) => {
        const liste = o.grup(g.grup);
        if (liste.length === 0) return null;
        const hepsi = acik.has(g.grup);
        const gorunen = hepsi ? liste : liste.slice(0, ILK);
        return (
          <section key={g.grup} className="gn-grup" aria-label={g.baslik}>
            <h2>{g.baslik} <span className="soluk">({liste.length})</span></h2>
            <ul>
              {gorunen.map((k) => (
                <li key={k.id} className={k.ton === "sorun" ? "gn-kart gn-sorun" : "gn-kart"}>
                  <p>{k.metin}</p>
                  <Link to={k.yol} className="dugme dugme-ikincil dugme-tam">{k.eylem}</Link>
                </li>
              ))}
            </ul>
            {liste.length > ILK && !hepsi && <Dugme tur="metin" tam onClick={() => setAcik((s) => new Set(s).add(g.grup))}>Tümü ({liste.length})</Dugme>}
          </section>
        );
      })}
    </div>
  );
}
