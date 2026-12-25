import type { BankaBilgisi } from "@akademi/shared";
import { ibanGecerliMi } from "@akademi/shared";
import { apiGet, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { BankaBilgisi };

export interface BankaKaydi { banka: BankaBilgisi | null; surum: number }

const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Eksik ya da biçimsiz banka bilgisi hiç gösterilmez: yanlış hesaba para gitmesindense "akademiden isteyin" yazılır. */
export function bankaCoz(v: unknown): BankaBilgisi | null {
  const b = v as Partial<BankaBilgisi> | null | undefined;
  return b && metin(b.hesapSahibi) && metin(b.bankaAdi) && metin(b.iban) && ibanGecerliMi(b.iban) ? { hesapSahibi: b.hesapSahibi, bankaAdi: b.bankaAdi, iban: b.iban } : null;
}

/** Sözleşme: apps/api/src/moduller/paket/paket-rota.ts (/finans-ayarlari/banka), kararlar/16. */
export const bankaApi = {
  getir: async (s: AbortSignal): Promise<BankaKaydi> => {
    const y = await apiGet<{ banka?: unknown; surum?: unknown }>("/finans-ayarlari/banka", s);
    if (typeof y?.surum !== "number") throw new ApiHata("BILINMEYEN");
    return { banka: bankaCoz(y.banka), surum: y.surum };
  },
  kaydet: async (g: { banka: BankaBilgisi | null; surum: number; gerekce: string }): Promise<void> => {
    await apiPut("/finans-ayarlari/banka", g);
  },
};
