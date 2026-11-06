import { useEffect, useState, type RefObject } from "react";

const ODAKLANABILIR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Pencere ve alt sayfanın klavye davranışı:
 * açılınca odak içeri girer (`data-ilk-odak` varsa ona), Tab ve Shift+Tab içeride döner, Escape kapatır,
 * kapanınca odak açan öğeye döner, arka plan kaydırılmaz. `odakAnahtari` değişince (adım değişti, odaklı düğme yok oldu)
 * odak içeride değilse yeniden içeri alınır.
 */
export function useOdakTuzagi(kap: RefObject<HTMLElement | null>, kapat: (() => void) | undefined, odakAnahtari?: string) {
  // Çizim sırasında alınır: alt öğenin kendi odak etkisi çalışmadan önceki öğe gerekir.
  const [acan] = useState(() => (typeof document === "undefined" ? null : document.activeElement));

  useEffect(() => {
    const k = kap.current;
    if (!k || k.contains(document.activeElement)) return;
    (k.querySelector<HTMLElement>("[data-ilk-odak]") ?? k).focus();
  }, [kap, odakAnahtari]);

  useEffect(() => {
    const onceki = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = onceki;
      if (acan instanceof HTMLElement && acan.isConnected) acan.focus({ preventScroll: true });
    };
  }, [acan]);

  useEffect(() => {
    function tus(olay: KeyboardEvent) {
      const k = kap.current;
      if (!k) return;
      if (olay.key === "Escape") {
        if (kapat) {
          olay.stopPropagation();
          kapat();
        }
        return;
      }
      if (olay.key !== "Tab") return;
      const liste = [...k.querySelectorAll<HTMLElement>(ODAKLANABILIR)];
      olay.preventDefault();
      if (liste.length === 0) return k.focus();
      const aktif = document.activeElement as HTMLElement | null;
      const sira = aktif ? liste.indexOf(aktif) : -1;
      const hedef = olay.shiftKey
        ? sira <= 0 ? liste.length - 1 : sira - 1
        : sira === liste.length - 1 ? 0 : sira + 1;
      liste[hedef]!.focus();
    }
    document.addEventListener("keydown", tus);
    return () => document.removeEventListener("keydown", tus);
  }, [kap, kapat]);
}
