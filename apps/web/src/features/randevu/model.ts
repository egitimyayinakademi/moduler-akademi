export type RandevuDurumu = "planli" | "tamamlandi" | "iptal" | "gelmedi";

export interface Randevu {
  id: string;
  dersAdi: string;
  ogretmen: string;
  /** ISO 8601 */
  baslangic: string;
  sureDk: number;
  durum: RandevuDurumu;
  /** Bu zamandan sonra iptal edilemez (sunucu hesaplar, istemci yalnız gösterir). */
  iptalSonu: string;
  paraIadeTalebiNo?: string;
}

export const DURUM_METNI: Record<RandevuDurumu, string> = {
  planli: "Planlı",
  tamamlandi: "Tamamlandı",
  iptal: "İptal edildi",
  gelmedi: "Gelmedi",
};

/** Durum yalnız renkle değil simge + metinle anlatılır. */
export const DURUM_SIMGESI: Record<RandevuDurumu, string> = {
  planli: "●",
  tamamlandi: "✓",
  iptal: "✕",
  gelmedi: "!",
};

export const yaklasanMi = (r: Randevu) => r.durum === "planli";
export const iptalSuresiGectiMi = (r: Randevu, simdi: Date) => simdi.getTime() >= Date.parse(r.iptalSonu);

export function yaklasanlar(liste: Randevu[]): Randevu[] {
  return liste.filter(yaklasanMi).sort((a, b) => a.baslangic.localeCompare(b.baslangic));
}

export function gecmis(liste: Randevu[]): Randevu[] {
  return liste.filter((r) => !yaklasanMi(r)).sort((a, b) => b.baslangic.localeCompare(a.baslangic));
}
