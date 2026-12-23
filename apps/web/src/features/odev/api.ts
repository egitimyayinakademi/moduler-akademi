import type { DersOdevi, OdevListesi } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

/** `sahip`: öğretmenin kendi dersi ya da yönetim. Aynı uçlar, farklı kök (kararlar/18). */
export type OdevSahibi = "ogretmen" | "yonetim";
const KOK: Record<OdevSahibi, string> = { ogretmen: "/ogretmen/dersler", yonetim: "/ders-oturumlari" };
export const odevYolu = (sahip: OdevSahibi, dersId: string) => `${KOK[sahip]}/${encodeURIComponent(dersId)}/odev`;
export const listeYolu = (cocukId: string | null) => (cocukId ? `/cocuklarim/${encodeURIComponent(cocukId)}/odevler` : "/odevlerim");

const nesne = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== "object") throw new ApiHata("BILINMEYEN"); return v as Record<string, unknown>; };
const dizi = (v: unknown): Record<string, unknown>[] => { if (!Array.isArray(v)) throw new ApiHata("BILINMEYEN"); return v.map(nesne); };
const metin = (v: unknown): string => { if (typeof v !== "string") throw new ApiHata("BILINMEYEN"); return v; };
const metinYaDaBos = (v: unknown): string | null => (v === null || v === undefined ? null : metin(v));

export function dersOdeviCoz(y: unknown): DersOdevi {
  const d = nesne(y);
  if (typeof d.verilebilir !== "boolean") throw new ApiHata("BILINMEYEN");
  const o = d.odev === null ? null : nesne(d.odev);
  return {
    verilebilir: d.verilebilir,
    odev: o && { metin: metin(o.metin), sonTarih: metinYaDaBos(o.sonTarih), guncellemeAt: metin(o.guncellemeAt) },
    ogrenciler: dizi(d.ogrenciler).map((x) => ({ ogrenciId: metin(x.ogrenciId), ad: metin(x.ad), yapildiAt: metinYaDaBos(x.yapildiAt) })),
  };
}

export function odevListesiCoz(y: unknown): OdevListesi {
  const r = nesne(y);
  return {
    bugun: metin(r.bugun),
    odevler: dizi(r.odevler).map((o) => ({
      oturumId: metin(o.oturumId), kursAd: metin(o.kursAd), ogretmenAd: metin(o.ogretmenAd), dersAt: metin(o.dersAt), metin: metin(o.metin),
      sonTarih: metinYaDaBos(o.sonTarih), yapildiAt: metinYaDaBos(o.yapildiAt), isaretlenebilir: o.isaretlenebilir === true,
    })),
  };
}

export interface OdevGirdisi { metin: string; sonTarih: string | null }
export const odevApi = {
  ders: async (yol: string, s: AbortSignal) => dersOdeviCoz(await apiGet(yol, s)),
  yaz: async (yol: string, g: OdevGirdisi | null): Promise<void> => { await (g ? apiPut(yol, g) : apiPost(`${yol}/kaldir`, {})); },
  liste: async (cocukId: string | null, s: AbortSignal) => odevListesiCoz(await apiGet(listeYolu(cocukId), s)),
  isaretle: async (cocukId: string | null, oturumId: string, yapildi: boolean): Promise<void> => { await apiPut(`${listeYolu(cocukId)}/${encodeURIComponent(oturumId)}/yapildi`, { yapildi }); },
};
