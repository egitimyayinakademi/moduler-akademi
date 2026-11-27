import { ApiHata, type HataParametreleri } from "./hata";

/**
 * Tek fetch istemcisi. Oturum HttpOnly çerezde taşınır (credentials: include); JavaScript belirteç görmez.
 * Hata gövdesi her zaman { kod, parametreler }: burada ApiHata'ya çevrilir, ham sunucu metni yukarı çıkmaz.
 * İstek gövdesi (parola, kod) hiçbir yere yazılmaz; yol parametresine gizli değer konmaz.
 */
type Dinleyici = () => void;

const oturumYokDinleyicileri = new Set<Dinleyici>();

/** Herhangi bir istek oturumun bittiğini (401) öğrendiğinde haber verir; dönen işlev aboneliği kaldırır. */
export function oturumYokDinle(dinleyici: Dinleyici): () => void {
  oturumYokDinleyicileri.add(dinleyici);
  return () => {
    oturumYokDinleyicileri.delete(dinleyici);
  };
}

/** Sunucu saatine göre şimdi (L-29). Okuma yanıtlarındaki `sunucuSaati` farkı günceller; yetki kararı değildir, yalnız düğmeyi zamanında kaldırır. */
let saatFarkiMs = 0;
export const sunucuSimdi = (): number => Date.now() + saatFarkiMs;

function sunucuSaatiniOku(veri: unknown) {
  if (!veri || typeof veri !== "object" || !("sunucuSaati" in veri) || typeof veri.sunucuSaati !== "string") return;
  const an = Date.parse(veri.sunucuSaati);
  if (Number.isFinite(an)) saatFarkiMs = an - Date.now();
}

function hataGovdesi(metin: string): { kod?: unknown; parametreler?: unknown } {
  try {
    const veri: unknown = JSON.parse(metin);
    return veri && typeof veri === "object" ? veri : {};
  } catch {
    return {};
  }
}

function parametreleriAyikla(ham: unknown): HataParametreleri {
  if (!ham || typeof ham !== "object") return {};
  const sonuc: HataParametreleri = {};
  for (const [ad, deger] of Object.entries(ham)) {
    if (typeof deger === "string" || typeof deger === "number") sonuc[ad] = deger;
    // Dizi metne giremez; kaç öğe olduğu metin için yeter (KATILIM_EKSIK.eksik -> eksikSayisi).
    else if (Array.isArray(deger)) sonuc[`${ad}Sayisi`] = deger.length;
  }
  return sonuc;
}

export interface IstekSecenegi {
  yontem?: "GET" | "POST" | "PUT" | "PATCH";
  govde?: unknown;
  /** Düz metin gövde (CSV içe aktarım): `text/csv` gider, JSON'a çevrilmez. `govde` ile birlikte verilmez. */
  metin?: string | undefined;
  /** İptal edilince AbortError atılır, kullanıcıya hata gösterilmez. */
  signal?: AbortSignal | undefined;
  /** Ek başlık: Idempotency-Key gibi. */
  basliklar?: Record<string, string> | undefined;
}

export async function istek<T = void>(yol: string, secenek: IstekSecenegi = {}): Promise<T> {
  const basliklar: Record<string, string> = { Accept: "application/json", "X-Istemci": "web", ...secenek.basliklar };
  const govdeVar = secenek.govde !== undefined;
  const metinVar = secenek.metin !== undefined;
  if (govdeVar) basliklar["Content-Type"] = "application/json";
  else if (metinVar) basliklar["Content-Type"] = "text/csv";

  let yanit: Response;
  try {
    yanit = await fetch(yol, {
      method: secenek.yontem ?? "GET",
      credentials: "include",
      headers: basliklar,
      ...(govdeVar ? { body: JSON.stringify(secenek.govde) } : metinVar ? { body: secenek.metin as string } : {}),
      ...(secenek.signal ? { signal: secenek.signal } : {}),
    });
  } catch (e) {
    if (secenek.signal?.aborted) throw e;
    throw new ApiHata("BAGLANTI_YOK");
  }

  const metin = await yanit.text().catch(() => "");
  if (secenek.signal?.aborted) throw new DOMException("İstek iptal edildi", "AbortError");

  if (!yanit.ok) {
    const { kod, parametreler } = hataGovdesi(metin);
    if (typeof kod !== "string") {
      // Gövdesiz ağ geçidi hatası: API kapalı ya da vekil ulaşamadı.
      throw new ApiHata([502, 503, 504].includes(yanit.status) ? "BAGLANTI_YOK" : "BILINMEYEN");
    }
    // İzinli rotalar süresi biten oturumda KIMLIK_GEREKLI döner; ikisi de kullanıcıyı girişe götürür.
    if (yanit.status === 401 && (kod === "OTURUM_YOK" || kod === "KIMLIK_GEREKLI")) {
      for (const d of oturumYokDinleyicileri) d();
    }
    throw new ApiHata(kod, parametreleriAyikla(parametreler));
  }

  if (!metin) return undefined as T;
  let veri: unknown;
  try {
    veri = JSON.parse(metin);
  } catch {
    throw new ApiHata("BILINMEYEN");
  }
  sunucuSaatiniOku(veri);
  return veri as T;
}

export const apiGet = <T,>(yol: string, signal?: AbortSignal) => istek<T>(yol, { signal });
export const apiPost = <T = void,>(yol: string, govde?: unknown, basliklar?: Record<string, string>) => istek<T>(yol, { yontem: "POST", govde, basliklar });
export const apiPut = <T = void,>(yol: string, govde?: unknown, basliklar?: Record<string, string>) => istek<T>(yol, { yontem: "PUT", govde, basliklar });
