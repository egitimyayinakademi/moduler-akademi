import { rmSync } from "node:fs";
import { API_GUNLUGU, PAROLA_DOSYASI } from "./ortam";

/** Geçici parola ve kod içeren günlük silinir. */
export default function sokum() {
  rmSync(PAROLA_DOSYASI, { force: true });
  try {
    rmSync(API_GUNLUGU, { force: true });
  } catch {
    /* API süreci dosyayı hâlâ tutuyor olabilir; kodlar 5 dakikada geçersizleşir, sonraki kurulumda üzerine eklenir. */
  }
}
