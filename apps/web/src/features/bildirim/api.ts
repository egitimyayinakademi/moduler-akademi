import type { BildirimAyarlari, BildirimGorunumu, BildirimListesi } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export type { BildirimAyarlari, BildirimGorunumu, BildirimListesi };

const metin = (v: unknown): v is string => typeof v === "string";

/** Biçim dışı satır listeden düşer; yolu uygulama içi göreli yol olmayan bildirim bağlantısız gösterilir (açık yönlendirme olmaz). */
export function satirCoz(v: unknown): BildirimGorunumu | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!metin(r.id) || !metin(r.olay) || !metin(r.baslik) || !metin(r.metin) || !metin(r.olusmaAt)) return null;
  const yol = metin(r.hedefYol) && /^\/[A-Za-z0-9/_-]*$/.test(r.hedefYol) && !r.hedefYol.startsWith("//") ? r.hedefYol : null;
  return { id: r.id, olay: r.olay, baslik: r.baslik, metin: r.metin, hedefYol: yol, olusmaAt: r.olusmaAt, okunduAt: metin(r.okunduAt) ? r.okunduAt : null };
}

export function listeCoz(y: unknown): BildirimListesi {
  const r = y as Record<string, unknown> | undefined;
  if (!r || !Array.isArray(r.bildirimler) || typeof r.okunmamisSayisi !== "number") throw new ApiHata("BILINMEYEN");
  return {
    bildirimler: r.bildirimler.map(satirCoz).filter((x): x is BildirimGorunumu => x !== null),
    okunmamisSayisi: r.okunmamisSayisi,
    sonraki: metin(r.sonraki) ? r.sonraki : null,
  };
}

/** Eksik ya da eski sunucu yanıtı: kanal kapalı sayılır, ayar bölümü çizilmez. */
export function ayarlarCoz(y: unknown): BildirimAyarlari {
  const r = (y ?? {}) as Record<string, unknown>;
  return { cihazAnahtari: metin(r.cihazAnahtari) ? r.cihazAnahtari : null, epostaKanali: r.epostaKanali === true, eposta: r.eposta !== false };
}

/** Sözleşme: apps/api/src/moduller/bildirim/bildirim-rota.ts. */
export const bildirimApi = {
  liste: async (oncesi: string | null, s?: AbortSignal) => listeCoz(await apiGet(`/bildirimlerim${oncesi ? `?oncesi=${encodeURIComponent(oncesi)}` : ""}`, s)),
  okundu: (id: string) => apiPost(`/bildirimlerim/${encodeURIComponent(id)}/okundu`),
  ayarlar: async (s?: AbortSignal) => ayarlarCoz(await apiGet("/bildirimlerim/ayarlar", s)),
  aboneOl: (g: { adres: string; acikAnahtar: string; gizli: string }) => apiPost("/bildirimlerim/abonelik", g),
  abonelikBirak: (adres: string) => apiPost("/bildirimlerim/abonelik/birak", { adres }),
  tercih: async (eposta: boolean) => ayarlarCoz(await apiPost("/bildirimlerim/tercih", { eposta })),
  tumunuOkundu: () => apiPost("/bildirimlerim/tumunu-okundu"),
};
