import { gunFarki } from "./tarih";

export const AZ_HAK = 2;
export const YAKIN_BITIS_GUN = 10;
export type HakTonu = "ok" | "uyari" | "sorun";

/** Kalan hakkın rengi her ekranda aynı: hak yok = sorun; 2 ve altı ya da 10 gün içinde bitiyor = uyarı. */
export function hakTonu(kalan: number, bitisAt: string | null, simdi: Date): HakTonu {
  if (kalan <= 0) return "sorun";
  return kalan <= AZ_HAK || (bitisAt !== null && gunFarki(bitisAt, simdi) <= YAKIN_BITIS_GUN) ? "uyari" : "ok";
}
