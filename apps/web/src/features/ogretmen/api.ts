import { ogretmenAyrintisiSemasi, ogretmenGorunumuSemasi, type OgretmenAyrintisi, type OgretmenGorunumu } from "@akademi/shared";
import { parolaBaglantisiIste } from "../personel/api";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz } from "../../shared/sozlesme";

export type Ogretmen = OgretmenGorunumu;
export type { OgretmenAyrintisi };

const yol = (id: string, ek = "") => `/ogretmenler/${encodeURIComponent(id)}${ek}`;

/** Yalnız yeni hesapta dolu; var olan personelde null. Biçim dışıysa genel hata: belirteç tahmin edilmez. */
function belirtecOku(y: { davetBelirteci?: unknown } | undefined): string | null {
  if (y?.davetBelirteci === null) return null;
  if (typeof y?.davetBelirteci !== "string" || !y.davetBelirteci) throw new ApiHata("BILINMEYEN");
  return y.davetBelirteci;
}

export type YeniOgretmen =
  | { adSoyad: string; eposta: string; telefon: string; branslar: string[]; sabitLink: string | null; gerekce: string }
  | { kullaniciId: string; branslar: string[]; sabitLink: string | null; gerekce: string };

export interface OgretmenDuzeltme {
  adSoyad?: string;
  eposta?: string;
  telefon?: string;
  sabitLink?: string | null;
  surum: number;
  gerekce: string;
}

/**
 * Sözleşme: ekip/kararlar/11_faz1_cekirdek.md bölüm 4. Davet belirteci yalnız dönüş değeridir: burada saklanmaz, yazılmaz.
 * `ayrinti` her çağrıda denetime yazılır (karar 30): sayfa açılışında değil, kişi isteyince çağrılır; yanıtı önbelleğe girmez.
 */
export const ogretmenApi = {
  listele: async (signal: AbortSignal): Promise<Ogretmen[]> => listeCoz<Ogretmen>(ogretmenGorunumuSemasi, await apiGet("/ogretmenler", signal), "ogretmenler"),
  ayrinti: async (id: string): Promise<OgretmenAyrintisi> => coz<OgretmenAyrintisi>(ogretmenAyrintisiSemasi, (await apiGet<{ ogretmen?: unknown }>(yol(id)))?.ogretmen),
  ekle: async (g: YeniOgretmen): Promise<{ belirtec: string | null; id: string | null }> => {
    const y = await apiPost<{ davetBelirteci?: unknown; ogretmen?: { id?: unknown } }>("/ogretmenler", g);
    return { belirtec: belirtecOku(y), id: typeof y?.ogretmen?.id === "string" ? y.ogretmen.id : null };
  },
  guncelle: (id: string, g: OgretmenDuzeltme) => apiPut(yol(id), g),
  branslarDegistir: (id: string, g: { branslar: string[]; surum: number }) => apiPut(yol(id, "/branslar"), g),
  sifreBaglantisi: (id: string, gerekce: string) => parolaBaglantisiIste(yol(id), gerekce),
  davetYenile: async (id: string, gerekce: string): Promise<string> => {
    const b = belirtecOku(await apiPost<{ davetBelirteci?: unknown }>(yol(id, "/davet"), { gerekce }));
    if (!b) throw new ApiHata("BILINMEYEN");
    return b;
  },
  pasiflestir: (id: string, gerekce: string) => apiPost(yol(id, "/pasiflestir"), { gerekce }),
};
