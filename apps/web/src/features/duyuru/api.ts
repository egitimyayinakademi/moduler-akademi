import { DUYURU_HEDEFLERI, type DuyuruGonderIstegi, type DuyuruGorunumu, type DuyuruHedefi } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz, type Sema } from "../../shared/sozlesme";

export type { DuyuruGonderIstegi, DuyuruGorunumu, DuyuruHedefi };

const metin = (v: unknown) => typeof v === "string";
const sema: Sema<DuyuruGorunumu> = {
  safeParse: (v) => {
    const d = v as Partial<Record<keyof DuyuruGorunumu, unknown>> | null;
    const tamam = !!d && typeof d === "object" && metin(d.id) && metin(d.baslik) && metin(d.metin) && metin(d.gonderenAd) && metin(d.olusmaAt) && typeof d.aliciSayisi === "number"
      && (DUYURU_HEDEFLERI as readonly unknown[]).includes(d.hedef) && (d.kursAd === null || metin(d.kursAd));
    return tamam ? { success: true, data: v as DuyuruGorunumu } : { success: false };
  },
};

/** Sözleşme: apps/api/src/moduller/duyuru/duyuru-rota.ts (0036, kararlar/18). Yalnız uygulama içi bildirim gider. */
export const duyuruApi = {
  liste: async (s: AbortSignal) => listeCoz<DuyuruGorunumu>(sema, await apiGet("/duyurular", s), "duyurular"),
  aliciSayisi: async (g: { hedef: DuyuruHedefi; kursId: string | null }): Promise<number> => {
    const y = await apiPost<{ aliciSayisi?: unknown }>("/duyurular/alici-sayisi", g);
    if (typeof y?.aliciSayisi !== "number") throw new ApiHata("BILINMEYEN");
    return y.aliciSayisi;
  },
  gonder: async (g: DuyuruGonderIstegi, basliklar: Record<string, string>) => coz<DuyuruGorunumu>(sema, (await apiPost<{ duyuru?: unknown }>("/duyurular", g, basliklar))?.duyuru),
};
