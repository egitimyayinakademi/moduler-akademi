import { OdevListesi } from "../liste";

/** WEB: dar okuma sütunu; ödev metni tam görünür, işaret düğmesi metnin altında. */
export function OdevlerimWeb() {
  return (
    <div className="p-sayfa od-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Ödevlerim</h1></header>
      <OdevListesi cocukId={null} />
    </div>
  );
}
