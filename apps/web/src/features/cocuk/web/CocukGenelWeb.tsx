import { Link } from "react-router";
import { CocukOdevi, HakVeOdeme, SiradakiDers, SonDersler } from "../genel";
import { useCocuk } from "../hooks";
import { CocukDurumu } from "../ortak";

/** WEB (veli açılışı): çocuk başına iki sütun; solda sıradaki ders ve son beş dersin katılımı, sağda ders sayacı, açık ödeme ve ödev. Mobil görünümle düzen paylaşmaz. */
export function CocukGenelWeb() {
  const k = useCocuk();
  const durum = CocukDurumu();
  return (
    <div className="p-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Genel Bakış</h1><Link to="/cocuk-program" className="gn-eylem">Ders programı</Link></header>
      {durum ?? (
        <div className="cg-cocuklar cg-web">
          {k.cocuklar.map((c) => (
            <section key={c.id} className="cg-cocuk" aria-label={c.ad}>
              <h2>{c.ad}</h2>
              <div className="cg-yigin"><SiradakiDers c={c} tam={false} /><SonDersler c={c} /></div>
              <div className="cg-yigin"><HakVeOdeme c={c} tam={false} /><CocukOdevi c={c} /></div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
