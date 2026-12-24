import { gunAnahtar } from "../../shared/tarih";
import type { OgrenciOdemeGorunumu, OgrenciPaketGorunumu } from "../paketlerim/api";
import { paraYaz, yapilacak } from "../paketlerim/model";
import type { RandevuGorunumu } from "../randevu/api";

/** Sıradaki ders: onaylı ve bitmemiş ilk randevu. Onay bekleyen randevu "sıradaki" sayılmaz, listede kalır. */
export const siradakiRandevu = (l: readonly RandevuGorunumu[], simdiMs: number) => l.find((r) => r.durum === "onaylandi" && Date.parse(r.bitisAt) > simdiMs);

export interface HakOzeti { ders: number; telafi: number; enYakinBitis: string | null; biten: number }

/** Kullanılabilir haklar: yalnız etkin ve bakiyesi olan paketler. Telafi ayrı sayılır (süresi kısadır). */
export function hakOzeti(p: readonly OgrenciPaketGorunumu[]): HakOzeti {
  const acik = p.filter((x) => x.durum === "aktif" && x.bakiye > 0);
  const topla = (telafi: boolean) => acik.filter((x) => x.telafi === telafi).reduce((t, x) => t + x.bakiye, 0);
  const bitisler = acik.map((x) => x.bitisAt).sort((a, b) => Date.parse(a) - Date.parse(b));
  const ilk = bitisler[0];
  const biten = ilk ? acik.filter((x) => gunAnahtar(x.bitisAt) === gunAnahtar(ilk)).reduce((t, x) => t + x.bakiye, 0) : 0;
  return { ders: topla(false), telafi: topla(true), enYakinBitis: ilk ?? null, biten };
}

/** Ödeme satırı: öğrencinin yapacağı bir şey varsa ya da ödeme inceleniyorsa. */
export function odemeSatiri(o: readonly OgrenciOdemeGorunumu[]): { metin: string; eylem: string } | null {
  const y = yapilacak(o);
  if (!y) return null;
  return y.tur === "dekont"
    ? { metin: `${paraYaz(y.odeme.netKurus)} tutarında ödemeniz bekleniyor.`, eylem: "Ödemeye git" }
    : { metin: "Ödemeniz kontrol ediliyor. Onaylanınca ders hakkınız açılır.", eylem: "Ödemelerim" };
}
