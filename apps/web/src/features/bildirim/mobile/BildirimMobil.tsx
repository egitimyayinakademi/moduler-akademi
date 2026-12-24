import { BildirimKanallari } from "../Kanallar";
import { useBildirimler } from "../hooks";
import { BildirimListesi, HepsiniOkunduDugmesi } from "../ortak";

/** MOBİL: tam genişlik satırlar (en az 44 px dokunma alanı), eylem altta başparmak erişiminde. */
export function BildirimMobil() {
  const k = useBildirimler();
  return (
    <div className="mobil-sayfa bd-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik">
        <h1>Bildirimler</h1>
        {k.okunmamis > 0 && <span className="soluk">{k.okunmamis} yeni</span>}
      </header>
      <BildirimKanallari tam />
      <BildirimListesi tam />
      <HepsiniOkunduDugmesi tam />
    </div>
  );
}
