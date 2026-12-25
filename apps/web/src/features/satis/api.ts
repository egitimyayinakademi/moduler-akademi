import type { SatisGorunumu } from "@akademi/shared";
import { apiPost } from "../../shared/api";
import { ogrenciApi } from "../ogrenci/api";
import { paketApi } from "../paket/api";
import type { SatisGovdesi } from "./model";

export type { SatisGorunumu };

/** Sözleşme: packages/shared/src/paket.ts `satisEkleIstegiSemasi`, apps/api/src/moduller/paket/paket-rota.ts. Satış hak vermez; ödeme onayı ayrı adımdır. */
export const satisApi = {
  paketler: paketApi.listele,
  ogrenciAra: ogrenciApi.listele,
  ekle: async (g: SatisGovdesi, anahtar: string): Promise<SatisGorunumu> => {
    const y = await apiPost<{ satis?: SatisGorunumu }>("/satislar", g, { "Idempotency-Key": anahtar });
    if (!y?.satis?.odeme) throw new Error("BILINMEYEN");
    return y.satis;
  },
};
