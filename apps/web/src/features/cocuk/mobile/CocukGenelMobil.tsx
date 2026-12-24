import { CocukOdevi, HakVeOdeme, SiradakiDers, SonDersler } from "../genel";
import { useCocuk } from "../hooks";
import { CocukDurumu } from "../ortak";

/** MOBİL (veli açılışı): çocuklar alt alta (hiçbir çocuğun ödemesi seçim arkasında kalmaz); sıra derse giriş, sayaç, ödev, son dersler. Program ve ödemeler alt gezinmede. */
export function CocukGenelMobil() {
  const k = useCocuk();
  const durum = CocukDurumu();
  return (
    <div className="mobil-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Genel Bakış</h1></header>
      {durum ?? (
        <div className="cg-cocuklar">
          {k.cocuklar.map((c) => (
            <section key={c.id} className="cg-cocuk" aria-label={c.ad}>
              <h2>{c.ad}</h2>
              <SiradakiDers c={c} tam />
              <HakVeOdeme c={c} tam />
              <CocukOdevi c={c} />
              <SonDersler c={c} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
