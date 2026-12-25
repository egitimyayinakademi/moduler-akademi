import type { AydinlatmaYaniti, YasalMetin, YasalMetinDurumu, YasalMetinTuru, YasalMetinYonetimi } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { AydinlatmaYaniti, YasalMetin, YasalMetinDurumu, YasalMetinTuru, YasalMetinYonetimi };

const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function metinCoz(v: unknown): YasalMetin | null {
  if (v === null) return null;
  if (!nesne(v) || typeof v.surum !== "number" || typeof v.metin !== "string" || !v.metin || typeof v.guncellemeAt !== "string") throw new ApiHata("BILINMEYEN");
  return { surum: v.surum, metin: v.metin, guncellemeAt: v.guncellemeAt };
}

/** Biçim dışı yanıt hata sayılır: yanlış metne onay alınmaz. */
export function durumCoz(y: unknown): YasalMetinDurumu {
  if (!nesne(y) || typeof y.aydinlatmaBekliyor !== "boolean") throw new ApiHata("BILINMEYEN");
  const k = y.kayitIzni;
  if (k === null || k === undefined) return { aydinlatmaBekliyor: y.aydinlatmaBekliyor, kayitIzni: null };
  const metin = nesne(k) ? metinCoz(k.metin) : null;
  if (!nesne(k) || !metin || !Array.isArray(k.kisiler)) throw new ApiHata("BILINMEYEN");
  return {
    aydinlatmaBekliyor: y.aydinlatmaBekliyor,
    kayitIzni: {
      metin,
      kisiler: k.kisiler.map((x: unknown) => {
        if (!nesne(x) || typeof x.ogrenciId !== "string" || typeof x.ad !== "string") throw new ApiHata("BILINMEYEN");
        return { ogrenciId: x.ogrenciId, ad: x.ad, kendisi: x.kendisi === true, izin: x.izin === true };
      }),
    },
  };
}

/** Sözleşme: apps/api/src/moduller/yasal/yasal-metin-rota.ts, ekip/kararlar/17. */
export const yasalApi = {
  aydinlatma: async (s?: AbortSignal): Promise<AydinlatmaYaniti> => {
    const y = await apiGet<unknown>("/yasal-metinler/aydinlatma", s);
    if (!nesne(y)) throw new ApiHata("BILINMEYEN");
    return { metin: metinCoz(y.metin ?? null) };
  },
  durumum: async (s?: AbortSignal) => durumCoz(await apiGet("/yasal-metinler/durumum", s)),
  okudum: async (surum: number): Promise<void> => { await apiPost("/yasal-metinler/okudum", { surum }); },
  kayitIzni: async (g: { ogrenciId: string; izin: boolean; surum: number }): Promise<void> => { await apiPost("/yasal-metinler/kayit-izni", g); },
  yonetim: async (s?: AbortSignal): Promise<YasalMetinYonetimi> => {
    const y = await apiGet<unknown>("/yasal-metinler/yonetim", s);
    if (!nesne(y) || !nesne(y.metinler)) throw new ApiHata("BILINMEYEN");
    return { metinler: { aydinlatma: metinCoz(y.metinler.aydinlatma ?? null), ders_kaydi_rizasi: metinCoz(y.metinler.ders_kaydi_rizasi ?? null) } };
  },
  kaydet: async (tur: YasalMetinTuru, g: { metin: string; surum: number; gerekce: string }): Promise<void> => {
    await apiPut(`/yasal-metinler/yonetim/${tur}`, g);
  },
};
