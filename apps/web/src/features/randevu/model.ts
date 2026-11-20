import { gunAnahtar, gunBasligi, gunYaz, saatYaz } from "../../shared/tarih";
import { durumBul, KATILIM_DURUMLARI, RANDEVU_DURUMLARI } from "../../shared/durumSozlugu";
import type { RandevuGorunumu } from "./api";

export const randevuDurumu = (r: RandevuGorunumu) => durumBul(RANDEVU_DURUMLARI, r.durum);
/** Katılım girildiyse o, girilmediyse randevu durumu gösterilir (`ders.katilim_gorunumu`). */
export const katilimDurumu = (r: RandevuGorunumu) => (r.katilim ? durumBul(KATILIM_DURUMLARI, r.katilim) : null);

/** Süre ve eylem kararı sunucudan gelir (L-18): ekran saat saymaz, yalnız gösterir. */
export const iptalEdilebilir = (r: RandevuGorunumu) => r.durum === "onaylandi" && r.iptalEdilebilir;
export const iptalKapali = (r: RandevuGorunumu) => r.durum === "onaylandi" && !r.iptalEdilebilir && !r.planItirazEdilebilir;

export const zamanMetni = (r: { baslangicAt: string; sureDk: number }) => `${gunYaz(r.baslangicAt)}, ${saatYaz(r.baslangicAt)} (${r.sureDk} dk)`;
export const iptalSonuMetni = (iso: string) => `${gunYaz(iso)}, ${saatYaz(iso)}`;

export const IPTAL_BASARI = "Randevunuz iptal edildi, ders hakkınız geri verildi.";
export const ITIRAZ_BASARI = "Randevunuz iptal edildi, telafi hakkınız verildi.";
export const GECMIS_BOS = "Geçmiş randevunuz yok.";
export const YAKLASAN_BOS = "Yaklaşan randevunuz yok.";

export interface Grup<T> { anahtar: string; baslik: string; ogeler: T[] }

/** Günlere böler (sunucu sırası korunur). Başlık "Bugün", "Yarın" ya da gün adı. */
export function gunlereBol<T>(liste: readonly T[], zaman: (x: T) => string, simdi: Date): Grup<T>[] {
  const gruplar: Grup<T>[] = [];
  for (const x of liste) {
    const k = gunAnahtar(zaman(x));
    const son = gruplar[gruplar.length - 1];
    if (son && son.anahtar === k) son.ogeler.push(x);
    else gruplar.push({ anahtar: k, baslik: gunBasligi(zaman(x), simdi), ogeler: [x] });
  }
  return gruplar;
}
