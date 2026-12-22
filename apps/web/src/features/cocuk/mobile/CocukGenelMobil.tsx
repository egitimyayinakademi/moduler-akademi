import { CocukBolumu } from "../genel";
import { useCocuk } from "../hooks";
import { CocukDurumu } from "../ortak";

/** MOBİL (veli açılışı): çocuklar alt alta, "Derse katıl" tam genişlik. Program ve ödemeler alt gezinmede olduğu için burada tekrar edilmez. */
export function CocukGenelMobil() {
  const k = useCocuk();
  const durum = CocukDurumu();
  return (
    <div className="mobil-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Genel Bakış</h1></header>
      {durum ?? <div>{k.cocuklar.map((c) => <CocukBolumu key={c.id} c={c} tam />)}</div>}
    </div>
  );
}
