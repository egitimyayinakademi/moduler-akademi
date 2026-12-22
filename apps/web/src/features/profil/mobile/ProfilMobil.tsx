import { TemaSecici } from "../../../app/tema";
import { ProfilGovdesi } from "../ortak";

/** MOBİL: etiket üstte değer altta, tam genişlik satırlar; altta görünüm (tema) seçimi (PLAN 6, Tema). */
export function ProfilMobil() {
  return (
    <div className="mobil-sayfa pf-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Profilim</h1></header>
      <ProfilGovdesi tam />
      <section className="mobil-menu-grup" aria-label="Görünüm">
        <h2>Görünüm</h2>
        <TemaSecici sinif="tema-secici-genis" />
      </section>
    </div>
  );
}
