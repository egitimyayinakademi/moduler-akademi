import { useState } from "react";
import { HassasAkis } from "../../../app/hassasIslem";
import { Bos, Dugme, Hata, Yukleniyor } from "../../../ui";
import { islemOzeti, useIade } from "../hooks";
import { kayitAnahtari, type Kayit } from "../model";
import { Ayrinti, BOS_METNI, DurumEtiketi, Eylemler, FinansSekmeleri, Hatalar, SatirMetni, YeniDugmeleri, YeniTalepFormu } from "../ortak";

/** MOBİL: önce liste; dokununca tek talep sayfası (geri ile listeye). Yeni talep de ayrı sayfa; kararlar tam genişlik düğmeler. */
export function IadeMobil() {
  const k = useIade();
  const [detay, setDetay] = useState(false);
  const hazir = !k.yukleniyor && !k.hata;
  const ac = (x: Kayit) => { k.sec(kayitAnahtari(x)); setDetay(true); };
  const satir = (x: Kayit) => (
    <li key={kayitAnahtari(x)}>
      <button type="button" onClick={() => ac(x)}>
        <SatirMetni k={x} />
        <DurumEtiketi k={x} />
      </button>
    </li>
  );
  const formda = k.mod === "yeni-iade" || k.mod === "yeni-duzeltme";
  return (
    <div className="mobil-sayfa p-sayfa i-mobil" data-yerlesim="mobile">
      <header>
        <h1>İade ve düzeltme</h1>
        <FinansSekmeleri etkin="iade" />
      </header>
      <Hatalar />
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}
      {hazir && formda && <YeniTalepFormu tur={k.mod === "yeni-iade" ? "iade" : "duzeltme"} tam />}
      {hazir && !formda && detay && k.secili && (
        <>
          <div className="i-geri"><Dugme tur="metin" onClick={() => setDetay(false)}>‹ Liste</Dugme></div>
          <section className="i-kart" aria-label="Seçili talep"><Ayrinti k={k.secili} /></section>
          <Eylemler k={k.secili} tam />
        </>
      )}
      {hazir && !formda && (!detay || !k.secili) && (
        <>
          {k.acik.length > 0 ? <ul className="i-liste" aria-label="Açık talepler">{k.acik.map(satir)}</ul> : <Bos baslik="Açık talep yok">{BOS_METNI}</Bos>}
          <YeniDugmeleri tam />
          {k.kapali.length > 0 && (
            <>
              <h2 className="i-ara">Son kapananlar</h2>
              <ul className="i-liste" aria-label="Son kapanan talepler">{k.kapali.map(satir)}</ul>
            </>
          )}
        </>
      )}
      <HassasAkis akis={k.hassas} kabuk="alt-sayfa" ozetle={islemOzeti} />
    </div>
  );
}
