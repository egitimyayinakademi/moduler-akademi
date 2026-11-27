import { HassasAkis } from "../../../app/hassasIslem";
import { Bos, Hata, Yukleniyor } from "../../../ui";
import { islemOzeti, useFinans } from "../hooks";
import { paraYaz } from "../model";
import { FinansSekmeleri } from "../../iade/sekmeler";
import { Ayrinti, BOS_METNI, DurumEtiketi, Eylemler, Hatalar, SatirAlt } from "../ortak";

/** WEB: solda en eski üstte kuyruk, sağda seçili ödemenin ayrıntısı ve kararı. ↑↓ ile gezilir; onay yalnız düğmeyle (kazara onay olmasın). */
export function FinansWeb() {
  const k = useFinans();
  const hazir = !k.yukleniyor && !k.hata;
  return (
    <div className="p-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Finans · Bekleyenler</h1>
          <p className="soluk">Ödeme kuyruğu, en eski üstte. Soldan seçin, sağda dekontu kontrol edip karar verin.</p>
        </div>
      </header>
      <FinansSekmeleri etkin="bekleyenler" />
      <Hatalar />
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}
      {hazir && k.liste.length === 0 && <Bos baslik="Bekleyen ödeme yok">{BOS_METNI}</Bos>}
      {hazir && k.secili && (
        <div className="f-govde">
          <div>
            <ul
              className="f-kuyruk"
              aria-label="Bekleyen ödemeler"
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); k.git(1); }
                if (e.key === "ArrowUp") { e.preventDefault(); k.git(-1); }
              }}
            >
              {k.liste.map((s) => (
                <li key={s.id}>
                  <button type="button" aria-pressed={s.odeme?.id === k.secili?.odeme?.id} onClick={() => s.odeme && k.sec(s.odeme.id)}>
                    <span className="f-ad"><strong>{k.adDe(s)}</strong><span className="soluk"><SatirAlt s={s} simdi={k.simdi} /></span></span>
                    <span className="f-sag"><strong>{paraYaz(s.odeme?.tutarKurus ?? 0)}</strong><DurumEtiketi s={s} /></span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="soluk">{k.ozet}</p>
          </div>
          <section className="f-panel" aria-label="Seçili ödeme">
            <Ayrinti s={k.secili} />
            <Eylemler s={k.secili} />
          </section>
        </div>
      )}
      <HassasAkis akis={k.hassas} kabuk="pencere" ozetle={islemOzeti} />
    </div>
  );
}
