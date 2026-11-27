import { Link } from "react-router";

/** Finans içinde iki görünüm arası geçiş: Bekleyenler (ödeme onayı) ve İade ve düzeltme. Ayrı dosya: Bekleyenler paketi iade kodunu yüklemez. */
export function FinansSekmeleri({ etkin }: { etkin: "bekleyenler" | "iade" }) {
  return (
    <nav className="i-sekmeler" aria-label="Finans bölümleri">
      <Link to="/finans" aria-current={etkin === "bekleyenler" ? "page" : undefined}>Bekleyenler</Link>
      <Link to="/finans/iade" aria-current={etkin === "iade" ? "page" : undefined}>İade ve düzeltme</Link>
    </nav>
  );
}
