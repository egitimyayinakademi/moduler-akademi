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
  }
  return sonuc;
}

export async function istek<T = void>(yol: string, secenek: { yontem?: "GET" | "POST" | "PUT"; govde?: unknown } = {}): Promise<T> {
  const basliklar: Record<string, string> = { Accept: "application/json", "X-Istemci": "web" };
  const govdeVar = secenek.govde !== undefined;
  if (govdeVar) basliklar["Content-Type"] = "application/json";

  let yanit: Response;
  try {
    yanit = await fetch(yol, {
      method: secenek.yontem ?? "GET",
      credentials: "include",
      headers: basliklar,
      ...(govdeVar ? { body: JSON.stringify(secenek.govde) } : {}),
    });
  } catch {
    throw new ApiHata("BAGLANTI_YOK");
  }

  const metin = await yanit.text().catch(() => "");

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
  try {
    return JSON.parse(metin) as T;
  } catch {
    throw new ApiHata("BILINMEYEN");
  }
}

export const apiGet = <T,>(yol: string) => istek<T>(yol);
export const apiPost = <T = void,>(yol: string, govde?: unknown) => istek<T>(yol, { yontem: "POST", govde });
export const apiPut = <T = void,>(yol: string, govde?: unknown) => istek<T>(yol, { yontem: "PUT", govde });
