import { OdevListesi } from "../liste";

/** MOBİL: tam genişlik satırlar, "Yaptım" başparmakla basılacak genişlikte. */
export function OdevlerimMobil() {
  return (
    <div className="mobil-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Ödevlerim</h1></header>
      <OdevListesi cocukId={null} tam />
    </div>
  );
}
