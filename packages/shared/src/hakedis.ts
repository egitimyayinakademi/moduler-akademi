import { z } from "zod";
import { DERS_TURLERI, kimlikSemasi } from "./ders";
import { yerelGunSemasi } from "./ders-oturumu";

/**
 * Öğretmen hakedişi (0037; ekip/kararlar/18_tamamlama.md). Tutulan bir borç değil, tamamlanan derslerden hesaplanan rapordur: ders gününde geçerli saat ücreti x süre / 60.
 * Para kuruştur. Aralık kuralı `raporAralikSemasi` ile aynıdır.
 */
export const SAAT_UCRETI_EN_COK_KURUS = 10_000_000;

export const ogretmenUcretiEkleSemasi = z.strictObject({
  ogretmenId: kimlikSemasi,
  tur: z.enum(DERS_TURLERI),
  saatKurus: z.number().int().min(0).max(SAAT_UCRETI_EN_COK_KURUS),
  /** Bu günden (dahil) sonraki dersler. Geçmiş tarih geçmiş dersleri de yeniden hesaplatır. */
  gecerliBas: yerelGunSemasi.refine((g) => g >= "2020-01-01"),
});
export type OgretmenUcretiEkle = z.infer<typeof ogretmenUcretiEkleSemasi>;

/** Kuruşa yuvarlanır (yarım yukarı); her ders ayrı yuvarlanır, toplam ders tutarlarının toplamıdır. Sunucudaki SQL ile aynı formül. */
export const dersHakedisi = (saatKurus: number, sureDk: number): number => Math.floor((saatKurus * sureDk + 30) / 60);

export interface GecerliUcret { saatKurus: number; gecerliBas: string }
export interface HakedisSatiri {
  ogretmenId: string;
  ad: string;
  dersSayisi: number;
  dakika: number;
  kurus: number;
  /** Ders gününde geçerli ücreti olmadığı için tutara girmeyen ders. */
  ucretsizDers: number;
  /** Bugün geçerli ücretler; girilmemişse null. */
  ucret: { bireysel: GecerliUcret | null; grup: GecerliUcret | null };
}
export interface HakedisRaporu {
  bas: string;
  bit: string;
  ogretmenler: HakedisSatiri[];
  toplam: { dersSayisi: number; dakika: number; kurus: number; ucretsizDers: number };
}
