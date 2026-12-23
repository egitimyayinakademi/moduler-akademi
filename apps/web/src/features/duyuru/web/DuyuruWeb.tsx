import { Dugme, YanPanel } from "../../../ui";
import { useDuyuru } from "../hooks";
import { DuyuruFormu, DuyuruOnayi, Gecmis, Sonuc } from "../ortak";

/** WEB: solda gönderilenler, yazarken sağda form paneli; gönderim ortadaki onay penceresinden. */
export function DuyuruWeb() {
  const o = useDuyuru();
  return (
    <div className="p-sayfa dy-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <h1>Duyurular</h1>
        {o.gonderebilir && !o.form && <Dugme onClick={o.ac}>Yeni duyuru</Dugme>}
      </header>
      <Sonuc />
      <div className={o.form ? "dy-govde dy-panelli" : "dy-govde"}>
        <Gecmis />
        {o.form && <YanPanel etiket="Yeni duyuru" baslik="Yeni duyuru" kapat={o.kapat}><DuyuruFormu /></YanPanel>}
      </div>
      <DuyuruOnayi kabuk="pencere" />
    </div>
  );
}
