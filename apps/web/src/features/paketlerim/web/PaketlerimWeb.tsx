import { Pencere } from "../../../ui";
import { PaketIste } from "../../aranacak/ortak";
import { usePaketlerim } from "../hooks";
import { IadeFormu, IadeTalepleri, OdemeListesi, PaketListesi, SonucBildirimi, YapilacakSatiri } from "../ortak";

/** WEB: solda paketler ve iade talepleri, sağda ödemeler; iade formu ortada pencerede. Mobil görünümle bileşen paylaşmaz. */
export function PaketlerimWeb() {
  const k = usePaketlerim();
  return (
    <div className="p-sayfa pk-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div><h1>Paketlerim ve Ödemelerim</h1><p className="soluk">Ders hakkınız ödeme onaylanınca açılır.</p></div>
      </header>
      <YapilacakSatiri />
      <SonucBildirimi />
      <div className="pk-iki">
        <div className="pk-yigin">
          <section className="pk-bolum" aria-label="Paketlerim"><h2>Paketlerim</h2><PaketListesi />{!k.yap && <PaketIste />}</section>
          <IadeTalepleri />
        </div>
        <section className="pk-bolum" aria-label="Ödemelerim"><h2>Ödemelerim</h2><OdemeListesi /></section>
      </div>
      {k.iade.paketId && <Pencere etiket="İade talebi" kapat={k.iadeKapat}><IadeFormu /></Pencere>}
    </div>
  );
}
