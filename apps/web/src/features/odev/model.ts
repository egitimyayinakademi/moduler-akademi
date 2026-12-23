import type { OdevListesi, OgrenciOdevi } from "@akademi/shared";
import { gunYaz } from "../../shared/tarih";

/** "YYYY-AA-GG" takvim günüdür; öğlen saatiyle yazılır ki saat dilimi günü kaydırmasın. */
export const gunMetni = (gun: string) => gunYaz(`${gun}T12:00:00+03:00`);
export const sonTarihMetni = (gun: string) => `Son tarih: ${gunMetni(gun)}`;
export const yapanMetni = (o: readonly { yapildiAt: string | null }[]) => `${o.length} öğrenciden ${o.filter((x) => x.yapildiAt).length} yaptı`;

export const gecikti = (o: OgrenciOdevi, bugun: string) => !o.yapildiAt && !!o.sonTarih && o.sonTarih < bugun;

/** Yapılacaklar önce en yakın son tarih, tarihsizler sonda; yapılanlar sunucu sırasıyla (yeni ders önce). */
export function odevleriAyir(l: OdevListesi): { bekleyen: OgrenciOdevi[]; yapilan: OgrenciOdevi[] } {
  const bekleyen = l.odevler.filter((o) => !o.yapildiAt).sort((a, b) => (a.sonTarih ?? "9999").localeCompare(b.sonTarih ?? "9999") || b.dersAt.localeCompare(a.dersAt));
  return { bekleyen, yapilan: l.odevler.filter((o) => o.yapildiAt) };
}
