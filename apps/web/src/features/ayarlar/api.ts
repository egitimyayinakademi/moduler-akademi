import { apiGet, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import type { AyarDegeri } from "./katalog";

export interface Ayar {
  anahtar: string;
  deger: AyarDegeri;
  birim: string;
  surum: number;
  guncellemeAt: string;
}

function ayarMi(a: unknown): a is Ayar {
  if (!a || typeof a !== "object") return false;
  const k = a as Partial<Ayar>;
  const degerTamam = typeof k.deger === "number" || (Array.isArray(k.deger) && k.deger.every((x) => typeof x === "number"));
  return typeof k.anahtar === "string" && degerTamam && typeof k.birim === "string" && typeof k.surum === "number";
}

/** Sözleşme: ekip/kararlar/08. Biçim dışı yanıtta tahmin yürütülmez, genel hata verilir. */
export const ayarlarApi = {
  async listele(): Promise<Ayar[]> {
    const y = await apiGet<{ ayarlar?: unknown }>("/ayarlar");
    if (!Array.isArray(y?.ayarlar) || !y.ayarlar.every(ayarMi)) throw new ApiHata("BILINMEYEN");
    return y.ayarlar;
  },
  async guncelle(anahtar: string, govde: { deger: AyarDegeri; surum: number; gerekce: string }): Promise<Ayar> {
    const y = await apiPut<{ ayar?: unknown }>(`/ayarlar/${encodeURIComponent(anahtar)}`, govde);
    if (!ayarMi(y?.ayar)) throw new ApiHata("BILINMEYEN");
    return y.ayar;
  },
};
