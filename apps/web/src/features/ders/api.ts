import type { Bekleyen, OturumGorunumu, PersonelRandevuGorunumu, YoklamaDurumu } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz, type Sema } from "../../shared/sozlesme";

export type { OturumGorunumu, PersonelRandevuGorunumu };

const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;
function sema<T>(dogru: (v: Record<string, unknown>) => boolean): Sema<T> {
  return { safeParse: (v) => (nesne(v) && dogru(v) ? { success: true, data: v as T } : { success: false }) };
}
const oturumSemasi = sema<OturumGorunumu>((v) => metin(v.id) && metin(v.kursAd) && metin(v.baslangicAt) && metin(v.durum) && typeof v.surum === "number");
const randevuSemasi = sema<PersonelRandevuGorunumu>((v) => metin(v.id) && metin(v.ogrenciAd) && metin(v.durum));
const bekleyenSemasi = sema<Bekleyen>((v) => metin(v.ogrenciId) && metin(v.ad) && metin(v.eklenmeAt));

export type Segment = "yaklasan" | "taslak" | "gecmis";
type Baslik = Record<string, string>;
const GUN = 86_400_000;

/** Pencere: yaklaşan ve taslak bugünden 28 gün, geçmiş son 28 gün (API en çok 42 gün). Sözleşme: ekip/kararlar/12 (G-04..G-08). */
export function aralik(s: Segment, simdi = Date.now()): string {
  const iso = (t: number) => new Date(t).toISOString();
  if (s === "gecmis") return `baslangic=${encodeURIComponent(iso(simdi - 28 * GUN))}&bitis=${encodeURIComponent(iso(simdi))}`;
  return `baslangic=${encodeURIComponent(iso(simdi))}&bitis=${encodeURIComponent(iso(simdi + 28 * GUN))}&durum=${s === "taslak" ? "taslak" : "yayinda"}`;
}

export interface IptalOnizlemesi { durum: string; etkilenenOgrenciSayisi: number; telafiSayisi: number }

export const dersApi = {
  oturumlar: async (s: Segment, signal: AbortSignal): Promise<{ oturumlar: OturumGorunumu[]; kesildi: boolean; sunucuSaati: string }> => {
    const y = await apiGet<{ kesildi?: unknown }>(`/ders-oturumlari?${aralik(s)}`, signal);
    const liste = listeCoz<OturumGorunumu>(oturumSemasi, y, "oturumlar");
    return { oturumlar: s === "gecmis" ? [...liste].reverse() : liste, kesildi: y?.kesildi === true, sunucuSaati: new Date().toISOString() };
  },
  randevular: async (oturumId: string, signal: AbortSignal): Promise<PersonelRandevuGorunumu[]> =>
    listeCoz<PersonelRandevuGorunumu>(randevuSemasi, await apiGet(`/randevular?oturumId=${encodeURIComponent(oturumId)}`, signal), "randevular"),
  bekleyenler: async (oturumId: string, signal: AbortSignal): Promise<Bekleyen[]> => listeCoz<Bekleyen>(bekleyenSemasi, await apiGet(`/ders-oturumlari/${encodeURIComponent(oturumId)}/bekleyenler`, signal), "bekleyenler"),
  yayinla: async (id: string, surum: number): Promise<OturumGorunumu> => coz<OturumGorunumu>(oturumSemasi, (await apiPost<{ oturum?: unknown }>(`/ders-oturumlari/${encodeURIComponent(id)}/yayinla`, { surum }))?.oturum),
  yayindanAl: async (id: string, surum: number): Promise<OturumGorunumu> => coz<OturumGorunumu>(oturumSemasi, (await apiPost<{ oturum?: unknown }>(`/ders-oturumlari/${encodeURIComponent(id)}/yayindan-al`, { surum }))?.oturum),
  iptalOnizle: async (id: string): Promise<IptalOnizlemesi> => {
    const y = await apiGet<Partial<IptalOnizlemesi>>(`/ders-oturumlari/${encodeURIComponent(id)}/iptal-onizleme`);
    if (!nesne(y) || typeof y.etkilenenOgrenciSayisi !== "number") throw new ApiHata("BILINMEYEN");
    return { durum: String(y.durum ?? ""), etkilenenOgrenciSayisi: y.etkilenenOgrenciSayisi, telafiSayisi: typeof y.telafiSayisi === "number" ? y.telafiSayisi : 0 };
  },
  iptal: (id: string, gerekce: string) => apiPost(`/ders-oturumlari/${encodeURIComponent(id)}/iptal`, { gerekce }),
  /** G-21: süresi geçmiş yoklamayı girer ya da girilmişi düzeltir; gerekçe zorunlu, hak defterine yazmaz. */
  yoklamaDuzelt: (id: string, yoklama: { randevuId: string; durum: YoklamaDurumu }[], gerekce: string, b: Baslik) => apiPost(`/ders-oturumlari/${encodeURIComponent(id)}/yoklama-duzelt`, { yoklama, gerekce }, b),
  randevuOlustur: (oturumId: string, ogrenciId: string, b: Baslik) => apiPost("/randevular", { oturumId, ogrenciId }, b),
  randevuIptal: (id: string, b: Baslik) => apiPost(`/randevular/${encodeURIComponent(id)}/iptal`, {}, b),
};
