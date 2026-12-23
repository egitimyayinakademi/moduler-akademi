import type { GecerliUcret, HakedisRaporu, HakedisSatiri, OgretmenUcretiEkle } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { GecerliUcret, HakedisRaporu, HakedisSatiri, OgretmenUcretiEkle };

const hata = (): never => { throw new ApiHata("BILINMEYEN"); };
const nesne = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : hata());
const metin = (v: unknown): string => (typeof v === "string" ? v : hata());
const tam = (v: unknown): number => (Number.isSafeInteger(v) ? (v as number) : hata());
const ucret = (v: unknown): GecerliUcret | null => { if (v === null) return null; const u = nesne(v); return { saatKurus: tam(u.saatKurus), gecerliBas: metin(u.gecerliBas) }; };

/** Biçim dışı yanıt hata sayılır: yanlış tutar göstermektense hata göstermek. */
export function hakedisCoz(y: unknown): HakedisRaporu {
  const r = nesne(y);
  const t = nesne(r.toplam);
  if (!Array.isArray(r.ogretmenler)) return hata();
  return {
    bas: metin(r.bas), bit: metin(r.bit),
    ogretmenler: r.ogretmenler.map((h) => {
      const o = nesne(h);
      const u = nesne(o.ucret);
      return { ogretmenId: metin(o.ogretmenId), ad: metin(o.ad), dersSayisi: tam(o.dersSayisi), dakika: tam(o.dakika), kurus: tam(o.kurus), ucretsizDers: tam(o.ucretsizDers), ucret: { bireysel: ucret(u.bireysel), grup: ucret(u.grup) } };
    }),
    toplam: { dersSayisi: tam(t.dersSayisi), dakika: tam(t.dakika), kurus: tam(t.kurus), ucretsizDers: tam(t.ucretsizDers) },
  };
}
export const hakedisApi = {
  rapor: async (bas: string, bit: string, s: AbortSignal) => hakedisCoz(await apiGet(`/rapor/hakedis?bas=${encodeURIComponent(bas)}&bit=${encodeURIComponent(bit)}`, s)),
  ucretYaz: async (g: OgretmenUcretiEkle, b: Record<string, string>): Promise<void> => { await apiPost("/rapor/hakedis/ucretler", g, b); },
};
