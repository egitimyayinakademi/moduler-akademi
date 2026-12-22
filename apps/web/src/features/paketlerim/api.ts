import type { BankaBilgisi, KartOdemeBaslatYaniti, IadeOnizlemeGorunumu, OgrenciIadeTalebiGorunumu, OgrenciOdemeGorunumu, OgrenciPaketGorunumu } from "@akademi/shared";
import { ibanGecerliMi } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { BankaBilgisi, IadeOnizlemeGorunumu, OgrenciIadeTalebiGorunumu, OgrenciOdemeGorunumu, OgrenciPaketGorunumu };

const dizi = <T,>(y: unknown, alan: string): T[] => {
  const v = (y as Record<string, unknown> | undefined)?.[alan];
  if (!Array.isArray(v)) throw new ApiHata("BILINMEYEN");
  return v as T[];
};

/** Sözleşme: apps/api/src/rota/paket.ts (/odemelerim) ve iade.ts (/paketlerim, /iade-taleplerim). Tutar ve iade hesabı sunucudandır. */
export const paketlerimApi = {
  paketler: async (s: AbortSignal) => dizi<OgrenciPaketGorunumu>(await apiGet("/paketlerim", s), "paketler"),
  odemeler: async (s: AbortSignal): Promise<{ odemeler: OgrenciOdemeGorunumu[]; banka: BankaBilgisi | null }> => {
    const y = await apiGet<{ banka?: Partial<BankaBilgisi> | null }>("/odemelerim", s);
    const b = y?.banka;
    // Eksik ya da biçimsiz banka bilgisi hiç gösterilmez: yanlış hesaba para gitmesindense "akademiden isteyin" yazılır.
    const banka = b && typeof b.hesapSahibi === "string" && typeof b.bankaAdi === "string" && typeof b.iban === "string" && ibanGecerliMi(b.iban) ? (b as BankaBilgisi) : null;
    return { odemeler: dizi<OgrenciOdemeGorunumu>(y, "odemeler"), banka };
  },
  iadeler: async (s: AbortSignal) => dizi<OgrenciIadeTalebiGorunumu>(await apiGet("/iade-taleplerim", s), "iadeler"),
  onizle: async (paketId: string, ders: number | null, s: AbortSignal): Promise<IadeOnizlemeGorunumu> => {
    const y = await apiGet<{ onizleme?: IadeOnizlemeGorunumu }>(`/paketlerim/${encodeURIComponent(paketId)}/iade-onizleme${ders ? `?istenenDers=${ders}` : ""}`, s);
    if (!y?.onizleme) throw new ApiHata("BILINMEYEN");
    return y.onizleme;
  },
  iadeTalebi: async (paketId: string, g: { istenenDers?: number; gerekce?: string }, basliklar: Record<string, string>): Promise<OgrenciIadeTalebiGorunumu> => {
    const y = await apiPost<{ iade?: OgrenciIadeTalebiGorunumu }>(`/paketlerim/${encodeURIComponent(paketId)}/iade-talebi`, g, basliklar);
    if (!y?.iade) throw new ApiHata("BILINMEYEN");
    return y.iade;
  },
  /** iyzico ödeme sayfası adresi (https). Tarayıcı oraya yönlenir; dönüşte sunucu /odemelerim?kart=... adresine geri gönderir. */
  kartBaslat: async (odemeId: string): Promise<string> => {
    const y = await apiPost<Partial<KartOdemeBaslatYaniti>>(`/odemelerim/${encodeURIComponent(odemeId)}/kart`, {});
    if (typeof y?.odemeSayfasiUrl !== "string" || !y.odemeSayfasiUrl.startsWith("https://")) throw new ApiHata("BILINMEYEN");
    return y.odemeSayfasiUrl;
  },
  iadeIptal: async (id: string, basliklar: Record<string, string>) => { await apiPost(`/iade-taleplerim/${encodeURIComponent(id)}/iptal`, {}, basliklar); },
  /** Dekont ham dosya gövdesidir (JSON değil); tür içerik imzasıyla sunucuda doğrulanır. Idempotent değil: aynı dosya sunucuda tek kayda iner. */
  dekontYukle: async (odemeId: string, dosya: File): Promise<void> => {
    let y: Response;
    try {
      y = await fetch(`/odemelerim/${encodeURIComponent(odemeId)}/dekont`, {
        method: "POST", credentials: "include", body: dosya,
        headers: { Accept: "application/json", "X-Istemci": "web", "Content-Type": dosya.type },
      });
    } catch {
      throw new ApiHata("BAGLANTI_YOK");
    }
    if (y.ok) return;
    let g: { kod?: unknown; parametreler?: unknown } = {};
    try { g = (await y.json()) as typeof g; } catch { /* gövdesiz hata */ }
    if (typeof g.kod !== "string") throw new ApiHata([502, 503, 504].includes(y.status) ? "BAGLANTI_YOK" : "BILINMEYEN");
    const p = g.parametreler && typeof g.parametreler === "object" ? (g.parametreler as Record<string, string>) : {};
    throw new ApiHata(g.kod, p);
  },
};
