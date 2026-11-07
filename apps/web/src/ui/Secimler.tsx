import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Dugme } from "./Dugme";
import { Girdi } from "./Girdi";

export interface SegmentSecenegi<D extends string | number> {
  deger: D;
  metin: string;
}

/** Az seçenekli tek seçim: düğme + aria-pressed. Mobilde `tam` ile tüm genişlik. */
export function Segment<D extends string | number>({ etiket, secenekler, deger, degistir, tam }: { etiket: string; secenekler: readonly SegmentSecenegi<D>[]; deger: D; degistir: (d: D) => void; tam?: boolean }) {
  return (
    <div className={tam ? "segment segment-tam" : "segment"} role="group" aria-label={etiket}>
      {secenekler.map((s) => (
        <button key={s.deger} type="button" aria-pressed={s.deger === deger} onClick={() => degistir(s.deger)}>{s.metin}</button>
      ))}
    </div>
  );
}

/** WEB: sağdaki panel, modal değil; liste yanda çalışır kalır. 701-1024 px'te sağdan kaplar. Açılınca odak panele geçer, Escape kapatır. */
export function YanPanel({ etiket, baslik, kapat, children }: { etiket: string; baslik: string; kapat?: (() => void) | undefined; children: ReactNode }) {
  const kap = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!kap.current?.contains(document.activeElement)) (kap.current?.querySelector<HTMLElement>("[data-ilk-odak]") ?? kap.current)?.focus();
  }, [baslik]);
  function tus(olay: KeyboardEvent) {
    if (olay.key === "Escape" && kapat) {
      olay.stopPropagation();
      kapat();
    }
  }
  return (
    <aside ref={kap} className="yan-panel" aria-label={etiket} tabIndex={-1} onKeyDown={tus}>
      <div className="yan-panel-ust">
        <h2>{baslik}</h2>
        {kapat && <Dugme tur="metin" onClick={kapat}>Kapat</Dugme>}
      </div>
      {children}
    </aside>
  );
}

export interface AjandaOgesi {
  id: string;
  baslik: ReactNode;
  alt?: ReactNode;
  sag?: ReactNode;
  /** Sayfaya gidiş: bağlantı. Verilmezse `tikla` ile düğme. */
  yol?: string;
  tikla?: ButtonHTMLAttributes<HTMLButtonElement>["onClick"];
}

/** MOBİL: başlıklı gruplar halinde dokunulabilir satırlar. Boş grup çizilmez. */
export function AjandaListesi({ gruplar }: { gruplar: ReadonlyArray<{ baslik: string; ogeler: readonly AjandaOgesi[] }> }) {
  return (
    <>
      {gruplar.filter((g) => g.ogeler.length > 0).map((g) => (
        <section key={g.baslik} className="ajanda-grup" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((o) => {
              const ic = (
                <>
                  <span className="ajanda-ad">
                    <strong>{o.baslik}</strong>
                    {o.alt && <span className="soluk">{o.alt}</span>}
                  </span>
                  {o.sag}
                  <span aria-hidden="true" className="ajanda-ok">›</span>
                </>
              );
              return (
                <li key={o.id}>
                  {o.yol
                    ? <Link to={o.yol} className="ajanda-oge">{ic}</Link>
                    : <button type="button" className="ajanda-oge" onClick={o.tikla}>{ic}</button>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/** MOBİL: alt gezinmenin üstünde tek ana eylem. Metin görünür kalır: yalnız "+" neyi eklediğini söylemez. */
export function Fab({ children, ...kalan }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...kalan} type="button" className="fab">
      <span aria-hidden="true">+</span> {children}
    </button>
  );
}

export interface ListeSecenegi {
  id: string;
  metin: string;
  alt?: string | undefined;
}

/** Çoklu seçim: işaretli liste, gerekirse arama. Yerel checkbox: klavye ve ekran okuyucu tarayıcıdan gelir. */
export function IsaretListesi({ etiket, secenekler, secili, degistir, hata, aramaEsik = 7, bosMetni }: { etiket: string; secenekler: readonly ListeSecenegi[]; secili: readonly string[]; degistir: (id: string) => void; hata?: string | undefined; aramaEsik?: number; bosMetni: string }) {
  const [arama, setArama] = useState("");
  const parca = arama.trim().toLocaleLowerCase("tr");
  const gorunen = parca ? secenekler.filter((s) => s.metin.toLocaleLowerCase("tr").includes(parca)) : secenekler;
  return (
    <fieldset className="isaret-listesi" data-hatali={hata ? "" : undefined}>
      <legend>{etiket}</legend>
      {secenekler.length >= aramaEsik && <Girdi etiket="Ara" type="search" autoComplete="off" value={arama} onChange={(e) => setArama(e.target.value)} />}
      {secenekler.length === 0 && <p className="soluk">{bosMetni}</p>}
      {secenekler.length > 0 && gorunen.length === 0 && <p className="soluk">Eşleşen kayıt yok.</p>}
      {gorunen.map((s) => (
        <label key={s.id}>
          <input type="checkbox" checked={secili.includes(s.id)} onChange={() => degistir(s.id)} />
          <span>
            <strong>{s.metin}</strong>
            {s.alt && <span className="soluk">{s.alt}</span>}
          </span>
        </label>
      ))}
      {hata && <p className="alan-hata">{hata}</p>}
    </fieldset>
  );
}
