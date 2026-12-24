import { Dugme, Pencere } from "../../../ui";
import { OgretmenSaglayici, useEklemeBitince, useOgretmenler } from "../hooks";
import { BransSecimi, KisiAlanlari, OdaAlani } from "../ortak";
import { Katmanlar } from "./OgretmenlerWeb";

function Form({ kapat }: { kapat: () => void }) {
  const o = useOgretmenler();
  const p = o.panel;
  useEklemeBitince(kapat);
  return (
    <>
      {p?.tur === "ekle" && o.akis.adim === null && (
        <Pencere etiket="Öğretmen ekle" kapat={o.panelKapat}>
          <h2>Öğretmen ekle</h2>
          <form className="o-form" noValidate onSubmit={(e) => { e.preventDefault(); o.ekleDevam(); }}>
            <KisiAlanlari panel={p} />
            <BransSecimi secili={p.form.branslar} hata={p.hatalar.branslar} />
            <OdaAlani deger={p.form.sabitLink} hata={p.hatalar.sabitLink} degistir={(d) => o.formYaz("sabitLink", d)} />
            <div className="o-eylem">
              <Dugme type="submit" disabled={!o.cevrimici}>Devam et</Dugme>
              <Dugme tur="metin" onClick={o.panelKapat}>Ders formuna dön</Dugme>
            </div>
          </form>
        </Pencere>
      )}
      <Katmanlar />
    </>
  );
}

/** WEB: ders formundan açılan öğretmen ekleme penceresi. Kurallar ve onay adımları Öğretmenler ekranıyla aynı çekirdekten. */
export function YeniOgretmenWeb({ branslar, onEklendi, kapat }: { branslar: string[]; onEklendi: (id: string | null) => void; kapat: () => void }) {
  return <OgretmenSaglayici ilkForm={{ branslar }} onEklendi={onEklendi}><Form kapat={kapat} /></OgretmenSaglayici>;
}
