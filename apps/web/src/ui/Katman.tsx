import { useRef, type ReactNode } from "react";
import { useGeriIleKapat } from "./geriIleKapat";
import { useOdakTuzagi } from "./odakTuzagi";

interface KatmanOzellikleri {
  /** Diyaloğun ekran okuyucudaki adı; adım değişince odak yeniden içeri alınır. */
  etiket: string;
  /** Escape ve perde tıklaması. Verilmezse (iş sürerken) kapanmaz. */
  kapat?: (() => void) | undefined;
  children: ReactNode;
  sinif?: string;
}

/** MOBİL: alttan açılan sayfa. Tutamaç süs; kapatma perde, Escape, Android geri tuşu veya içerikteki düğmeyle. */
export function AltSayfa({ etiket, kapat, children, sinif }: KatmanOzellikleri) {
  const kap = useRef<HTMLDivElement>(null);
  useOdakTuzagi(kap, kapat, etiket);
  useGeriIleKapat(kapat);
  return (
    <>
      <div className="perde" onClick={kapat} aria-hidden="true" />
      <div ref={kap} className={`alt-sayfa ${sinif ?? ""}`.trim()} role="dialog" aria-modal="true" aria-label={etiket} tabIndex={-1}>
        <div className="tutamac" aria-hidden="true" />
        {children}
      </div>
    </>
  );
}

/** WEB: ortada pencere. */
export function Pencere({ etiket, kapat, children, sinif }: KatmanOzellikleri) {
  const kap = useRef<HTMLDivElement>(null);
  useOdakTuzagi(kap, kapat, etiket);
  return (
    <>
      <div className="perde" onClick={kapat} aria-hidden="true" />
      <div ref={kap} className={`pencere ${sinif ?? ""}`.trim()} role="dialog" aria-modal="true" aria-label={etiket} tabIndex={-1}>
        {children}
      </div>
    </>
  );
}

/** MOBİL: tam ekran adımlar. Geri tuşu ve geri düğmesi bir önceki adıma döner, ilk adımda formu kapatır. Ana eylem altta tek düğme. */
export function AdimKabugu({ baslik, adim, toplam, geri, altEylem, children }: { baslik: string; adim: number; toplam: number; geri: () => void; altEylem: ReactNode; children: ReactNode }) {
  const kap = useRef<HTMLDivElement>(null);
  useOdakTuzagi(kap, geri, `${baslik}-${adim}`);
  useGeriIleKapat(geri);
  return (
    <div ref={kap} className="adim-kabugu" role="dialog" aria-modal="true" aria-label={baslik} tabIndex={-1}>
      <header className="adim-ust">
        <button type="button" className="adim-geri" aria-label={adim > 1 ? "Önceki adım" : "Kapat"} onClick={geri}>
          <span aria-hidden="true">‹</span>
        </button>
        <div>
          <h2>{baslik}</h2>
          <p className="soluk">Adım {adim} / {toplam}</p>
        </div>
      </header>
      <div className="adim-govde">{children}</div>
      <SabitAltCubuk>{altEylem}</SabitAltCubuk>
    </div>
  );
}

/** MOBİL: ekranın altındaki tek ana eylem. Klavyenin üstüne oturur; yatay telefonda klavye açıkken yer kalmadığı için gizlenir. */
export function SabitAltCubuk({ children }: { children: ReactNode }) {
  return <div className="sabit-alt-cubuk">{children}</div>;
}
