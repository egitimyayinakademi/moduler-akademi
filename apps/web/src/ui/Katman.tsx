import { useRef, type ReactNode } from "react";
import { useOdakTuzagi } from "./odakTuzagi";

interface KatmanOzellikleri {
  /** Diyaloğun ekran okuyucudaki adı; adım değişince odak yeniden içeri alınır. */
  etiket: string;
  /** Escape ve perde tıklaması. Verilmezse (iş sürerken) kapanmaz. */
  kapat?: (() => void) | undefined;
  children: ReactNode;
  sinif?: string;
}

/** MOBİL: alttan açılan sayfa. Tutamaç süs; kapatma perde, Escape veya içerikteki düğmeyle. */
export function AltSayfa({ etiket, kapat, children, sinif }: KatmanOzellikleri) {
  const kap = useRef<HTMLDivElement>(null);
  useOdakTuzagi(kap, kapat, etiket);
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
