import type { AcikOturum, HesapProfili } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

const metinYaDaBos = (v: unknown): v is string | null => v === null || typeof v === "string";

/** Biçim dışı yanıt hata sayılır. Sözleşme: GET /oturum/profil (apps/api/src/moduller/kimlik/oturum-rota.ts). */
export function profilCoz(y: unknown): HesapProfili {
  const p = (y as { profil?: Partial<HesapProfili> } | null)?.profil;
  if (!p || typeof p.adSoyad !== "string" || !metinYaDaBos(p.eposta) || !metinYaDaBos(p.telefon)) throw new ApiHata("BILINMEYEN");
  return { adSoyad: p.adSoyad, eposta: p.eposta, telefon: p.telefon };
}

export function oturumlarCoz(y: unknown): AcikOturum[] {
  const l = (y as { oturumlar?: unknown } | null)?.oturumlar;
  if (!Array.isArray(l)) throw new ApiHata("BILINMEYEN");
  return l.map((v) => {
    const o = v as Partial<AcikOturum> | null;
    if (!o || typeof o.id !== "string" || !metinYaDaBos(o.cihaz) || typeof o.sonKullanimAt !== "string" || typeof o.olusmaAt !== "string" || typeof o.buOturum !== "boolean") throw new ApiHata("BILINMEYEN");
    return { id: o.id, istemci: o.istemci === "mobil" ? "mobil" : "web", cihaz: o.cihaz, olusmaAt: o.olusmaAt, sonKullanimAt: o.sonKullanimAt, buOturum: o.buOturum };
  });
}

export const profilApi = {
  getir: async (s?: AbortSignal) => profilCoz(await apiGet("/oturum/profil", s)),
  oturumlar: async (s?: AbortSignal) => oturumlarCoz(await apiGet("/oturum/oturumlar", s)),
  digerleriniKapat: async (): Promise<void> => { await apiPost("/oturum/oturumlar/digerlerini-kapat", {}); },
};
