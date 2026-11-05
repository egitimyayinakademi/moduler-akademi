import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { OturumSaglayici, type Rol } from "../app/oturum";
import { RandevuDeposuSaglayici } from "../features/randevu/depoBaglami";
import type { RandevuDeposu } from "../features/randevu/data/randevuDeposu";

/** jsdom'da matchMedia yok: genişliğe göre mobil/web taklidi. */
export function genisligiAyarla(px: number) {
  Object.defineProperty(window, "innerWidth", { value: px, configurable: true });
  window.matchMedia = ((sorgu: string) => {
    const m = /max-width:\s*(\d+)px/.exec(sorgu);
    return {
      matches: m ? px <= Number(m[1]) : false,
      media: sorgu,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

export function sar(ui: ReactElement, opts: { rol?: Rol; depo?: RandevuDeposu; yol?: string } = {}) {
  return render(
    <OturumSaglayici oturum={{ rol: opts.rol ?? "ogrenci", ad: "Deniz Yılmaz" }}>
      <RandevuDeposuSaglayici depo={opts.depo}>
        <MemoryRouter initialEntries={[opts.yol ?? "/randevularim"]}>{ui}</MemoryRouter>
      </RandevuDeposuSaglayici>
    </OturumSaglayici>,
  );
}
