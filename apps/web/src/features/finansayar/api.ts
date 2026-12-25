import type { FinansAyarAnahtari, FinansAyarGorunumu } from "@akademi/shared";
import { apiGet, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { FinansAyarAnahtari };
export type FinansAyari = Pick<FinansAyarGorunumu, "anahtar" | "deger" | "surum">;
export type FinansAyarlari = Record<FinansAyarAnahtari, FinansAyari>;

const ayarMi = (v: unknown): v is FinansAyari => {
  const a = v as Partial<FinansAyari> | null | undefined;
  return typeof a?.anahtar === "string" && typeof a.deger === "number" && typeof a.surum === "number";
};

/** Önbellek anahtarı: Ayarlar ve Finans ekranı aynı kaydı kullanır. */
export const FINANS_AYAR_ANAHTARI = "finans-ayarlari";

/** Sözleşme: apps/api/src/moduller/paket/paket-rota.ts (/finans-ayarlari), karar 04/37 ve 04/38. */
export const finansAyarApi = {
  getir: async (s: AbortSignal): Promise<FinansAyarlari> => {
    const y = await apiGet<{ ayarlar?: unknown }>("/finans-ayarlari", s);
    const liste = Array.isArray(y?.ayarlar) ? y.ayarlar.filter(ayarMi) : [];
    const dortGoz = liste.find((a) => a.anahtar === "odeme.dort_goz");
    const tavan = liste.find((a) => a.anahtar === "satis.indirim_tavan_yuzde");
    if (!dortGoz || !tavan) throw new ApiHata("BILINMEYEN");
    return { "odeme.dort_goz": dortGoz, "satis.indirim_tavan_yuzde": tavan };
  },
  kaydet: async (anahtar: FinansAyarAnahtari, g: { deger: number; surum: number; gerekce: string }): Promise<void> => {
    await apiPut(`/finans-ayarlari/${encodeURIComponent(anahtar)}`, g);
  },
};
