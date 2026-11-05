import type { FastifyInstance } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";

export const ISTEMCI_SURUM_BASLIGI = "x-istemci-surum";

/** "1.4.2" -> [1,4,2]; geçersizse null. */
export function surumAyristir(s: string): number[] | null {
  if (!/^\d+(\.\d+){0,2}$/.test(s)) return null;
  return s.split(".").map(Number);
}

export function surumKarsilastir(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) {
    const fark = (a[i] ?? 0) - (b[i] ?? 0);
    if (fark !== 0) return fark;
  }
  return 0;
}

/**
 * `X-Istemci-Surum` başlığı varsa ve `enAzSurum` altındaysa 426 ISTEMCI_SURUMU_ESKI döner.
 * Başlık yoksa geçilir (web her zaman güncel sunulur); sürüm yanıtta `X-Sunucu-Surum` ile bildirilir.
 */
export function istemciSurumKaydet(app: FastifyInstance, enAzSurum: string | undefined, sunucuSurumu: string): void {
  const min = enAzSurum ? surumAyristir(enAzSurum) : null;
  app.addHook("onRequest", async (istek, cevap) => {
    cevap.header("X-Sunucu-Surum", sunucuSurumu);
    const ham = istek.headers[ISTEMCI_SURUM_BASLIGI];
    const deger = Array.isArray(ham) ? ham[0] : ham;
    if (!deger || !min) return;
    const s = surumAyristir(deger);
    if (s && surumKarsilastir(s, min) < 0) {
      throw new UygulamaHatasi("ISTEMCI_SURUMU_ESKI", { enAzSurum, gelen: deger });
    }
  });
}
