import type { OgrenciAyrintisi, OgrenciIsKalemi, OgrenciListeSatiri, OgrenciSatiri, OgrenciSuzgeci, VeliAramaSonucu, VeliGorunumu, VeliIletisimi } from "@akademi/shared";
import { parolaBaglantisiIste } from "../personel/api";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { coz, listeCoz, type Sema } from "../../shared/sozlesme";

export type { OgrenciAyrintisi, OgrenciIsKalemi, OgrenciListeSatiri, OgrenciSatiri, VeliAramaSonucu, VeliGorunumu, VeliIletisimi };

const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const metin = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Biçim dışı yanıtta tahmin yürütülmez: web zod'a bağlanmaz, anahtar alanlar elle doğrulanır. */
function sema<T>(dogru: (v: Record<string, unknown>) => boolean): Sema<T> {
  return { safeParse: (v) => (nesne(v) && dogru(v) ? { success: true, data: v as T } : { success: false }) };
}

const satirSemasi = sema<OgrenciSatiri>((v) => metin(v.id) && metin(v.adSoyad) && metin(v.yasSinifi) && metin(v.hesapDurumu));
/** Bakiye okunamadıysa 0 uydurulmaz: sayı yoksa satır biçim dışıdır. */
const listeSemasi = sema<OgrenciListeSatiri>((v) => satirSemasi.safeParse(v).success && typeof v.kalanHak === "number");
const ayrintiSemasi = sema<OgrenciAyrintisi>((v) => metin(v.id) && metin(v.adSoyad) && Array.isArray(v.veliler) && Array.isArray(v.randevular));
const veliSemasi = sema<VeliGorunumu>((v) => metin(v.id) && metin(v.adSoyad) && Array.isArray(v.cocuklar));
const kalemSemasi = sema<OgrenciIsKalemi>((v) => metin(v.tur) && metin(v.ogrenciId) && metin(v.adSoyad));
const aramaSemasi = sema<VeliAramaSonucu>((v) => typeof v.bulundu === "boolean");

const yol = (id: string, ek = "") => `/ogrenciler/${encodeURIComponent(id)}${ek}`;
/** Ekran en çok bu kadar satır ister; dolarsa aramaya yönlendirir. */
export const OGRENCI_LISTE_SINIRI = 100;
const sorgu = (ara: string) => (ara.trim() ? `?ara=${encodeURIComponent(ara.trim())}` : "");

export type VeliGirdisi =
  | { veliId: string; teyit: true; iliski: string; gerekce?: string }
  | { adSoyad: string; telefon: string; eposta?: string; iliski: string; gerekce?: string };

export interface KayitGovdesi {
  adSoyad: string;
  dogumTarihi: string;
  eposta?: string;
  telefon?: string;
  veliler: VeliGirdisi[];
  kvkkOnay: true;
  kvkkTarihi: string;
  yinelenenOnay: boolean;
}

/** Davet belirteci yalnız dönüş değeridir: burada saklanmaz, yazılmaz. */
function belirtecOku(y: { davetBelirteci?: unknown } | undefined): string | null {
  if (y?.davetBelirteci === null) return null;
  if (typeof y?.davetBelirteci !== "string" || !y.davetBelirteci) throw new ApiHata("BILINMEYEN");
  return y.davetBelirteci;
}

function davetOku(y: { davetBelirteci?: unknown } | undefined): string {
  const b = belirtecOku(y);
  if (!b) throw new ApiHata("BILINMEYEN");
  return b;
}

