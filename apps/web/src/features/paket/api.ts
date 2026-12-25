import type { PaketTanimiGorunumu } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { kursApi } from "../kurs/api";

export type PaketTanimi = PaketTanimiGorunumu;

const sayi = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const sema: Sema<PaketTanimi> = {
  safeParse: (v) => {
    const o = v as Partial<Record<keyof PaketTanimi, unknown>> | null;
    const tamam = !!o && typeof o === "object" && typeof o.id === "string" && typeof o.ad === "string" && (o.tur === "bireysel" || o.tur === "grup")
      && typeof o.bransId === "string" && sayi(o.dersSayisi) && sayi(o.gecerlilikGun) && sayi(o.fiyatKurus) && typeof o.aktif === "boolean" && sayi(o.surum);
    return tamam ? { success: true, data: v as PaketTanimi } : { success: false };
  },
};

export interface PaketGovdesi {
  ad: string;
  dersSayisi: number;
  gecerlilikGun: number;
  fiyatKurus: number;
}

/** Sözleşme: packages/shared/src/paket.ts, apps/api/src/moduller/paket/paket-rota.ts. Branş ve tür kayıttan sonra değişmez (karar 23). */
export const paketApi = {
  listele: async (signal: AbortSignal): Promise<PaketTanimi[]> => listeCoz<PaketTanimi>(sema, await apiGet("/paketler", signal), "paketler"),
  branslar: kursApi.branslar,
  ekle: (g: PaketGovdesi & { tur: "bireysel" | "grup"; bransId: string }) => apiPost("/paketler", g),
  guncelle: (id: string, g: PaketGovdesi & { surum: number }) => apiPut(`/paketler/${encodeURIComponent(id)}`, g),
  pasiflestir: (id: string, gerekce: string) => apiPost(`/paketler/${encodeURIComponent(id)}/pasiflestir`, { gerekce }),
};
