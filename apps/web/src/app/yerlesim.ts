import { useSyncExternalStore } from "react";

export type Yerlesim = "web" | "mobile";

/** <= 700 px mobil. 701-1024 aralığı şimdilik web düzeninin daralmış hâli (karar sonra). */
export const MOBIL_ESIK_PX = 700;
const SORGU = `(max-width: ${MOBIL_ESIK_PX}px)`;

function mobilMi(): boolean {
  if (typeof window.matchMedia === "function") return window.matchMedia(SORGU).matches;
  return window.innerWidth <= MOBIL_ESIK_PX;
}

function abone(cb: () => void): () => void {
  if (typeof window.matchMedia !== "function") {
    window.addEventListener("resize", cb);
    return () => window.removeEventListener("resize", cb);
  }
  const mq = window.matchMedia(SORGU);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** Kabuk ve ekranlar düzeni bir kez buradan seçer; CSS ile sıkıştırma değil, ayrı görünüm. */
export function useYerlesim(): Yerlesim {
  return useSyncExternalStore(abone, () => (mobilMi() ? "mobile" : "web"), () => "web");
}
