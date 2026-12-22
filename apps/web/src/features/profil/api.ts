import type { HesapProfili } from "@akademi/shared";
import { apiGet } from "../../shared/api";
import { ApiHata } from "../../shared/hata";

const metinYaDaBos = (v: unknown): v is string | null => v === null || typeof v === "string";

/** Biçim dışı yanıt hata sayılır. Sözleşme: GET /oturum/profil (apps/api/src/oturum/rotalar.ts). */
export function profilCoz(y: unknown): HesapProfili {
  const p = (y as { profil?: Partial<HesapProfili> } | null)?.profil;
  if (!p || typeof p.adSoyad !== "string" || !metinYaDaBos(p.eposta) || !metinYaDaBos(p.telefon)) throw new ApiHata("BILINMEYEN");
  return { adSoyad: p.adSoyad, eposta: p.eposta, telefon: p.telefon };
}

export const profilApi = { getir: async (s?: AbortSignal) => profilCoz(await apiGet("/oturum/profil", s)) };
