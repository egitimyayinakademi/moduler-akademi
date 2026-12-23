import { AltSayfa, Fab } from "../../../ui";
import { useDuyuru } from "../hooks";
import { DuyuruFormu, DuyuruOnayi, Gecmis, Sonuc } from "../ortak";

/** MOBİL: gönderilenler listesi; yazma alt sayfada, onay ayrı alt sayfada (üst üste iki katman açılmaz). */
export function DuyuruMobil() {
  const o = useDuyuru();
  return (
    <div className="mobil-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Duyurular</h1></header>
      <Sonuc />
      <Gecmis />
      {o.form && o.onay === null && (
        <AltSayfa etiket="Yeni duyuru" kapat={o.sayiliyor ? undefined : o.kapat}>
          <div className="onay"><h2>Yeni duyuru</h2><DuyuruFormu tam /></div>
        </AltSayfa>
      )}
      <DuyuruOnayi kabuk="alt-sayfa" />
      {o.gonderebilir && !o.form && <Fab onClick={o.ac}>Yeni duyuru</Fab>}
    </div>
  );
}
