import { AralikSecimi, RaporGovdesi, TurSecimi } from "../ortak";

/** WEB: geniş sayfa; başlık satırında rapor türü, altında aralık, sonra özet ve tablo. Mobil görünümle bileşen paylaşmaz. */
export function RaporWeb() {
  return (
    <div className="p-sayfa rp-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Raporlar</h1><TurSecimi /></header>
      <AralikSecimi />
      <RaporGovdesi />
    </div>
  );
}
