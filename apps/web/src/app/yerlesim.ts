import { useSyncExternalStore } from "react";

export type Yerlesim = "web" | "mobile";

/** L-19: genişlik ≤ 700 ya da dokunmatik + kısa kenar ≤ 500. 701-1024 ayrı düzen değil, web daralır. */
export const MOBIL_ESIK_PX = 700;
export const KISA_KENAR_ESIK_PX = 500;
const GENISLIK_SORGUSU = `(max-width: ${MOBIL_ESIK_PX}px)`;
const DOKUNMATIK_SORGUSU = "(pointer: coarse)";

function eslesir(sorgu: string, yedek: boolean): boolean {
  return typeof window.matchMedia === "function" ? window.matchMedia(sorgu).matches : yedek;
}

/**
 * `screen` klavyeden ve döndürmeden etkilenmez: telefon iki yönde de mobilde kalır, tablette klavye açılınca görünüm sökülmez.
 * Görünüm yüksekliğine bu yüzden bakılmaz (L-19).
 */
export function mobilMi(): boolean {
  if (eslesir(GENISLIK_SORGUSU, window.innerWidth <= MOBIL_ESIK_PX)) return true;
  return eslesir(DOKUNMATIK_SORGUSU, false) && Math.min(window.screen.width, window.screen.height) <= KISA_KENAR_ESIK_PX;
}

function abone(cb: () => void): () => void {
  window.addEventListener("resize", cb);
  const sorgular = typeof window.matchMedia === "function" ? [GENISLIK_SORGUSU, DOKUNMATIK_SORGUSU].map((s) => window.matchMedia(s)) : [];
  for (const mq of sorgular) mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener("resize", cb);
    for (const mq of sorgular) mq.removeEventListener("change", cb);
  };
}

/** Kabuk ve ekranlar düzeni bir kez buradan seçer; CSS ile sıkıştırma değil, ayrı görünüm. */
export function useYerlesim(): Yerlesim {
  return useSyncExternalStore(abone, () => (mobilMi() ? "mobile" : "web"), () => "web");
}
