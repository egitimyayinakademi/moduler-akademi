import { HassasAkis } from "../../../app/hassasIslem";
import { Bos, Hata, Yukleniyor } from "../../../ui";
import { islemOzeti, useIade } from "../hooks";
import { kayitAnahtari, type Kayit } from "../model";
import { Ayrinti, BOS_METNI, DurumEtiketi, Eylemler, FinansSekmeleri, Hatalar, SatirMetni, YeniDugmeleri, YeniTalepFormu } from "../ortak";

/** WEB: solda açık talepler (en eski üstte) ve son kapananlar, sağda seçili talep ya da yeni talep formu. */
export function IadeWeb() {
  const k = useIade();
  const hazir = !k.yukleniyor && !k.hata;
  const satir = (x: Kayit) => (
    <li key={kayitAnahtari(x)}>
      <button type="button" aria-pressed={k.mod === "ayrinti" && k.secili !== null && kayitAnahtari(k.secili) === kayitAnahtari(x)} onClick={() => k.sec(kayitAnahtari(x))}>
        <SatirMetni k={x} />
        <DurumEtiketi k={x} />
      </button>
    </li>
  );
  return (
    <div className="p-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Finans · İade ve düzeltme</h1>
          <p className="soluk">Her iade ve hak düzeltmesi iki farklı kişi ister: talebi açan onaylayamaz. Parayı sistem göndermez; Finans bankadan gönderip referansı girer.</p>
        </div>
      </header>
      <FinansSekmeleri etkin="iade" />
      <Hatalar />
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}
      {hazir && (
        <div className="i-govde">
          <div className="i-sol">
            {k.acik.length > 0 ? <ul className="i-liste" aria-label="Açık talepler">{k.acik.map(satir)}</ul> : <Bos baslik="Açık talep yok">{BOS_METNI}</Bos>}
            <YeniDugmeleri />
            {k.kapali.length > 0 && (
              <>
                <h2 className="i-ara">Son kapananlar</h2>
                <ul className="i-liste" aria-label="Son kapanan talepler">{k.kapali.map(satir)}</ul>
              </>
            )}
          </div>
          <section className="i-panel" aria-label={k.mod === "ayrinti" ? "Seçili talep" : "Yeni talep"}>
            {k.mod === "yeni-iade" && <YeniTalepFormu tur="iade" />}
            {k.mod === "yeni-duzeltme" && <YeniTalepFormu tur="duzeltme" />}
            {k.mod === "ayrinti" && k.secili && (<><Ayrinti k={k.secili} /><Eylemler k={k.secili} /></>)}
            {k.mod === "ayrinti" && !k.secili && <p className="soluk">Soldan bir talep seçin ya da yeni talep açın.</p>}
          </section>
        </div>
      )}
      <HassasAkis akis={k.hassas} kabuk="pencere" ozetle={islemOzeti} />
    </div>
  );
}
