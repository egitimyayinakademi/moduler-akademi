import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

export interface Personel {
  id: string;
  adSoyad: string;
  /** Eski hesapta boş olabilir; yeni hesapta zorunlu. */
  eposta: string | null;
  telefon: string | null;
  roller: string[];
  durum: string;
  surum: number;
}

export interface YeniPersonel {
  adSoyad: string;
  eposta: string;
  telefon: string;
  roller: string[];
  gerekce: string;
}

function personelMi(p: unknown): p is Personel {
  if (!p || typeof p !== "object") return false;
  const k = p as Partial<Personel>;
  return (
    typeof k.id === "string" &&
    typeof k.adSoyad === "string" &&
    (typeof k.eposta === "string" || k.eposta === null) &&
    (typeof k.telefon === "string" || k.telefon === null) &&
    Array.isArray(k.roller) &&
    k.roller.every((r) => typeof r === "string") &&
    typeof k.durum === "string" &&
    typeof k.surum === "number"
  );
}

function belirtecAl(y: { davetBelirteci?: unknown } | undefined): string {
  if (typeof y?.davetBelirteci !== "string" || !y.davetBelirteci) throw new ApiHata("BILINMEYEN");
  return y.davetBelirteci;
}

/**
 * Sözleşme: packages/shared/src/personel.ts, ekip/kararlar/09. Biçim dışı yanıtta tahmin yürütülmez, genel hata verilir.
 * Davet belirteci yalnız dönüş değeridir: burada saklanmaz, yazılmaz.
 */
export const personelApi = {
  async listele(): Promise<Personel[]> {
    const y = await apiGet<{ personel?: unknown }>("/personel");
    if (!Array.isArray(y?.personel) || !y.personel.every(personelMi)) throw new ApiHata("BILINMEYEN");
    return y.personel;
  },
  async ekle(govde: YeniPersonel): Promise<string> {
    return belirtecAl(await apiPost<{ davetBelirteci?: unknown }>("/personel", govde));
  },
  async rollerDegistir(id: string, govde: { roller: string[]; surum: number; gerekce: string }): Promise<void> {
    await apiPut(`/personel/${encodeURIComponent(id)}/roller`, govde);
  },
  async pasiflestir(id: string, govde: { gerekce: string }): Promise<void> {
    await apiPost(`/personel/${encodeURIComponent(id)}/pasiflestir`, govde);
  },
  async aktiflestir(id: string, govde: { gerekce: string }): Promise<void> {
    await apiPost(`/personel/${encodeURIComponent(id)}/aktiflestir`, govde);
  },
  async davetYenile(id: string, govde: { gerekce: string }): Promise<string> {
    return belirtecAl(await apiPost<{ davetBelirteci?: unknown }>(`/personel/${encodeURIComponent(id)}/davet`, govde));
  },
};

/** Şifre yenileme bağlantısı (kararlar/16): `kok` /ogrenciler/:id, /ogretmenler/:id ya da /veliler/:id. Belirteç yalnız dönüş değeridir: burada saklanmaz, yazılmaz. */
export async function parolaBaglantisiIste(kok: string, gerekce: string): Promise<string> {
  const y = await apiPost<{ parolaBelirteci?: unknown }>(`${kok}/parola-baglantisi`, { gerekce });
  if (typeof y?.parolaBelirteci !== "string" || !y.parolaBelirteci) throw new ApiHata("BILINMEYEN");
  return y.parolaBelirteci;
}
