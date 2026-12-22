import { Link } from "react-router";
import { CocukBolumu } from "../genel";
import { useCocuk } from "../hooks";
import { CocukDurumu } from "../ortak";

/** WEB (veli açılışı): çocuklar yan yana iki sütun; her birinde sıradaki ders, derse giriş ve bekleyen ödeme. Mobil görünümle düzen paylaşmaz. */
export function CocukGenelWeb() {
  const k = useCocuk();
  const durum = CocukDurumu();
  return (
    <div className="p-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Genel Bakış</h1><Link to="/cocuk-program" className="gn-eylem">Ders programı</Link></header>
      {durum ?? <div className="cg-web">{k.cocuklar.map((c) => <CocukBolumu key={c.id} c={c} tam={false} />)}</div>}
    </div>
  );
}
