import { Link } from "react-router";

/** Finans içinde üç görünüm arası geçiş: Bekleyenler (ödeme onayı), Ödemeler (geçmiş ve öğrenci hesabı), İade ve düzeltme. Ayrı dosya: Bekleyenler paketi iade kodunu yüklemez. */
export function FinansSekmeleri({ etkin }: { etkin: "bekleyenler" | "odemeler" | "iade" }) {
  return (
    <nav className="i-sekmeler" aria-label="Finans bölümleri">
      <Link to="/finans" aria-current={etkin === "bekleyenler" ? "page" : undefined}>Bekleyenler</Link>
      <Link to="/finans/odemeler" aria-current={etkin === "odemeler" ? "page" : undefined}>Ödemeler</Link>
      <Link to="/finans/iade" aria-current={etkin === "iade" ? "page" : undefined}>İade ve düzeltme</Link>
    </nav>
  );
}
