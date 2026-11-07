import { bransGorunumuSemasi, kursGorunumuSemasi, type BransGorunumu, type DersTuru, type KursGorunumu } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { listeCoz } from "../../shared/sozlesme";

export type Brans = BransGorunumu;
export type Kurs = KursGorunumu;

export interface KursGovdesi {
  ad: string;
  varsayilanTur: DersTuru;
  varsayilanSureDk: number;
  varsayilanMin: number;
  varsayilanMax: number;
}

/** Sözleşme: ekip/kararlar/11_faz1_cekirdek.md bölüm 4. Bu uçlar idempotent değil: tekil kısıt ve sürümle korunur. */
export const kursApi = {
  branslar: async (signal: AbortSignal): Promise<Brans[]> => listeCoz<Brans>(bransGorunumuSemasi, await apiGet("/branslar", signal), "branslar"),
  kurslar: async (signal: AbortSignal): Promise<Kurs[]> => listeCoz<Kurs>(kursGorunumuSemasi, await apiGet("/kurslar", signal), "kurslar"),
  bransEkle: (ad: string) => apiPost("/branslar", { ad }),
  bransGuncelle: (id: string, g: { ad: string; surum: number }) => apiPut(`/branslar/${encodeURIComponent(id)}`, g),
  bransPasiflestir: (id: string, gerekce: string) => apiPost(`/branslar/${encodeURIComponent(id)}/pasiflestir`, { gerekce }),
  kursEkle: (g: KursGovdesi & { bransId: string }) => apiPost("/kurslar", g),
  kursGuncelle: (id: string, g: KursGovdesi & { surum: number }) => apiPut(`/kurslar/${encodeURIComponent(id)}`, g),
  kursPasiflestir: (id: string, gerekce: string) => apiPost(`/kurslar/${encodeURIComponent(id)}/pasiflestir`, { gerekce }),
};
