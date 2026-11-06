import type { ReactNode } from "react";

export type BildirimTonu = "ok" | "hata" | "bilgi";

const SIMGE: Record<BildirimTonu, string> = { ok: "✓", hata: "!", bilgi: "i" };

interface Ozellikler {
  ton: BildirimTonu;
  children: ReactNode;
  /** true: sayfanın altında süzülür (yeni sürüm gibi ekrana bağlı olmayan haberler). */
  yuzen?: boolean;
  eylem?: { metin: string; tikla: () => void };
  kapat?: () => void;
}

/** İşlem sonucu ve haberler. Ekran okuyucuya bildirilir: hata = alert, diğerleri = status. */
export function Bildirim({ ton, children, yuzen, eylem, kapat }: Ozellikler) {
  return (
    <div role={ton === "hata" ? "alert" : "status"} className={`sonuc sonuc-${ton}${yuzen ? " sonuc-yuzen" : ""}`}>
      <span className="sonuc-simge" aria-hidden="true">{SIMGE[ton]}</span>
      <span className="sonuc-metin">{children}</span>
      {eylem && <button type="button" className="sonuc-eylem" onClick={eylem.tikla}>{eylem.metin}</button>}
      {kapat && <button type="button" className="sonuc-eylem" onClick={kapat}>Kapat</button>}
    </div>
  );
}
