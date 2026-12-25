import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

/** Sözleşme: apps/api/src/moduller/kimlik/oturum-rota.ts, kararlar/16. Şifre, kod ve bilet yalnız istek gövdesindedir; saklanmaz, adrese yazılmaz. */
export const sifreApi = {
  kodAcikMi: async (s: AbortSignal): Promise<boolean> => {
    const y = await apiGet<{ kodAcik?: unknown }>("/oturum/parola-yenileme", s);
    if (typeof y?.kodAcik !== "boolean") throw new ApiHata("BILINMEYEN");
    return y.kodAcik;
  },
  /** Yanıt hesabın var olup olmadığını söylemez. */
  kodIste: async (eposta: string): Promise<string> => {
    const y = await apiPost<{ bilet?: unknown }>("/oturum/parola-kodu", { eposta });
    if (typeof y?.bilet !== "string") throw new ApiHata("BILINMEYEN");
    return y.bilet;
  },
  yenile: (bilet: string, kod: string, parola: string) => apiPost("/oturum/parola-yenile", { bilet, kod, parola }),
  degistir: (mevcutParola: string, yeniParola: string) => apiPost("/oturum/parola", { mevcutParola, yeniParola }),
};
