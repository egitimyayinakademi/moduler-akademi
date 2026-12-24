import type { AramaNedeni, AramaSonucu, Aranacak, PaketIstegi, PaketIstegiDurumu } from "@akademi/shared";
import { apiGet, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { ogrenciApi } from "../ogrenci/api";

export type { AramaNedeni, AramaSonucu, Aranacak, PaketIstegi };

const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;
function sema<T>(dogru: (v: Record<string, unknown>) => boolean): Sema<T> {
  return { safeParse: (v) => (v && typeof v === "object" && dogru(v as Record<string, unknown>) ? { success: true, data: v as T } : { success: false }) };
}
const aranacakSemasi = sema<Aranacak>((v) => metin(v.ogrenciId) && metin(v.ad) && metin(v.neden) && typeof v.hak === "number");
const istekSemasi = sema<PaketIstegi>((v) => metin(v.ogrenciId) && metin(v.ad) && metin(v.olusmaAt));
const yol = (id: string, ek: string) => `/ogrenciler/${encodeURIComponent(id)}${ek}`;

/** Aranacak numara: 18 yaş altında birincil velinin, 18 ve üstünde öğrencinin. */
export interface AramaHedefi { kime: string; velinin: boolean; telefon: string | null }

/** Sözleşme: ekip/kararlar/20_gemini_tartismasi.md. */
export const aranacakApi = {
  listele: async (signal: AbortSignal): Promise<Aranacak[]> => listeCoz<Aranacak>(aranacakSemasi, await apiGet("/ogrenciler/aranacaklar", signal), "aranacaklar"),
  isaretle: (id: string, sonuc: AramaSonucu | null) => apiPut(yol(id, "/arandi"), { sonuc }),
  istekler: async (signal: AbortSignal): Promise<PaketIstegi[]> => listeCoz<PaketIstegi>(istekSemasi, await apiGet("/paketler/istekler", signal), "istekler"),
  istekKapat: (id: string) => apiPut(`/paketler/istekler/${encodeURIComponent(id)}/kapat`, {}),
  /** Numara yalnız "Ara"ya basılınca, var olan denetimli uçlardan okunur; önbelleğe girmez. */
  hedef: async (ogrenciId: string): Promise<AramaHedefi> => {
    const o = await ogrenciApi.ayrinti(ogrenciId);
    if (o.yasSinifi === "yas_18_ustu") return { kime: o.adSoyad, velinin: false, telefon: o.telefon ?? null };
    const veli = o.veliler.find((v) => v.birincil) ?? o.veliler[0];
    if (!veli) return { kime: o.adSoyad, velinin: true, telefon: null };
    return { kime: veli.adSoyad, velinin: true, telefon: (await ogrenciApi.veliIletisim(veli.veliId)).telefon };
  },
};

/** Öğrencinin kendi isteği ya da velinin çocuğu için isteği; aynı biçim. */
export const paketIstegiApi = {
  yol: (cocukId?: string) => (cocukId ? `/cocuklarim/${encodeURIComponent(cocukId)}/paket-istegi` : "/odemelerim/paket-istegi"),
  oku: async (cocukId: string | undefined, signal: AbortSignal): Promise<PaketIstegiDurumu> => durumCoz(await apiGet(paketIstegiApi.yol(cocukId), signal)),
  gonder: async (cocukId?: string): Promise<PaketIstegiDurumu> => durumCoz(await apiPut(paketIstegiApi.yol(cocukId), {})),
};
function durumCoz(y: unknown): PaketIstegiDurumu {
  const v = y as Partial<PaketIstegiDurumu> | null;
  if (!v || typeof v !== "object" || !(v.istekAt === null || metin(v.istekAt))) throw new ApiHata("BILINMEYEN");
  return { istekAt: v.istekAt };
}