/** Sözleşme: ekip/faz1/04_p6_ogrenci_veli_kaydi.md bölüm 4 ve 11. Veli numarası hiçbir öğrenci yanıtında yok. */
export const ogrenciApi = {
  /** Ad arama ve seçme (satış, randevu, iade): yalnız kimlik alanları. */
  listele: async (ara: string, signal: AbortSignal): Promise<OgrenciSatiri[]> => listeCoz<OgrenciSatiri>(satirSemasi, await apiGet(`/ogrenciler${sorgu(ara)}`, signal), "ogrenciler"),
  /** Öğrenciler ekranı: kalan hak ve bitişle. */
  hakListesi: async (ara: string, suzgec: OgrenciSuzgeci | null, signal: AbortSignal): Promise<OgrenciListeSatiri[]> => {
    const q = new URLSearchParams({ limit: String(OGRENCI_LISTE_SINIRI), ...(ara.trim() ? { ara: ara.trim() } : {}), ...(suzgec ? { suzgec } : {}) });
    return listeCoz<OgrenciListeSatiri>(listeSemasi, await apiGet(`/ogrenciler?${q}`, signal), "ogrenciler");
  },
  /** İletişim görüntüleme denetime yazılır (karar 30): yalnız kişi isteyince, yanıt önbelleğe girmez. */
  ayrinti: async (id: string, signal?: AbortSignal): Promise<OgrenciAyrintisi> =>
    coz<OgrenciAyrintisi>(ayrintiSemasi, (await apiGet<{ ogrenci?: unknown }>(yol(id), signal))?.ogrenci),
  isKalemleri: async (signal: AbortSignal): Promise<OgrenciIsKalemi[]> => listeCoz<OgrenciIsKalemi>(kalemSemasi, await apiGet("/ogrenciler/is-kalemleri", signal), "kalemler"),
  kaydet: async (g: KayitGovdesi): Promise<{ ogrenci: OgrenciSatiri; davetBelirteci: string | null }> => {
    const y = await apiPost<{ ogrenci?: unknown; davetBelirteci?: unknown }>("/ogrenciler", g);
    return { ogrenci: coz<OgrenciSatiri>(satirSemasi, y?.ogrenci), davetBelirteci: belirtecOku(y) };
  },
  veliAra: async (telefon: string): Promise<VeliAramaSonucu> => coz<VeliAramaSonucu>(aramaSemasi, (await apiPost<{ sonuc?: unknown }>("/veliler/ara", { telefon }))?.sonuc),
  veliEkle: (id: string, veli: VeliGirdisi) => apiPost(yol(id, "/veliler"), { veli }),
  sifreBaglantisi: (id: string, gerekce: string) => parolaBaglantisiIste(yol(id), gerekce),
  veliSifreBaglantisi: (veliId: string, gerekce: string) => parolaBaglantisiIste(`/veliler/${encodeURIComponent(veliId)}`, gerekce),
  davetYenile: async (id: string): Promise<string> => davetOku(await apiPost<{ davetBelirteci?: unknown }>(yol(id, "/davet"))),
  hesapAc: async (id: string, g: { eposta: string; telefon?: string; kvkkOnay: true; kvkkTarihi: string; gerekce: string }): Promise<string> =>
    davetOku(await apiPost<{ davetBelirteci?: unknown }>(yol(id, "/hesap"), g)),
  veliDavet: async (veliId: string, g: { eposta?: string; gerekce: string }): Promise<string> =>
    davetOku(await apiPost<{ davetBelirteci?: unknown }>(`/veliler/${encodeURIComponent(veliId)}/davet`, g)),
  iletisim: (id: string, g: { eposta?: string; telefon?: string; gerekce: string }) => apiPost(yol(id, "/iletisim"), g),
  dogumTarihi: (id: string, g: { dogumTarihi: string; gerekce: string }) => apiPost(yol(id, "/dogum-tarihi"), g),
  bagKapat: (id: string, veliId: string, gerekce: string) => apiPost(yol(id, `/veliler/${encodeURIComponent(veliId)}/kapat`), { gerekce }),
  birincilYap: (id: string, veliId: string, gerekce: string) => apiPost(yol(id, `/veliler/${encodeURIComponent(veliId)}/birincil`), { gerekce }),
  veliTelefon: (veliId: string, g: { telefon: string; gerekce: string }) => apiPost(`/veliler/${encodeURIComponent(veliId)}/telefon`, g),
  /** Numara açma (spec 20.2): ayrı istek, yalnız veli.baglanti; sunucu her açışı denetime yazar. */
  veliIletisim: async (veliId: string): Promise<VeliIletisimi> => {
    const y = await apiGet<{ iletisim?: Partial<VeliIletisimi> }>(`/veliler/${encodeURIComponent(veliId)}/iletisim`);
    const i = y.iletisim;
    if (!nesne(i)) throw new ApiHata("BILINMEYEN");
    return { telefon: typeof i.telefon === "string" ? i.telefon : null, eposta: typeof i.eposta === "string" ? i.eposta : null };
  },
  veliler: async (ara: string, signal: AbortSignal): Promise<VeliGorunumu[]> => listeCoz<VeliGorunumu>(veliSemasi, await apiGet(`/veliler${sorgu(ara)}`, signal), "veliler"),
};
