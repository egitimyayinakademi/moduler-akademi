import { ProfilGovdesi } from "../ortak";

/** WEB: dar sütun, etiket solda değer sağda. Tema ve çıkış sol menüde olduğu için burada tekrar edilmez. */
export function ProfilWeb() {
  return (
    <div className="p-sayfa pf-sayfa" data-yerlesim="web">
      <header className="pw-ust"><h1>Profilim</h1></header>
      <ProfilGovdesi />
    </div>
  );
}
