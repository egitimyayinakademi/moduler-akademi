import { BildirimKanallari } from "../Kanallar";
import { useBildirimler } from "../hooks";
import { BildirimListesi, HepsiniOkunduDugmesi } from "../ortak";

/** WEB: ortada dar bir sütun; başlık satırında okunmamış sayısı ve tek eylem. Mobil görünümle bileşen paylaşmaz. */
export function BildirimWeb() {
  const k = useBildirimler();
  return (
    <div className="p-sayfa bd-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Bildirimler</h1>
          <p className="soluk">{k.okunmamis > 0 ? `${k.okunmamis} okunmamış bildirim` : "Hepsi okundu"}</p>
        </div>
        <HepsiniOkunduDugmesi />
      </header>
      <BildirimKanallari />
      <BildirimListesi />
    </div>
  );
}
