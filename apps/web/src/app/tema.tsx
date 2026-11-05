import { useCallback, useState } from "react";

export type TemaTercihi = "auto" | "light" | "dark";
const ANAHTAR = "akademi_theme";

export const TEMA_ETIKETI: Record<TemaTercihi, string> = { auto: "Otomatik", light: "Açık", dark: "Koyu" };

function oku(): TemaTercihi {
  try {
    const t = localStorage.getItem(ANAHTAR);
    if (t === "light" || t === "dark") return t;
  } catch {
    /* gizli pencere vb. */
  }
  return "auto";
}

function uygula(t: TemaTercihi) {
  const kok = document.documentElement;
  if (t === "auto") kok.removeAttribute("data-theme");
  else kok.setAttribute("data-theme", t);
}

export function useTema() {
  const [tercih, setTercih] = useState<TemaTercihi>(oku);
  const sec = useCallback((t: TemaTercihi) => {
    setTercih(t);
    uygula(t);
    try {
      if (t === "auto") localStorage.removeItem(ANAHTAR);
      else localStorage.setItem(ANAHTAR, t);
    } catch {
      /* yoksay */
    }
  }, []);
  return { tercih, sec };
}

export function TemaSecici({ sinif }: { sinif?: string }) {
  const { tercih, sec } = useTema();
  return (
    <div className={`tema-secici ${sinif ?? ""}`} role="group" aria-label="Tema">
      {(Object.keys(TEMA_ETIKETI) as TemaTercihi[]).map((t) => (
        <button key={t} type="button" aria-pressed={tercih === t} onClick={() => sec(t)}>
          {TEMA_ETIKETI[t]}
        </button>
      ))}
    </div>
  );
}
