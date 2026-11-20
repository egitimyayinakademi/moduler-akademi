import type { OgretmenDersAyrintisi, OgretmenDersGorunumu, OgretmenDersKaydi, OgretmenProgrami, YapamadimOnizlemesi, YoklamaDurumu } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz, type Sema } from "../../shared/sozlesme";

export type { OgretmenDersAyrintisi, OgretmenDersGorunumu, OgretmenDersKaydi, OgretmenProgrami, YoklamaDurumu };

const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;
function sema<T>(dogru: (v: Record<string, unknown>) => boolean): Sema<T> {
  return { safeParse: (v) => (nesne(v) && dogru(v) ? { success: true, data: v as T } : { success: false }) };
}
const dersSemasi = sema<OgretmenDersGorunumu>((v) => metin(v.id) && metin(v.kursAd) && metin(v.baslangicAt) && nesne(v.eylemler));
const kayitSemasi = sema<OgretmenDersKaydi>((v) => metin(v.randevuId) && metin(v.ogrenciAd) && metin(v.durum));

type Baslik = Record<string, string>;
const yol = (id: string, ek = "") => `/ogretmen/dersler/${encodeURIComponent(id)}${ek}`;

/** Sözleşme: ekip/kararlar/14. Öğretmen yanıtında telefon, veli, paket, doğum tarihi, öğrenci kimliği yok; eylemler sunucudan (L-18). */
export const ogretmenGunApi = {
  program: async (sorgu: string, signal: AbortSignal): Promise<OgretmenProgrami> => {
    const y = await apiGet<Partial<OgretmenProgrami>>(`/ogretmen/dersler${sorgu ? `?${sorgu}` : ""}`, signal);
    if (!nesne(y)) throw new ApiHata("BILINMEYEN");
    return { dersler: listeCoz<OgretmenDersGorunumu>(dersSemasi, y, "dersler"), baslangicAt: String(y.baslangicAt ?? ""), bitisAt: String(y.bitisAt ?? ""), sunucuSaati: typeof y.sunucuSaati === "string" ? y.sunucuSaati : new Date().toISOString() };
  },
  ayrinti: async (id: string, signal: AbortSignal): Promise<OgretmenDersAyrintisi> => {
    const y = await apiGet<{ ders?: unknown; sunucuSaati?: unknown }>(yol(id), signal);
    return { ders: coz<OgretmenDersGorunumu>(dersSemasi, y?.ders), kayitlar: listeCoz<OgretmenDersKaydi>(kayitSemasi, y, "kayitlar"), sunucuSaati: typeof y?.sunucuSaati === "string" ? y.sunucuSaati : new Date().toISOString() };
  },
  /** Cihaz taslağı tek istekte gider; her aktif randevu için bir satır (L-13). */
  tamamla: (id: string, yoklama: { randevuId: string; durum: YoklamaDurumu }[], b: Baslik) => apiPost(yol(id, "/tamamla"), { yoklama }, b),
  yapamadimOnizle: async (id: string): Promise<YapamadimOnizlemesi> => {
    const y = await apiGet<Partial<YapamadimOnizlemesi>>(yol(id, "/yapamadim-onizleme"));
    if (!nesne(y) || typeof y.etkilenenOgrenciSayisi !== "number") throw new ApiHata("BILINMEYEN");
    return { etkilenenOgrenciSayisi: y.etkilenenOgrenciSayisi };
  },
  yapamadim: (id: string, gerekce: string, b: Baslik) => apiPost(yol(id, "/yapamadim"), { gerekce }, b),
};
