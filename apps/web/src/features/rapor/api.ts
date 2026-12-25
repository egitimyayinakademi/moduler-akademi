import type { DersRaporu, FinansRaporu } from "@akademi/shared";
import { apiGet } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { DersRaporu, FinansRaporu };

const sayi = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const metin = (v: unknown): v is string => typeof v === "string";
const nesne = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== "object") throw new ApiHata("BILINMEYEN"); return v as Record<string, unknown>; };
const dizi = (v: unknown): Record<string, unknown>[] => { if (!Array.isArray(v)) throw new ApiHata("BILINMEYEN"); return v.map(nesne); };
const gerekli = <T,>(v: T | null): T => { if (v === null) throw new ApiHata("BILINMEYEN"); return v; };

/** Biçim dışı yanıt hata sayılır (yanlış sayı göstermektense hata göstermek). Sözleşme: apps/api/src/moduller/rapor/rapor-rota.ts. */
export function dersCoz(y: unknown): DersRaporu {
  const r = nesne(y); const t = nesne(r.toplam);
  const s = (o: Record<string, unknown>, k: string) => (sayi(o[k]) ? (o[k] as number) : gerekli<number>(null));
  return {
    bas: metin(r.bas) ? r.bas : gerekli<string>(null),
    bit: metin(r.bit) ? r.bit : gerekli<string>(null),
    gunler: dizi(r.gunler).map((g) => ({ gun: metin(g.gun) ? g.gun : gerekli<string>(null), planli: s(g, "planli"), tamamlanan: s(g, "tamamlanan"), iptal: s(g, "iptal"), randevu: s(g, "randevu") })),
    toplam: { planli: s(t, "planli"), tamamlanan: s(t, "tamamlanan"), iptal: s(t, "iptal"), randevu: s(t, "randevu"), minKatilimciIptali: s(t, "minKatilimciIptali") },
    ogretmenler: dizi(r.ogretmenler).map((o) => ({ ogretmenId: metin(o.ogretmenId) ? o.ogretmenId : gerekli<string>(null), ad: metin(o.ad) ? o.ad : gerekli<string>(null), planli: s(o, "planli"), tamamlanan: s(o, "tamamlanan"), iptal: s(o, "iptal") })),
  };
}

export function finansCoz(y: unknown): FinansRaporu {
  const r = nesne(y); const t = nesne(r.tahsilat); const i = nesne(r.iade); const b = nesne(r.bekleyen);
  const s = (o: Record<string, unknown>, k: string) => (sayi(o[k]) ? (o[k] as number) : gerekli<number>(null));
  return {
    bas: metin(r.bas) ? r.bas : gerekli<string>(null),
    bit: metin(r.bit) ? r.bit : gerekli<string>(null),
    tahsilat: { adet: s(t, "adet"), kurus: s(t, "kurus") },
    iade: { adet: s(i, "adet"), kurus: s(i, "kurus") },
    netKurus: s(r, "netKurus"),
    gunler: dizi(r.gunler).map((g) => ({ gun: metin(g.gun) ? g.gun : gerekli<string>(null), adet: s(g, "adet"), kurus: s(g, "kurus"), iadeAdet: s(g, "iadeAdet"), iadeKurus: s(g, "iadeKurus") })),
    yontemler: dizi(r.yontemler).map((g) => ({ yontem: metin(g.yontem) ? g.yontem : gerekli<string>(null), adet: s(g, "adet"), kurus: s(g, "kurus") })),
    bekleyen: { adet: s(b, "adet"), kurus: s(b, "kurus"), enEskiAt: metin(b.enEskiAt) ? b.enEskiAt : null },
  };
}

const sorgu = (bas: string, bit: string) => `?bas=${encodeURIComponent(bas)}&bit=${encodeURIComponent(bit)}`;
export const raporApi = {
  ders: async (bas: string, bit: string, s?: AbortSignal) => dersCoz(await apiGet(`/rapor/ders${sorgu(bas, bit)}`, s)),
  finans: async (bas: string, bit: string, s?: AbortSignal) => finansCoz(await apiGet(`/rapor/finans${sorgu(bas, bit)}`, s)),
};
