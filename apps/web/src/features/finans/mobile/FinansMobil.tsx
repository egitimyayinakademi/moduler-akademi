import { HassasAkis } from "../../../app/hassasIslem";
import { Bos, Dugme, Hata, SabitAltCubuk, Yukleniyor } from "../../../ui";
import { islemOzeti, useFinans } from "../hooks";
import { FinansSekmeleri } from "../../iade/sekmeler";
import { Ayrinti, BOS_METNI, Eylemler, Hatalar } from "../ortak";

/** MOBİL: tek ödeme kartı; önceki/sonraki ile sıra gezilir, kararlar kartın altında tam genişlik. Dekont indirilerek telefonun görüntüleyicisinde açılır. */
export function FinansMobil() {
  const k = useFinans();
  const hazir = !k.yukleniyor && !k.hata;
  return (
    <div className="mobil-sayfa p-sayfa f-mobil" data-yerlesim="mobile">
      <header>
        <h1>Bekleyenler</h1>
        {k.ozet && <p className="soluk">{k.ozet}</p>}
        <FinansSekmeleri etkin="bekleyenler" />
      </header>
      <Hatalar />
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}
      {hazir && k.liste.length === 0 && <Bos baslik="Bekleyen ödeme yok">{BOS_METNI}</Bos>}
      {hazir && k.secili && (
        <>
          <section className="f-kart" aria-label={`Ödeme ${k.siraNo + 1} / ${k.liste.length}`}>
            <p className="soluk" aria-live="polite">{k.siraNo + 1} / {k.liste.length}</p>
            <Ayrinti s={k.secili} />
          </section>
          <Eylemler s={k.secili} tam />
          {k.liste.length > 1 && (
            <SabitAltCubuk>
              <div className="f-gezin">
                <Dugme tur="ikincil" disabled={k.siraNo <= 0} onClick={() => k.git(-1)}>Önceki</Dugme>
                <Dugme tur="ikincil" disabled={k.siraNo >= k.liste.length - 1} onClick={() => k.git(1)}>Sonraki</Dugme>
              </div>
            </SabitAltCubuk>
          )}
        </>
      )}
      <HassasAkis akis={k.hassas} kabuk="alt-sayfa" ozetle={islemOzeti} />
    </div>
  );
}
