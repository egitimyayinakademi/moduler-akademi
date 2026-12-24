import type { ReactNode } from "react";
import { RandevularSaglayici } from "../randevular/hooks";
import { DersSaglayici } from "./hooks";

/** Dersler ekranı: derse göre liste ve bir öğrencinin randevuları aynı sayfada (kararlar/22). */
export function DerslerSaglayici({ children }: { children: ReactNode }) {
  return <DersSaglayici><RandevularSaglayici>{children}</RandevularSaglayici></DersSaglayici>;
}
