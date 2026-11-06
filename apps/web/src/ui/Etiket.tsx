import type { ReactNode } from "react";

export type EtiketTonu = "ok" | "uyari" | "sorun" | "notr";

const VARSAYILAN_SIMGE: Record<EtiketTonu, string> = { ok: "✓", uyari: "!", sorun: "✕", notr: "•" };

/** Durum gösterimi: renk + simge + metin, renk tek başına anlam taşımaz (PLAN 10). */
export function Etiket({ ton = "notr", simge, children }: { ton?: EtiketTonu; simge?: string; children: ReactNode }) {
  return (
    <span className={`rozet rozet-${ton}`}>
      <span aria-hidden="true">{simge ?? VARSAYILAN_SIMGE[ton]}</span> {children}
    </span>
  );
}
