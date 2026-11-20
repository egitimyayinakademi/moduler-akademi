import type { VeliGorunumu } from "@akademi/shared";

export const VELI_BOS = "Veli kaydı yok. Veliler öğrenci kaydında eklenir.";
export const aramaYok = (a: string) => `‘${a.trim()}’ ile eşleşen veli yok.`;

/** Maskeli numara aranmaz ve kopyalanmaz (karar 28); açık numara arama bağlantısı olur. */
export function Numara({ veli }: { veli: VeliGorunumu }) {
  if (!veli.telefon) return <span className="soluk">Kayıtlı değil</span>;
  if (veli.iletisimMaskeli) return <span aria-label="Maskeli numara">{veli.telefon}</span>;
  return <a className="og-tel" href={`tel:${veli.telefon}`}>{veli.telefon}</a>;
}
