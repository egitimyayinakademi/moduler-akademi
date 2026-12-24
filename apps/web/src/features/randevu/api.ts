import type { DersBulSonucu, HaftalarSonucu, RandevuGorunumu, RandevuListesi } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz, type Sema } from "../../shared/sozlesme";

export type { DersBulSatiri, DersBulSonucu, HaftalarSonucu, RandevuGorunumu } from "@akademi/shared";

const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Biçim dışı yanıtta tahmin yürütülmez; web zod'a bağlanmaz, anahtar alanlar elle doğrulanır. */
function sema<T>(dogru: (v: Record<string, unknown>) => boolean): Sema<T> {
  return { safeParse: (v) => (nesne(v) && dogru(v) ? { success: true, data: v as T } : { success: false }) };
}

const randevuSemasi = sema<RandevuGorunumu>((v) => metin(v.id) && metin(v.oturumId) && metin(v.baslangicAt) && metin(v.durum) && typeof v.iptalEdilebilir === "boolean");
const dersBulSemasi = sema<DersBulSonucu["dersler"][number]>((v) => metin(v.oturumId) && metin(v.baslangicAt) && typeof v.kalanYer === "number");

function dersBulCoz(y: unknown): DersBulSonucu {
  if (!nesne(y)) throw new ApiHata("BILINMEYEN");
  return {
    dersler: listeCoz(dersBulSemasi, y, "dersler"),
    baslangicAt: String(y.baslangicAt ?? ""), bitisAt: String(y.bitisAt ?? ""), kesildi: y.kesildi === true,
    sunucuSaati: typeof y.sunucuSaati === "string" ? y.sunucuSaati : new Date().toISOString(),
  };
}

const hakSemasi = sema<HaftalarSonucu["haklar"][number]>((v) => metin(v.bitisAt) && typeof v.kalan === "number");

export type Kapsam = "yaklasan" | "gecmis";
export interface DersFiltresi { kursId?: string }

/** Yazma uçları `Idempotency-Key` ister: anahtarı `useYazma` verir, burada yalnız başlığa taşınır. */
type Baslik = Record<string, string>;

/** Sözleşme: ekip/kararlar/13_faz1_randevu.md. Öğrenci kimliği istekte yok, oturumdan gelir (L-15). */
export const randevuApi = {
  randevularim: async (kapsam: Kapsam, signal: AbortSignal): Promise<RandevuListesi<RandevuGorunumu>> => {
    const y = await apiGet<{ sunucuSaati?: unknown }>(`/randevularim?kapsam=${kapsam}`, signal);
    return { randevular: listeCoz<RandevuGorunumu>(randevuSemasi, y, "randevular"), sunucuSaati: typeof y?.sunucuSaati === "string" ? y.sunucuSaati : new Date().toISOString() };
  },
  iptal: async (id: string, b: Baslik): Promise<RandevuGorunumu> =>
    coz<RandevuGorunumu>(randevuSemasi, (await apiPost<{ randevu?: unknown }>(`/randevularim/${encodeURIComponent(id)}/iptal`, {}, b))?.randevu),
  planItirazi: async (id: string, b: Baslik): Promise<RandevuGorunumu> =>
    coz<RandevuGorunumu>(randevuSemasi, (await apiPost<{ randevu?: unknown }>(`/randevularim/${encodeURIComponent(id)}/plan-itirazi`, {}, b))?.randevu),
  dersBul: async (f: DersFiltresi, signal: AbortSignal): Promise<DersBulSonucu> => {
    const q = f.kursId ? `?kursId=${encodeURIComponent(f.kursId)}` : "";
    return dersBulCoz(await apiGet(`/ders-bul${q}`, signal));
  },
  /** Velinin 13 yaş altı çocuğu adına (kararlar/17): aynı biçim, ayrı uç. */
  cocukDersBul: async (cocukId: string, signal: AbortSignal): Promise<DersBulSonucu> => dersBulCoz(await apiGet(`/cocuklarim/${encodeURIComponent(cocukId)}/ders-bul`, signal)),
  /** Haftalık dersin birlikte alınabilecek tarihleri (kararlar/22): yalnız önizleme. `cocukId` null: öğrencinin kendisi. */
  haftalar: async (cocukId: string | null, oturumId: string, signal: AbortSignal): Promise<HaftalarSonucu> => {
    const y = await apiGet<Record<string, unknown>>(`${cocukId ? `/cocuklarim/${encodeURIComponent(cocukId)}` : ""}/ders-bul/${encodeURIComponent(oturumId)}/haftalar`, signal);
    return { dersler: listeCoz(dersBulSemasi, y, "dersler"), haklar: listeCoz(hakSemasi, y, "haklar"), sunucuSaati: typeof y?.sunucuSaati === "string" ? y.sunucuSaati : new Date().toISOString() };
  },
  /** Dolu derste yer açılınca haber isteği (kararlar/18). `cocukId` null: öğrencinin kendisi. */
  bekle: async (cocukId: string | null, oturumId: string, beklemede: boolean): Promise<void> => {
    await apiPut(`${cocukId ? `/cocuklarim/${encodeURIComponent(cocukId)}` : ""}/ders-bul/${encodeURIComponent(oturumId)}/bekleme`, { beklemede });
  },
  cocukRandevuAl: async (cocukId: string, oturumId: string, b: Baslik): Promise<RandevuGorunumu> =>
    coz<RandevuGorunumu>(randevuSemasi, (await apiPost<{ randevu?: unknown }>(`/cocuklarim/${encodeURIComponent(cocukId)}/randevular`, { oturumId }, b))?.randevu),
  randevuAl: async (oturumId: string, b: Baslik): Promise<RandevuGorunumu> =>
    coz<RandevuGorunumu>(randevuSemasi, (await apiPost<{ randevu?: unknown }>("/randevularim", { oturumId }, b))?.randevu),
};
